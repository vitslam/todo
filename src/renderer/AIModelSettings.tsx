import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { Settings } from "../shared/types";
import type { AIModelOption } from "../shared/ai-model-settings";
import DetailSelect from "./DetailSelect";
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
  const [models, setModels] = useState<AIModelOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [manual, setManual] = useState(false);
  const generation = useRef(0);
  const connected = connection(draft) === connection(saved);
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
  const defaultModel = models.find((m) => m.isDefault);
  const model = draft.aiModel
    ? models.find((m) => m.model === draft.aiModel)
    : defaultModel;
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
    : {
        none: "None",
        minimal: "Minimal",
        low: "Low",
        medium: "Medium",
        high: "High",
        xhigh: "Very high",
        max: "Max",
        ultra: "Ultra",
      };
  const modelOptions = [
    {
      value: "",
      label:
        t("跟随 Codex 默认", "Codex default") +
        (defaultModel ? ` · ${defaultModel.name}` : ""),
    },
    ...models.map((m) => ({ value: m.model, label: m.name })),
    ...(draft.aiModel && !models.some((m) => m.model === draft.aiModel)
      ? [{ value: draft.aiModel, label: draft.aiModel }]
      : []),
    { value: "__manual", label: t("手动输入模型 ID…", "Enter model ID…") },
  ];
  const effortOptions = [
    {
      value: "",
      label:
        t("跟随模型默认", "Model default") +
        (model?.defaultEffort
          ? ` · ${effortNames[model.defaultEffort] || model.defaultEffort}`
          : ""),
    },
    ...efforts.map((e) => ({ value: e, label: effortNames[e] || e })),
    ...(draft.aiReasoningEffort && !efforts.includes(draft.aiReasoningEffort)
      ? [
          {
            value: draft.aiReasoningEffort,
            label:
              effortNames[draft.aiReasoningEffort] || draft.aiReasoningEffort,
          },
        ]
      : []),
  ];
  return (
    <section className="ai-model-settings">
      <div className="ai-model-heading">
        <h4>{t("模型与推理", "Model & reasoning")}</h4>
        <div className="ai-model-heading-actions">
          {error && (
            <span className="ai-model-error" role="status" title={error}>
              {t("暂无法读取模型", "Models unavailable")}
            </span>
          )}
          <button
            type="button"
            disabled={loading || !connected}
            onClick={() => void load()}
            title={
              !connected
                ? t("先保存连接设置", "Save the connection settings first")
                : undefined
            }
            aria-label={t("刷新模型列表", "Refresh models")}
          >
            <RefreshCw size={13} className={loading ? "spin" : ""} />
            {loading ? t("读取中…", "Loading…") : t("刷新", "Refresh")}
          </button>
        </div>
      </div>
      <DetailSelect
        variant="field"
        label={t("模型型号", "Model")}
        value={manual ? "__manual" : draft.aiModel}
        options={modelOptions}
        onChange={(value) => {
          if (value === "__manual") {
            setManual(true);
            return;
          }
          setManual(false);
          const next = value
            ? models.find((m) => m.model === value)
            : defaultModel;
          change({
            ...draft,
            aiModel: value,
            aiReasoningEffort: "",
            aiFastMode:
              next && !next.fast && draft.aiFastMode === "on"
                ? "off"
                : draft.aiFastMode,
          });
        }}
      />
      {manual && (
        <input
          className="ai-model-custom"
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
      <div className="ai-model-options">
        <DetailSelect
          variant="field"
          label={t("思考程度", "Reasoning effort")}
          value={draft.aiReasoningEffort}
          options={effortOptions}
          onChange={(value) => change({ ...draft, aiReasoningEffort: value })}
        />
        <label
          className="ai-fast-toggle"
          title={
            model && !model.fast
              ? t("此模型不支持 FAST", "FAST is unavailable for this model")
              : undefined
          }
        >
          <span>FAST</span>
          <input
            type="checkbox"
            role="switch"
            aria-label="FAST"
            checked={draft.aiFastMode === "on"}
            disabled={!!model && !model.fast && draft.aiFastMode !== "on"}
            onChange={(e) =>
              change({ ...draft, aiFastMode: e.target.checked ? "on" : "off" })
            }
          />
        </label>
      </div>
    </section>
  );
}
