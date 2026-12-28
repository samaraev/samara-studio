import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";

export default function ModelSettings({ config, onSave, busy }) {
  const { t } = useI18n();
  const [endpoint, setEndpoint] = useState("");
  const [modelId, setModelId] = useState("");
  const [contextLength, setContextLength] = useState("");
  const [timeout, setTimeoutSeconds] = useState("");

  useEffect(() => {
    setEndpoint(config?.model_endpoint ?? "");
    setModelId(config?.model_id ?? "");
    setContextLength(config?.context_length ? String(config.context_length) : "");
    setTimeoutSeconds(config?.timeout_seconds ? String(config.timeout_seconds) : "");
  }, [config]);

  const submit = () => {
    onSave({
      modelEndpoint: endpoint.trim(),
      modelId: modelId.trim(),
      contextLength: Number(contextLength) || undefined,
      timeoutSeconds: Number(timeout) || undefined,
    });
  };

  return (
    <div className="space-y-2">
      <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t("processing.privateNote")}</p>
      <label className="block">
        <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{t("processing.endpoint")}</span>
        <Input
          value={endpoint}
          onChange={(event) => setEndpoint(event.target.value)}
          placeholder="http://127.0.0.1:1234/v1"
          className="mt-1 h-8 bg-white/[0.03] font-mono text-[11.5px]"
        />
      </label>
      <label className="block">
        <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{t("processing.modelId")}</span>
        <Input
          value={modelId}
          onChange={(event) => setModelId(event.target.value)}
          placeholder="basalt-qwen"
          className="mt-1 h-8 bg-white/[0.03] font-mono text-[11.5px]"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{t("processing.contextLength")}</span>
          <Input
            value={contextLength}
            onChange={(event) => setContextLength(event.target.value.replace(/[^0-9]/g, ""))}
            placeholder="32768"
            className="mt-1 h-8 bg-white/[0.03] font-mono text-[11.5px]"
          />
        </label>
        <label className="block">
          <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{t("processing.timeout")}</span>
          <Input
            value={timeout}
            onChange={(event) => setTimeoutSeconds(event.target.value.replace(/[^0-9]/g, ""))}
            placeholder="300"
            className="mt-1 h-8 bg-white/[0.03] font-mono text-[11.5px]"
          />
        </label>
      </div>
      <Button size="sm" className="w-full gap-1.5" disabled={busy} onClick={submit}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        {t("processing.save")}
      </Button>
    </div>
  );
}