#!/usr/bin/env python3
"""Samara Studio local processing worker.

This process is the ONLY place where customer AI work happens: transcription,
semantic and visual analysis, edit planning, EDL generation and the final FFmpeg
render all run on this machine. The backend never analyses or edits footage.

It talks to Samara Studio outbound over HTTPS only:

    POST {base_url}/api/public-routes/worker     header  x-worker-token

Actions used: heartbeat, claim, progress, complete, cleanup, fail, log, media_url,
output_session, output_part.

Every claim names the job kind it wants (`job_kind`), and the backend filters on that kind
inside the database query before any job is leased. The worker never claims a job and then
inspects its type: the kinds it may claim come from config.json (`claim_kinds`) and default to
`diagnostic` only, so a worker without a production pipeline never takes customer work.

`--once` runs a single interactive pass (heartbeat, one claim, process, report, clean up, exit)
and is the safe way to prove the machine works before continuous processing is enabled.

The Rust engine and the local model server are invoked through the absolute
command templates in config.json. Nothing here guesses their interfaces: if a
command is not configured the job fails visibly with a local_* error and is
never sent to a cloud provider.
"""

from __future__ import annotations

import argparse
import ctypes
import json
import logging
import logging.handlers
import os
import shutil
import signal
import subprocess
import sys
import time
import uuid
from pathlib import Path

import requests

WORKER_VERSION = "1.2.0"
MAX_SOURCES = 6
STOP = {"requested": False}
JOB_KINDS = ("ai_edit", "final_render", "diagnostic")
# Safe default: a worker with no production pipeline enabled claims diagnostics only.
DEFAULT_CLAIM_KINDS = ("diagnostic",)


class JobCancelled(Exception):
    """The operator cancelled the job: stop at once, without reporting a failure."""


def binary_health(path: str | None) -> str:
    if not path:
        return "unknown"
    return "ok" if Path(path).exists() else "unreachable"


# --------------------------------------------------------------------------- config

def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="samara_worker.py",
        description="Samara Studio local processing worker. All AI work runs on this machine.",
    )
    parser.add_argument("config", nargs="?", help="Path to config.json (default: next to this file).")
    parser.add_argument(
        "--once",
        action="store_true",
        help="Heartbeat, claim one job of an allowed kind, process it, report, clean up and exit.",
    )
    return parser.parse_args(argv)


def config_path(args: argparse.Namespace | None = None) -> Path:
    candidate = getattr(args, "config", None) if args is not None else None
    if candidate:
        return Path(candidate).expanduser().resolve()
    env = os.environ.get("SAMARA_WORKER_CONFIG")
    if env:
        return Path(env).expanduser().resolve()
    return Path(__file__).with_name("config.json")


def load_config(path: Path | None = None) -> dict:
    path = path or config_path()
    if not path.exists():
        raise SystemExit(f"Config not found: {path}. Copy config.example.json to config.json first.")
    with path.open("r", encoding="utf-8") as handle:
        config = json.load(handle)
    if not str(config.get("worker_id", "")).strip():
        raise SystemExit("config.json must set worker_id to the value stored in the app's WORKER_ID secret.")
    config["_path"] = str(path)
    return config


def setup_logging(config: dict) -> logging.Logger:
    log_dir = Path(config.get("log_dir", "logs"))
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("samara-worker")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    formatter = logging.Formatter("%(asctime)s %(levelname)s %(message)s")

    file_handler = logging.handlers.RotatingFileHandler(
        log_dir / "worker.log", maxBytes=8 * 1024 * 1024, backupCount=5, encoding="utf-8"
    )
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)

    stream = logging.StreamHandler(sys.stdout)
    stream.setFormatter(formatter)
    logger.addHandler(stream)
    return logger


# --------------------------------------------------------------------------- helpers

def token(config: dict) -> str:
    env_name = config.get("worker_token_env", "SAMARA_WORKER_TOKEN")
    value = os.environ.get(env_name, "")
    if not value:
        raise SystemExit(f"Environment variable {env_name} is empty. Set it to the WORKER_TOKEN secret.")
    return value


