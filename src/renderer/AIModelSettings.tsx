import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { Settings } from "../shared/types";
import type { AIModelOption } from "../shared/ai-model-settings";
import "./ai-model-settings.css";
const connection = (s: Settings) =>
  JSON.stringify([
    s.aiTransport,
    s.codexPath,
    s.sshHost,
    s.sshUser,
    s.sshPort,
    s.sshCodexPath,
    s.sshRunnerPath,
    s.sshProxyUrl,
  ]);
export default function AIModelSettings({
  draft,
  saved,
  change,
  isZh,
  enabled,
}: {
  draft: Settings;
  saved: Settings;
  change: (s: Settings) => void;
  isZh: boolean;
  enabled: boolean;
}) {
  const t = (zh: string, en: string) => (isZh ? zh : en);
  const [models, setModels] = useState<AIModelOption[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [manual, setManual] = useState(false);
  const generation = useRef(0),
    connected = connection(draft) === connection(saved);
  async function load() {
    const id = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const result = await window.telldo.invoke<AIModelOption[]>("aiModels");
      if (id === generation.current) setModels(result);
    } catch (e) {
      if (id === generation.current)
        setError(
          String(e)
            .replace(/^Error: /, "")
            .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ""),
        );
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    setModels([]);
    if (enabled && connected) void load();
    return () => {
      generation.current++;
    };
  }, [enabled, connection(saved), connected]);
  const model = models.find((m) =>
    draft.aiModel ? m.model === draft.aiModel : m.isDefault,
  );
  const efforts = model?.efforts.length
    ? model.efforts
    : ["low", "medium", "high", "xhigh", "max", "ultra"];
  const effortNames: Record<string, string> = isZh
    ? {
        none: "无",
        minimal: "最低",
        low: "低",
        medium: "中",
        high: "高",
        xhigh: "很高",
        max: "最高",
        ultra: "极高",
      }
    : {};
  return (
    <section className="ai-model-settings">
      <div className="ai-model-heading">
        <h4>{t("模型与推理", "Model & reasoning")}</h4>
        <button
          type="button"
          disabled={loading || !connected}
          onClick={() => void load()}
          aria-label={t("刷新模型列表", "Refresh models")}
        >
          <RefreshCw size={12} className={loading ? "spin" : ""} />
          {loading ? t("读取中…", "Loading…") : t("刷新", "Refresh")}
        </button>
      </div>
      <label>
        {t("模型型号", "Model")}
        <select
          aria-label={t("模型型号", "Model")}
          value={manual ? "__manual" : draft.aiModel}
          onChange={(e) => {
            if (e.target.value === "__manual") {
              setManual(true);
              return;
            }
            setManual(false);
            const next = models.find((m) =>
              e.target.value ? m.model === e.target.value : m.isDefault,
            );
            change({
              ...draft,
              aiModel: e.target.value,
              aiReasoningEffort: "",
              aiFastMode:
                next && !next.fast && draft.aiFastMode === "on"
                  ? "off"
                  : draft.aiFastMode,
            });
          }}
        >
          <option value="">
            {t("跟随 Codex 默认", "Codex default")}
            {models.find((m) => m.isDefault)
              ? ` · ${models.find((m) => m.isDefault)!.name}`
              : ""}
          </option>
          {models.map((m) => (
            <option key={m.model} value={m.model}>
              {m.name}
            </option>
          ))}
          {draft.aiModel && !models.some((m) => m.model === draft.aiModel) && (
            <option value={draft.aiModel}>{draft.aiModel}</option>
          )}
          <option value="__manual">
            {t("手动输入模型 ID…", "Enter model ID…")}
          </option>
        </select>
      </label>
      {manual && (
        <input
          aria-label={t("模型 ID", "Model ID")}
          maxLength={200}
          placeholder="model-id"
          value={draft.aiModel}
          onChange={(e) =>
            change({
              ...draft,
              aiModel: e.target.value.trim(),
              aiReasoningEffort: "",
            })
          }
        />
      )}
      <div className="form-grid">
        <label>
          {t("思考程度", "Reasoning effort")}
          <select
            aria-label={t("思考程度", "Reasoning effort")}
            value={draft.aiReasoningEffort}
            onChange={(e) =>
              change({ ...draft, aiReasoningEffort: e.target.value })
            }
          >
            <option value="">
              {t("跟随模型默认", "Model default")}
              {model?.defaultEffort
                ? ` · ${effortNames[model.defaultEffort] || model.defaultEffort}`
                : ""}
            </option>
            {efforts.map((e) => (
              <option key={e} value={e}>
                {effortNames[e] || e}
              </option>
            ))}
            {draft.aiReasoningEffort &&
              !efforts.includes(draft.aiReasoningEffort) && (
                <option value={draft.aiReasoningEffort}>
                  {draft.aiReasoningEffort}
                </option>
              )}
          </select>
        </label>
        <label>
          {t("FAST 模式", "FAST mode")}
          <span className="ai-fast-control">
            <span>
              {model && !model.fast
                ? t("此模型不支持", "Unsupported by this model")
                : draft.aiFastMode === "on"
                  ? t("已开启", "On")
                  : t("已关闭", "Off")}
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label={t("FAST 模式", "FAST mode")}
              checked={draft.aiFastMode === "on"}
              disabled={!!model && !model.fast && draft.aiFastMode !== "on"}
              onChange={(e) =>
                change({ ...draft, aiFastMode: e.target.checked ? "on" : "off" })
              }
            />
          </span>
        </label>
      </div>
      <p className="ai-model-note">
        {t(
          "保存后用于后续 AI 请求。本机和 SSH 均生效。",
          "Applies to subsequent AI requests, locally and over SSH.",
        )}
        {draft.aiFastMode === "on"
          ? t(
              " FAST 优先处理，可能增加额度消耗。",
              " FAST uses priority processing and may increase usage.",
            )
          : ""}
      </p>
      {!connected && (
        <p className="ai-model-note">
          {t(
            "先保存连接设置，再刷新此连接的模型列表。",
            "Save the connection settings before refreshing its model list.",
          )}
        </p>
      )}
      {error && (
        <p className="ai-model-error" role="status">
          {error}{" "}
          {t(
            "可刷新重试，或手动输入模型 ID。",
            "Retry or enter a model ID manually.",
          )}
        </p>
      )}
    </section>
  );
}
