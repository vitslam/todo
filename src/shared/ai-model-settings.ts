export interface AIModelSettings {
  model: string;
  effort: string;
  fast: "default" | "on" | "off";
}
export interface AIModelOption {
  model: string;
  name: string;
  isDefault: boolean;
  defaultEffort: string;
  efforts: string[];
  fast: boolean;
  fastDescription: string;
}
export const DEFAULT_MODEL_SETTINGS: AIModelSettings = {
  model: "",
  effort: "",
  fast: "default",
};
export function validateModelSettings(value: AIModelSettings): AIModelSettings {
  if (
    !value ||
    typeof value.model !== "string" ||
    (value.model !== "" &&
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value.model)) ||
    typeof value.effort !== "string" ||
    (value.effort !== "" && !/^[a-z][a-z0-9_-]{0,31}$/.test(value.effort)) ||
    !["default", "on", "off"].includes(value.fast)
  )
    throw Error("Invalid model settings / 模型设置无效");
  return value;
}
export function modelExecArgs(value: AIModelSettings): string[] {
  validateModelSettings(value);
  const args: string[] = [];
  if (value.model) args.push("--model", value.model);
  if (value.effort)
    args.push("-c", `model_reasoning_effort=${JSON.stringify(value.effort)}`);
  if (value.fast !== "default")
    args.push(
      "-c",
      `service_tier=${JSON.stringify(value.fast === "on" ? "priority" : "default")}`,
    );
  if (value.fast === "on") args.push("--enable", "fast_mode");
  return args;
}
export function checkedModels(input: unknown): AIModelOption[] {
  if (!Array.isArray(input) || input.length > 500)
    throw Error("Invalid model catalog / 模型目录无效");
  return input
    .filter((m) => m && typeof m.model === "string" && !m.hidden)
    .map((m) => ({
      model: m.model.slice(0, 200),
      name:
        typeof m.displayName === "string"
          ? m.displayName.slice(0, 200)
          : m.model,
      isDefault: m.isDefault === true,
      defaultEffort:
        typeof m.defaultReasoningEffort === "string"
          ? m.defaultReasoningEffort
          : "",
      efforts: Array.isArray(m.supportedReasoningEfforts)
        ? m.supportedReasoningEfforts
            .map((e: any) => e.reasoningEffort)
            .filter(
              (e: unknown) =>
                typeof e === "string" && /^[a-z][a-z0-9_-]{0,31}$/.test(e),
            )
        : [],
      fast:
        (m.serviceTiers || []).some(
          (t: any) => t.id === "priority" || t.id === "fast",
        ) || (m.additionalSpeedTiers || []).includes("fast"),
      fastDescription:
        (m.serviceTiers || [])
          .find((t: any) => t.id === "priority" || t.id === "fast")
          ?.description?.slice(0, 300) || "",
    }));
}