def run_command(argv: list[str], cwd: Path, timeout: int = 3600) -> subprocess.CompletedProcess:
    printable = " ".join(str(part) for part in argv)
    logging.getLogger("samara-worker").info("run: %s", printable)
    return subprocess.run(
        [str(part) for part in argv],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def ffprobe(ffprobe_path: str, path: Path) -> dict:
    result = run_command(
        [ffprobe_path, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        cwd=path.parent,
        timeout=120,
    )
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed for {path.name}: {result.stderr.strip()[:400]}")
    return json.loads(result.stdout or "{}")


def media_duration(probe: dict) -> float:
    try:
        return float(probe.get("format", {}).get("duration") or 0)
    except (TypeError, ValueError):
        return 0.0


def extract_json(raw: str) -> dict:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = text.split("```", 2)[1] if text.count("```") >= 2 else text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("The model did not return a JSON object.")
    return json.loads(text[start : end + 1])


def normalize_transcript(data: dict) -> dict:
    """whisper.cpp writes {transcription:[{offsets,text}]}; the planner reads text and sentences."""
    segments = data.get("transcription")
    if not isinstance(segments, list):
        return data
    sentences = []
    pieces = []
    for segment in segments:
        text = str((segment or {}).get("text") or "").strip()
        if not text:
            continue
        offsets = (segment or {}).get("offsets") or {}
        try:
            start = float(offsets.get("from") or 0) / 1000.0
            end = float(offsets.get("to") or 0) / 1000.0
        except (TypeError, ValueError):
            start, end = 0.0, 0.0
        sentences.append({"start": round(start, 3), "end": round(end, 3), "text": text})
        pieces.append(text)
    normalized = dict(data)
    normalized["text"] = " ".join(pieces)
    normalized["sentences"] = sentences
    normalized.setdefault("words", [])
    normalized.setdefault("engine", "whisper.cpp")
    return normalized


def gpu_stats() -> dict:
    try:
        result = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.used,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if result.returncode != 0 or not result.stdout.strip():
            return {}
        name, total, used, util = [part.strip() for part in result.stdout.strip().splitlines()[0].split(",")]
        return {
            "gpu_name": name,
            "gpu_memory_total_mb": float(total),
            "gpu_memory_used_mb": float(used),
            "gpu_utilization_pct": float(util),
        }
    except Exception:  # noqa: BLE001 - telemetry must never break processing
        return {}


class MEMORYSTATUSEX(ctypes.Structure):
    _fields_ = [
        ("dwLength", ctypes.c_ulong),
        ("dwMemoryLoad", ctypes.c_ulong),
        ("ullTotalPhys", ctypes.c_ulonglong),
        ("ullAvailPhys", ctypes.c_ulonglong),
        ("ullTotalPageFile", ctypes.c_ulonglong),
        ("ullAvailPageFile", ctypes.c_ulonglong),
        ("ullTotalVirtual", ctypes.c_ulonglong),
        ("ullAvailVirtual", ctypes.c_ulonglong),
        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
    ]


def ram_stats() -> dict:
    try:
        status = MEMORYSTATUSEX()
        status.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        total_mb = status.ullTotalPhys / 1024 / 1024
        used_mb = (status.ullTotalPhys - status.ullAvailPhys) / 1024 / 1024
        return {"ram_total_mb": round(total_mb), "ram_used_mb": round(used_mb), "cpu_load_pct": status.dwMemoryLoad}
    except Exception:  # noqa: BLE001
        return {}


def disk_stats(work_dir: Path) -> dict:
    try:
        usage = shutil.disk_usage(str(work_dir))
        return {"disk_free_gb": round(usage.free / 1024 / 1024 / 1024, 1)}
    except Exception:  # noqa: BLE001
        return {}


# --------------------------------------------------------------------------- api

class Api:
    def __init__(self, config: dict):
        self.base = config["base_url"].rstrip("/")
        self.token = token(config)
        self.worker_id = config.get("worker_id", "samara-win-01")
        self.session = requests.Session()
        self.log = logging.getLogger("samara-worker")

    def post(self, payload: dict, timeout: int = 60) -> dict:
        body = {"worker_id": self.worker_id, **payload}
        response = self.session.post(
            f"{self.base}/api/public-routes/worker",
            json=body,
            headers={"x-worker-token": self.token, "content-type": "application/json"},
            timeout=timeout,
        )
        if response.status_code == 401:
            raise RuntimeError("The worker token was rejected. Check WORKER_TOKEN and the worker's environment.")
        if response.status_code == 503:
            raise RuntimeError("WORKER_TOKEN is not configured in the app's secrets.")
        response.raise_for_status()
        return response.json()

    def upload(self, path: Path, job_id: str, content_type: str = "video/mp4") -> str:
        self.log.info("uploading %s (%s bytes)", path.name, path.stat().st_size)
        with path.open("rb") as handle:
            response = self.session.post(
                f"{self.base}/api/public-routes/worker",
                data={"action": "upload", "jobId": job_id, "worker_id": self.worker_id},
                files={"file": (path.name, handle, content_type)},
                headers={"x-worker-token": self.token},
                timeout=1800,
            )
        if response.status_code == 413:
            raise RuntimeError("The render is larger than this endpoint accepts. Publish it to R2 and upload there.")
        response.raise_for_status()
        return response.json()["file_uri"]

    def put_part(self, url: str, chunk: bytes, attempts: int = 3) -> str:
        """PUTs one part straight to the bucket. Retries transient failures."""
        last: Exception | None = None
        for attempt in range(1, attempts + 1):
            try:
                response = self.session.put(url, data=chunk, timeout=900)
                if response.ok:
                    etag = (response.headers.get("etag") or "").strip()
                    if not etag:
                        raise RuntimeError("the bucket returned no ETag for the uploaded part")
                    return etag
                last = RuntimeError(f"HTTP {response.status_code}")
            except Exception as error:  # noqa: BLE001 - retried below
                last = error
            self.log.warning("part upload attempt %s failed: %s", attempt, last)
            time.sleep(2 * attempt)
        raise RuntimeError(f"part_upload_failed: {last}")

    def deliver(self, path: Path, job_id: str, content_type: str = "video/mp4") -> dict:
        """Sends a render straight to private object storage when the app has it configured.

        Falls back to the legacy multipart endpoint only when storage is absent, and says so
        rather than pretending that path can carry a large file.
        """
        size = path.stat().st_size
        session = self.post(
            {
                "action": "output_session",
                "jobId": job_id,
                "size": size,
                "filename": path.name,
                "content_type": content_type,
            },
            timeout=120,
        )
        if session.get("mode") != "multipart":
            self.log.warning(
                "object storage is not configured on the app; falling back to the 90 MB endpoint"
            )
            return {"result_uri": self.upload(path, job_id, content_type), "result_size_bytes": size}

        key = session["key"]
        upload_id = session["uploadId"]
        part_size = int(session["partSize"])
        total = int(session["partsTotal"])
        urls = {int(part["partNumber"]): part["url"] for part in session.get("parts", [])}
        parts: list[dict] = []
        self.log.info("uploading %s (%s bytes) directly to storage in %s parts", path.name, size, total)
        with path.open("rb") as handle:
            for number in range(1, total + 1):
                handle.seek((number - 1) * part_size)
                chunk = handle.read(part_size)
                url = urls.get(number)
                if not url:
                    url = self.post(
                        {
                            "action": "output_part",
                            "jobId": job_id,
                            "key": key,
                            "uploadId": upload_id,
                            "partNumber": number,
                        },
                        timeout=60,
                    )["url"]
                parts.append({"partNumber": number, "etag": self.put_part(url, chunk)})
        return {
            "output": {
                "key": key,
                "uploadId": upload_id,
                "parts": parts,
                "size": size,
                "name": path.name,
                "content_type": content_type,
            },
            "result_size_bytes": size,
        }

    def log_lines(self, job_id: str, lines: list[dict]) -> None:
        if not lines:
            return
        try:
            self.post({"action": "log", "jobId": job_id, "lines": lines})
        except Exception as error:  # noqa: BLE001
            self.log.warning("log upload failed: %s", error)


# --------------------------------------------------------------------------- local model

def model_health(model: dict) -> tuple[str, int | None]:
    base = (model.get("base_url") or "").rstrip("/")
    if not base:
        return "unknown", None
    headers = {}
    if model.get("api_key"):
        headers["Authorization"] = f"Bearer {model['api_key']}"
    started = time.time()
    try:
        response = requests.get(f"{base}/models", headers=headers, timeout=5)
        latency = int((time.time() - started) * 1000)
        return ("ok" if response.ok else "unreachable"), latency
    except Exception:  # noqa: BLE001
        return "unreachable", None


def model_chat(model: dict, system: str, user: str) -> dict:
    base = (model.get("base_url") or "").rstrip("/")
    if not base:
        raise RuntimeError("local_model_not_configured: set model.base_url in config.json")
    headers = {"content-type": "application/json"}
    if model.get("api_key"):
        headers["Authorization"] = f"Bearer {model['api_key']}"
    body = {
        "model": model.get("model", "basalt-qwen"),
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": model.get("temperature", 0.2),
        "max_tokens": model.get("max_tokens", 4096),
        "stream": False,
    }
    response = requests.post(
        f"{base}/chat/completions",
        json=body,
        headers=headers,
        timeout=model.get("timeout_seconds", 300),
    )
    if response.status_code >= 400:
        raise RuntimeError(f"local_model_error: HTTP {response.status_code} {response.text[:300]}")
    data = response.json()
    content = data["choices"][0]["message"]["content"]
    return extract_json(content)


# --------------------------------------------------------------------------- worker

class Worker:
    def __init__(self, config: dict):
        self.config = config
        self.api = Api(config)
        self.log = logging.getLogger("samara-worker")
        self.work_root = Path(config.get("work_dir", "work"))
        self.work_root.mkdir(parents=True, exist_ok=True)
        self.started_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        self.jobs_completed = 0
        self.last_job_failed = False

    # -- claiming ----------------------------------------------------------
    def allowed_kinds(self) -> list[str]:
        """Job kinds this worker may claim. Defaults to diagnostic only."""
        configured = self.config.get("claim_kinds", list(DEFAULT_CLAIM_KINDS))
        if isinstance(configured, str):
            configured = [configured]
        kinds = [str(kind).strip() for kind in configured if str(kind).strip()]
        unknown = [kind for kind in kinds if kind not in JOB_KINDS]
        if unknown:
            raise SystemExit(
                f"config.json claim_kinds contains unknown kinds: {', '.join(unknown)}. "
                f"Allowed values: {', '.join(JOB_KINDS)}."
            )
        return kinds or list(DEFAULT_CLAIM_KINDS)

    def claim_next(self) -> dict | None:
        """Asks for one job per allowed kind.

        The kind travels in the request and the backend filters on it inside the database
        query, before leasing. This worker therefore never claims a job of a kind it is not
        enabled for, and never inspects a leased job's type to decide what to do with it.
        """
        for kind in self.allowed_kinds():
            claimed = self.api.post({"action": "claim", "job_kind": kind, "telemetry": self.telemetry()})
            job = claimed.get("job")
            if not job:
                continue
            if job.get("kind") != kind:
                # The contract says a filtered claim cannot hand back another kind. Refusing
                # loudly is safer than processing work this machine is not enabled for.
                raise RuntimeError(
                    f"claim_kind_mismatch: asked for {kind}, the backend returned {job.get('kind')}"
                )
            return job
        return None

    # -- telemetry ---------------------------------------------------------
    def telemetry(self) -> dict:
        model = self.config.get("model", {})
        status, latency = model_health(model)
        versions = self.config.get("versions", {})
        data = {
            "worker_version": WORKER_VERSION,
            "machine": self.config.get("machine", "Windows 11 · RTX 5070 Ti · 12 GB VRAM"),
            "name": self.config.get("worker_name", "Samara Windows worker"),
            "model_id": model.get("model", ""),
            "model_endpoint": model.get("base_url", ""),
            "model_status": status,
            "transcription_status": binary_health(self._transcription_binary()),
            "render_status": binary_health(self.config.get("ffmpeg")),
            "rust_engine_version": versions.get("rust_engine", ""),
            "ffmpeg_version": versions.get("ffmpeg", ""),
            "edl_version": versions.get("edl", ""),
            "transcription_engine": versions.get("transcription", ""),
            "visual_engine": versions.get("visual", ""),
            "render_engine": versions.get("render", ""),
            "last_restart_at": self.started_at,
            "capabilities": ["whisper", "rust-analysis", "local-model", "ffmpeg"],
        }
        if latency is not None:
            data["model_latency_ms"] = latency
        data.update(gpu_stats())
        data.update(ram_stats())
        data.update(disk_stats(self.work_root))
        return data

    def heartbeat(self, status: str = "idle", current_job_id: str = "") -> dict:
        return self.api.post(
            {
                "action": "heartbeat",
                "status": status,
                "current_job_id": current_job_id,
                "jobs_completed": self.jobs_completed,
                "telemetry": self.telemetry(),
            }
        )

    def progress(self, job_id: str, status: str, progress: int, stage: str, message: str) -> None:
        response = self.api.post(
            {
                "action": "progress",
                "jobId": job_id,
                "status": status,
                "progress": progress,
                "stage": stage,
                "message": message,
                "telemetry": self.telemetry(),
            }
        )
        self.log.info("[%s] %s %s%% %s", job_id, stage, progress, message)
        # The operator may cancel mid-job: the backend answers cancelled and this stops the work.
        if response.get("cancelled"):
            raise JobCancelled(f"job {job_id} was cancelled")

    def apply_server_config(self, remote: dict | None) -> None:
        """Model settings saved in the app override the local file, so the dashboard is real."""
        if not isinstance(remote, dict):
            return
        model = self.config.setdefault("model", {})
        mapping = {
            "model_endpoint": "base_url",
            "model_id": "model",
            "context_length": "context_length",
            "timeout_seconds": "timeout_seconds",
        }
        for source, target in mapping.items():
            value = remote.get(source)
            if value in (None, ""):
                continue
            if model.get(target) != value:
                self.log.info("server config: model.%s = %s", target, value)
            model[target] = value

    def _transcription_binary(self) -> str | None:
        command = (self.config.get("engine", {}) or {}).get("transcribe_command") or []
        return str(command[0]) if command else None

    # -- media -------------------------------------------------------------
    def download(self, job: dict, work: Path, allow_refresh: bool = True) -> list[dict]:
        sources = []
        for index, asset in enumerate((job.get("payload", {}) or {}).get("media", [])[:MAX_SOURCES]):
            url = asset.get("url")
            if not url and allow_refresh:
                # The signed URL can expire during a long job: ask the control plane for a fresh one.
                # A diagnostic job has no project media rows, so media_url answers with an empty
                # list. That empty answer is never treated as a successful refresh.
                try:
                    refreshed = self.api.post(
                        {"action": "media_url", "jobId": job.get("id"), "mediaIds": [asset["id"]]}
                    )
                    url = ((refreshed.get("media") or [{}])[0] or {}).get("url")
                except Exception as error:  # noqa: BLE001 - reported as a missing URL below
                    raise RuntimeError(f"media_url_missing: {asset.get('name')} ({error})") from error
            if not url:
                if allow_refresh:
                    raise RuntimeError(f"media_url_missing: {asset.get('name')}")
                raise RuntimeError(
                    f"media_url_missing: {asset.get('name')} (a {job.get('kind')} job carries no "
                    "refreshable media; the signed URL in the job payload is the only source)"
                )
            suffix = Path(asset.get("name") or f"source-{index}").suffix or ".mp4"
            target = work / f"source-{index}{suffix}"
            with requests.get(url, stream=True, timeout=900) as response:
                response.raise_for_status()
                with target.open("wb") as handle:
                    for chunk in response.iter_content(chunk_size=1024 * 1024):
                        handle.write(chunk)
            probe = ffprobe(self.config["ffprobe"], target)
            sources.append(
                {
                    "id": asset["id"],
                    "name": asset.get("name") or target.name,
                    "kind": asset.get("kind") or "video",
                    "path": target,
                    "duration": media_duration(probe) or float(asset.get("duration_seconds") or 0),
                    "probe": probe,
                }
            )
        if not sources:
            raise RuntimeError("no_source_media: the job carried no downloadable media")
        return sources

    def extract_audio(self, source: dict, work: Path) -> Path:
        target = work / f"{source['id']}.wav"
        result = run_command(
            [
                self.config["ffmpeg"],
                "-y",
                "-i",
                str(source["path"]),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                str(target),
            ],
            cwd=work,
            timeout=1800,
        )
        if result.returncode != 0 or not target.exists():
            raise RuntimeError(f"audio_extraction_failed: {result.stderr.strip()[:300]}")
        return target

    # -- local engine steps ------------------------------------------------
    def _engine_command(self, name: str) -> list[str]:
        command = (self.config.get("engine", {}) or {}).get(name)
        if not command:
            raise RuntimeError(
                f"local_engine_not_configured: engine.{name} is empty in config.json. "
                "Point it at the existing Rust engine; no cloud substitute is used."
            )
        return list(command)

    def _fill(self, template: list[str], values: dict) -> list[str]:
        return [str(part).format(**values) for part in template]

    def transcribe(self, source: dict, audio: Path, work: Path) -> dict:
        output = work / f"transcript-{source['id']}.json"
        command = self._fill(
            self._engine_command("transcribe_command"),
            {
                "audio": audio,
                "transcript": output,
                # whisper.cpp writes "<base>.json" itself, so it needs the path without a suffix.
                "transcript_base": str(output.with_suffix("")),
                "workdir": work,
                "media": source["path"],
            },
        )
        result = run_command(command, cwd=work)
        if result.returncode != 0 or not output.exists():
            raise RuntimeError(f"transcription_failed: {result.stderr.strip()[:400]}")
        with output.open("r", encoding="utf-8") as handle:
            data = normalize_transcript(json.load(handle))
        data.setdefault("mediaId", source["id"])
        data.setdefault("name", source["name"])
        return data

    def analyse(self, transcripts: list[dict], sources: list[dict], work: Path) -> dict:
        transcript_file = work / "transcripts.json"
        media_file = work / "media.json"
        output = work / "analysis.json"
        transcript_file.write_text(json.dumps(transcripts, ensure_ascii=False), encoding="utf-8")
        media_file.write_text(
            json.dumps(
                [
                    {
                        "id": source["id"],
                        "name": source["name"],
                        "kind": source["kind"],
                        "duration": source["duration"],
                        "path": str(source["path"]),
                    }
                    for source in sources
                ],
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        command = self._fill(
            self._engine_command("analyze_command"),
            {
                "transcript": transcript_file,
                "media_list": media_file,
                "analysis": output,
                "workdir": work,
            },
        )
        result = run_command(command, cwd=work)
        if result.returncode != 0 or not output.exists():
            raise RuntimeError(f"analysis_failed: {result.stderr.strip()[:400]}")
        with output.open("r", encoding="utf-8") as handle:
            return json.load(handle)

    def plan(self, analysis: dict, transcripts: list[dict], sources: list[dict], project: dict, brief: str) -> dict:
        inventory = [
            {
                "mediaId": source["id"],
                "name": source["name"],
                "kind": source["kind"],
                "durationSeconds": round(source["duration"], 2),
            }
            for source in sources
        ]
        speech = [
            {
                "mediaId": entry.get("mediaId"),
                "text": entry.get("text") or "",
                "sentences": entry.get("sentences") or [],
                "words": (entry.get("words") or [])[:400],
            }
            for entry in transcripts
        ]
        system = (
            "You are the edit director of a professional video studio. You receive real local analysis "
            "of the footage (transcript with timestamps, speech classification, importance scores, visual "
            "and scene analysis) and the customer's brief. You decide the edit. Reply with JSON only."
        )
        user = json.dumps(
            {
                "project": {
                    "name": project.get("name"),
                    "aspectRatio": project.get("aspect_ratio"),
                    "fps": project.get("fps"),
                    "language": project.get("language"),
                    "purpose": project.get("content_type") or "general",
                },
                "brief": brief,
                "media": inventory,
                "transcripts": speech,
                "analysis": analysis,
                "outputSchema": {
                    "title": "string, max 6 words, in the project language",
                    "summary": "one sentence",
                    "segments": [
                        {
                            "mediaId": "one of the mediaId values",
                            "sourceIn": "seconds, >= 0",
                            "sourceOut": "seconds, <= that source's duration",
                            "caption": "one short line in the project language, optional",
                        }
                    ],
                },
                "rules": [
                    "6 to 16 segments, each 2 to 8 seconds, total 20 to 60 seconds.",
                    "Never invent a mediaId. Never exceed a source's duration.",
                    "Follow the brief and the detected speech; do not hardcode a subject or style.",
                    "Prefer spans the analysis marks as important and skip repetitions and fillers.",
                ],
            },
            ensure_ascii=False,
        )
        decisions = model_chat(self.config.get("model", {}), system, user)
        return self.validate_plan(decisions, sources)

    def validate_plan(self, decisions: dict, sources: list[dict]) -> dict:
        by_id = {source["id"]: source for source in sources}
        segments = []
        for raw in (decisions.get("segments") or [])[:24]:
            source = by_id.get(raw.get("mediaId"))
            if not source:
                continue
            try:
                start = max(0.0, float(raw.get("sourceIn")))
                end = min(float(source["duration"]), float(raw.get("sourceOut")))
            except (TypeError, ValueError):
                continue
            if end - start < 0.5:
                continue
            segments.append(
                {
                    "mediaId": source["id"],
                    "sourceIn": round(start, 3),
                    "sourceOut": round(end, 3),
                    "caption": str(raw.get("caption") or "")[:200],
                }
            )
        if not segments:
            raise RuntimeError("plan_invalid: the local model returned no usable segments")
        return {
            "title": str(decisions.get("title") or "")[:80],
            "summary": str(decisions.get("summary") or "")[:400],
            "segments": segments,
        }

    def build_edl(self, plan: dict, sources: list[dict], project: dict, work: Path) -> dict:
        fps = int(project.get("fps") or 30)
        plan_file = work / "plan.json"
        media_file = work / "media.json"
        output = work / "edl.json"
        plan_file.write_text(json.dumps(plan, ensure_ascii=False), encoding="utf-8")

        if (self.config.get("engine", {}) or {}).get("edl_command"):
            command = self._fill(
                self._engine_command("edl_command"),
                {
                    "plan": plan_file,
                    "media_list": media_file,
                    "edl": output,
                    "fps": fps,
                    "workdir": work,
                },
            )
            result = run_command(command, cwd=work)
            if result.returncode != 0 or not output.exists():
                raise RuntimeError(f"edl_failed: {result.stderr.strip()[:400]}")
            with output.open("r", encoding="utf-8") as handle:
                return json.load(handle)

        self.log.warning("engine.edl_command is empty; building the EDL deterministically from the plan")
        return self.edl_from_plan(plan, sources, project, fps)

    def edl_from_plan(self, plan: dict, sources: list[dict], project: dict, fps: int) -> dict:
        width = int(project.get("width") or 1920)
        height = int(project.get("height") or 1080)
        tracks = [
            {"id": "v2", "name": "Overlay", "kind": "text", "order": 0, "locked": False, "visible": True, "muted": False},
            {"id": "v1", "name": "Main video", "kind": "video", "order": 1, "locked": False, "visible": True, "muted": False},
            {"id": "a1", "name": "Audio", "kind": "audio", "order": 2, "locked": False, "visible": True, "muted": False},
        ]
        media = [
            {
                "id": source["id"],
                "name": source["name"],
                "uri": "",
                "kind": source["kind"],
                "durationSeconds": source["duration"],
                "fps": fps,
            }
            for source in sources
        ]
        clips = []
        captions = []
        cursor = 0
        for index, segment in enumerate(plan["segments"]):
            start_frame = int(round(segment["sourceIn"] * fps))
            duration = max(1, int(round((segment["sourceOut"] - segment["sourceIn"]) * fps)))
            clip_id = f"ai-v1-{index}"
            clips.append(
                {
                    "id": clip_id,
                    "trackId": "v1",
                    "type": "video",
                    "mediaId": segment["mediaId"],
                    "start": cursor,
                    "duration": duration,
                    "sourceIn": start_frame,
                    "sourceOut": start_frame + duration,
                    "speed": 1,
                    "volume": 1,
                    "transform": {"x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 1},
                    "transitionIn": {"type": "crossfade", "durationFrames": max(1, int(fps * 0.3))} if index else None,
                }
            )
            if segment.get("caption"):
                caption_id = f"ai-cap-{index}"
                clips.append(
                    {
                        "id": caption_id,
                        "trackId": "v2",
                        "type": "text",
                        "start": cursor,
                        "duration": duration,
                        "role": "caption",
                        "text": {
                            "content": segment["caption"],
                            "fontSize": max(20, int(width * 0.032)),
                            "color": "#ffffff",
                            "align": "center",
                            "position": "bottom",
                            "presetId": "caption",
                        },
                    }
                )
                captions.append(
                    {
                        "id": f"cap-{index}",
                        "clipId": caption_id,
                        "start": cursor,
                        "end": cursor + duration,
                        "text": segment["caption"],
                        "language": project.get("language") or "en",
                        "style": {"fontSize": max(20, int(width * 0.032)), "color": "#ffffff", "align": "center"},
                    }
                )
            cursor += duration

        if plan.get("title"):
            clips.append(
                {
                    "id": "ai-title",
                    "trackId": "v2",
                    "type": "text",
                    "start": 0,
                    "duration": int(fps * 3),
                    "role": "title",
                    "text": {
                        "content": plan["title"],
                        "fontSize": int(width * 0.055),
                        "color": "#ffffff",
                        "align": "center",
                        "position": "middle",
                        "presetId": "clean-title",
                    },
                }
            )

        return {
            "version": 1,
            "name": project.get("name") or "",
            "mode": "ai",
            "aspectRatio": project.get("aspect_ratio") or "16:9",
            "canvas": {"width": width, "height": height, "fps": fps, "backgroundColor": "#000000"},
            "fps": fps,
            "media": media,
            "tracks": tracks,
            "clips": clips,
            "captions": captions,
            "markers": [],
            "meta": {"generatedBy": "local-windows-worker", "provider": "local_windows"},
            "unsupported": [],
        }

    def render(self, edl: dict, work: Path) -> Path:
        edl_file = work / "edl.json"
        edl_file.write_text(json.dumps(edl, ensure_ascii=False), encoding="utf-8")
        output = work / "render.mp4"
        command = self._fill(
            self._engine_command("render_command"),
            {"edl": edl_file, "output": output, "workdir": work},
        )
        result = run_command(command, cwd=work, timeout=7200)
        if result.returncode != 0 or not output.exists():
            raise RuntimeError(f"render_failed: {result.stderr.strip()[:400]}")
        probe = ffprobe(self.config["ffprobe"], output)
        if media_duration(probe) <= 0:
            raise RuntimeError("render_invalid: the rendered file has no playable duration")
        return output

    # -- job ---------------------------------------------------------------
    def run_job(self, job: dict) -> None:
        job_id = job["id"]
        self.last_job_failed = False
        project = (job.get("payload", {}) or {}).get("project", {}) or {}
        brief = job.get("brief") or project.get("brief") or ""
        work = self.work_root / job_id
        if work.exists():
            shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True, exist_ok=True)

        try:
            if job.get("kind") == "diagnostic":
                self.process_diagnostic(job, job_id, work)
                self.progress(job_id, "cleaning", 97, "cleanup", "Removing temporary job files.")
                shutil.rmtree(work, ignore_errors=True)
                self.api.post({"action": "cleanup", "jobId": job_id, "telemetry": self.telemetry()})
                self.jobs_completed += 1
                self.log.info("diagnostic %s completed", job_id)
                return

            self.progress(job_id, "downloading", 10, "download", "Downloading the customer's original media.")
            sources = self.download(job, work)
            self.progress(job_id, "analysing", 22, "audio", "Extracting audio locally with FFmpeg.")

            transcripts = []
            for index, source in enumerate(sources):
                audio = self.extract_audio(source, work)
                self.progress(
                    job_id,
                    "analysing",
                    26 + index * 6,
                    "transcribe",
                    f"Transcribing {source['name']} with the local Whisper engine.",
                )
                transcripts.append(self.transcribe(source, audio, work))

            self.progress(job_id, "analysing", 52, "analysis", "Running the local speech and visual analysis.")
            analysis = self.analyse(transcripts, sources, work)

            self.progress(job_id, "analysing", 66, "plan", "The local model is deciding the edit.")
            plan = self.plan(analysis, transcripts, sources, project, brief)

            self.progress(job_id, "analysing", 74, "edl", "Building and validating the EDL locally.")
            edl = self.build_edl(plan, sources, project, work)

            self.progress(job_id, "rendering", 80, "render", "Rendering the final video with local FFmpeg.")
            output = self.render(edl, work)

            self.progress(job_id, "uploading", 92, "upload", "Uploading the rendered video to private storage.")
            transfer = self.api.deliver(output, job_id)

            versions = self.config.get("versions", {})
            model = self.config.get("model", {})
            self.api.post(
                {
                    "action": "complete",
                    "jobId": job_id,
                    **transfer,
                    "output_asset_id": transfer.get("result_uri", ""),
                    "source_asset_ids": [source["id"] for source in sources],
                    "edl": edl,
                    "telemetry": self.telemetry(),
                    "provenance": {
                        "worker_version": WORKER_VERSION,
                        "model_id": model.get("model", ""),
                        "transcription_engine": versions.get("transcription", ""),
                        "visual_engine": versions.get("visual", ""),
                        "rust_engine_version": versions.get("rust_engine", ""),
                        "edl_version": versions.get("edl", ""),
                        "render_engine": versions.get("render", ""),
                    },
                },
                timeout=300,
            )

            self.progress(job_id, "cleaning", 97, "cleanup", "Removing temporary job files.")
            shutil.rmtree(work, ignore_errors=True)
            if work.exists():
                raise RuntimeError("cleanup_failed: the job directory could not be removed")

            self.api.post({"action": "cleanup", "jobId": job_id, "telemetry": self.telemetry()})
            self.jobs_completed += 1
            self.log.info("job %s completed", job_id)
        except JobCancelled:
            self.log.info("job %s was cancelled by the operator", job_id)
            shutil.rmtree(work, ignore_errors=True)
            try:
                self.api.post({"action": "cleanup", "jobId": job_id, "telemetry": self.telemetry()})
            except Exception as report_error:  # noqa: BLE001
                self.log.warning("could not report the cancellation: %s", report_error)
        except Exception as error:  # noqa: BLE001 - every failure must be reported, never hidden
            message = str(error)[:900]
            self.last_job_failed = True
            self.log.error("job %s failed: %s", job_id, message)
            try:
                self.api.post(
                    {
                        "action": "fail",
                        "jobId": job_id,
                        "error": message,
                        "retry": not message.startswith("local_"),
                        "telemetry": {**self.telemetry(), "last_error": message},
                        "lines": [{"level": "error", "stage": "job", "message": message}],
                    }
                )
            except Exception as report_error:  # noqa: BLE001
                self.log.error("could not report the failure: %s", report_error)
            shutil.rmtree(work, ignore_errors=True)

    def provenance(self) -> dict:
        versions = self.config.get("versions", {})
        model = self.config.get("model", {})
        return {
            "worker_version": WORKER_VERSION,
            "model_id": model.get("model", ""),
            "transcription_engine": versions.get("transcription", ""),
            "visual_engine": versions.get("visual", ""),
            "rust_engine_version": versions.get("rust_engine", ""),
            "edl_version": versions.get("edl", ""),
            "render_engine": versions.get("render", ""),
        }

    def process_diagnostic(self, job: dict, job_id: str, work: Path) -> None:
        """One audio file in, one transcript out: the smallest proof the local path works."""
        self.progress(job_id, "downloading", 15, "download", "Downloading the diagnostic audio.")
        # The payload's signed URL is the only source for a diagnostic: media_url has no rows to sign.
        sources = self.download(job, work, allow_refresh=False)
        source = sources[0]
        self.progress(job_id, "analysing", 40, "transcribe", "Transcribing with the local Whisper engine.")
        transcript = self.transcribe(source, source["path"], work)
        text = str(transcript.get("text") or "").strip()
        if not text:
            raise RuntimeError("transcription_empty: the local engine returned no text")
        artifact = work / "transcript.json"
        artifact.write_text(json.dumps(transcript, ensure_ascii=False, indent=2), encoding="utf-8")
        self.progress(job_id, "uploading", 80, "upload", "Uploading the transcript JSON.")
        transcript_uri = self.api.upload(artifact, job_id, "application/json")
        self.api.post(
            {
                "action": "complete",
                "jobId": job_id,
                "transcript": text,
                "transcript_uri": transcript_uri,
                "source_asset_ids": [source["id"]],
                "telemetry": self.telemetry(),
                "provenance": self.provenance(),
            },
            timeout=120,
        )

    # -- loop --------------------------------------------------------------
    def run_forever(self) -> None:
        poll = int(self.config.get("poll_seconds", 10))
        self.log.info("worker %s started against %s", self.api.worker_id, self.api.base)
        self.apply_server_config(self.heartbeat().get("config"))
        while not STOP["requested"]:
            try:
                state = self.heartbeat()
                self.apply_server_config(state.get("config"))
                if state.get("paused"):
                    self.log.info("claims are paused by the operator")
                    time.sleep(poll)
                    continue

                job = self.claim_next()
                if not job:
                    time.sleep(poll)
                    continue

                self.log.info("claimed job %s (%s)", job["id"], job.get("kind"))
                self.run_job(job)
                self.heartbeat()
            except KeyboardInterrupt:
                break
            except Exception as error:  # noqa: BLE001
                self.log.error("loop error: %s", error)
                time.sleep(max(poll, 15))
        # A stopped loop leaves the machine visible as idle, never stuck "busy" forever.
        self._safe_heartbeat()
        self.log.info("worker stopped")

    def _safe_heartbeat(self) -> None:
        try:
            self.heartbeat()
        except Exception as error:  # noqa: BLE001
            self.log.warning("heartbeat failed: %s", error)

    def run_once(self) -> int:
        """One interactive pass: heartbeat, one kind-filtered claim, process, report, exit.

        Returns 0 when nothing was queued or the job was handled, 1 when the claim itself
        failed or the job did not complete. No job is ever left leased without a report.
        """
        self.log.info("single run against %s (claim kinds: %s)", self.api.base, ", ".join(self.allowed_kinds()))
        try:
            self.apply_server_config(self.heartbeat().get("config"))
        except Exception as error:  # noqa: BLE001
            self.log.error("heartbeat failed: %s", error)
            return 1

        try:
            job = self.claim_next()
        except Exception as error:  # noqa: BLE001
            self.log.error("could not claim a job: %s", error)
            return 1

        if not job:
            self.log.info("no job of an allowed kind is queued; exiting")
            self._safe_heartbeat()
            return 0

        self.log.info("claimed job %s (%s)", job["id"], job.get("kind"))
        self.run_job(job)
        self._safe_heartbeat()
        if self.last_job_failed:
            self.log.error("job %s did not complete; the failure was reported to the backend", job["id"])
            return 1
        return 0


def main() -> int:
    args = parse_args()
    config = load_config(config_path(args))
    setup_logging(config)

    def stop(signum, _frame):
        STOP["requested"] = True
        logging.getLogger("samara-worker").info("signal %s received, stopping after the current step", signum)

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)

    worker = Worker(config)
    if args.once:
        return worker.run_once()
    worker.run_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())