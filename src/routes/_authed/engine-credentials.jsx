import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import CredentialStatusCard from "@/components/engine/CredentialStatusCard";
import CredentialGenerateForm from "@/components/engine/CredentialGenerateForm";
import CredentialVerifyForm from "@/components/engine/CredentialVerifyForm";
import CredentialHistory from "@/components/engine/CredentialHistory";
import CredentialInstructions from "@/components/engine/CredentialInstructions";
import OneTimeTokenPanel from "@/components/engine/OneTimeTokenPanel";
import { Button } from "@/components/ui/button";
import {
  generateEngineCredential,
  getEngineCredentials,
  revokeEngineCredential,
  verifyEngineCredential,
} from "@/lib/engine-credentials-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/engine-credentials")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Engine credentials — Samara Studio" }] }),
  component: EngineCredentialsPage,
});

function EngineCredentialsPage() {
  const { t } = useI18n();
  const load = useServerFn(getEngineCredentials);
  const generate = useServerFn(generateEngineCredential);
  const verify = useServerFn(verifyEngineCredential);
  const revoke = useServerFn(revokeEngineCredential);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  // The generated token lives here and nowhere else: no storage, no URL, no state that survives reload.
  const [token, setToken] = useState("");
  const [generated, setGenerated] = useState(null);
  const [saved, setSaved] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError("");
        setLoading(false);
      })
      .catch((failure) => {
        if (cancelled) return;
        setError(failure?.message || t("engineCred.adminOnly"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tick, load, t]);

  // A refresh or a closed tab loses the only copy of the token, so ask first.
  useEffect(() => {
    if (!token) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [token]);

  const handleGenerate = async ({ engineId, note }) => {
    setBusy(true);
    setError("");
    try {
      const result = await generate({ data: { engineId: engineId || undefined, note: note || undefined } });
      setToken(result.token);
      setGenerated(result.credential);
      setSaved(false);
      setVerifyResult(null);
      reload();
    } catch (failure) {
      setError(failure?.message || t("engineCred.adminOnly"));
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async (candidate) => {
    setBusy(true);
    try {
      const result = await verify({ data: { token: candidate, activate: false } });
      setVerifyResult(result);
    } catch (failure) {
      setError(failure?.message || t("engineCred.adminOnly"));
    } finally {
      setBusy(false);
    }
  };

  const handleActivate = async (candidate) => {
    setBusy(true);
    try {
      const result = await verify({
        data: { token: candidate, activate: true, credentialId: data?.summary?.pending?.id },
      });
      setVerifyResult(result);
      if (result.activated) reload();
    } catch (failure) {
      setError(failure?.message || t("engineCred.adminOnly"));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (credentialId) => {
    setBusy(true);
    try {
      await revoke({ data: { credentialId } });
      reload();
    } catch (failure) {
      setError(failure?.message || t("engineCred.adminOnly"));
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = () => {
    setToken("");
    setGenerated(null);
    setSaved(false);
    setVerifyResult(null);
    reload();
  };

  return (
    <AppShell active="/engine-credentials">
      <div className="rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("engineCred.title")}</h1>
            <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-muted-foreground">
              {t("engineCred.subtitle")}
            </p>
          </div>
          {token ? null : (
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" /> {t("common.refresh")}
            </Button>
          )}
        </div>

        {error ? (
          <div className="mt-5 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-300" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-red-200">{t("engineCred.adminOnly")}</p>
              <p className="mt-0.5 break-words text-[11px] leading-relaxed text-red-200/80">{error}</p>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="grid place-items-center py-24">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : token ? (
          <div className="mt-5">
            <OneTimeTokenPanel
              token={token}
              hint={generated?.hint ?? ""}
              saved={saved}
              onSavedChange={setSaved}
              onDone={finishSetup}
            />
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <CredentialStatusCard summary={data?.summary} />
            <CredentialGenerateForm
              defaultEngineId={data?.pinnedEngineId || data?.summary?.engineId || ""}
              busy={busy}
              onGenerate={handleGenerate}
            />
            <CredentialVerifyForm
              pending={data?.summary?.pending ?? null}
              configured={data?.configured === true}
              busy={busy}
              result={verifyResult}
              onCheck={handleCheck}
              onActivate={handleActivate}
            />
            <CredentialHistory
              credentials={data?.credentials ?? []}
              secretConfigured={data?.configured === true}
              busy={busy}
              onRevoke={handleRevoke}
            />
            <CredentialInstructions />
          </div>
        )}
      </div>
    </AppShell>
  );
}