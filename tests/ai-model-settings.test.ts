import { describe, it, expect } from "vitest";
import {
  DEFAULT_MODEL_SETTINGS,
  checkedModels,
  modelExecArgs,
  validateModelSettings,
} from "../src/shared/ai-model-settings";
describe("AI model settings", () => {
  it("preserves Codex defaults and explicitly overrides FAST when requested", () => {
    expect(modelExecArgs(DEFAULT_MODEL_SETTINGS)).toEqual([]);
    expect(
      modelExecArgs({ model: "gpt-6.1-sol", effort: "low", fast: "on" }),
    ).toEqual([
      "--model",
      "gpt-6.1-sol",
      "-c",
      'model_reasoning_effort="low"',
      "-c",
      'service_tier="priority"',
      "--enable",
      "fast_mode",
    ]);
    expect(modelExecArgs({ model: "", effort: "", fast: "off" })).toEqual([
      "-c",
      'service_tier="default"',
    ]);
  });
  it("rejects invalid values before saving or invoking Codex", () => {
    for (const value of [
      { model: "--evil", effort: "", fast: "on" },
      { model: "ok", effort: "bad value", fast: "off" },
      { model: "", effort: "", fast: "invalid" },
    ])
      expect(() => validateModelSettings(value as any)).toThrow(
        /Invalid model/,
      );
  });
  it("uses the model catalog's available efforts and FAST capability", () => {
    expect(
      checkedModels([
        {
          model: "one",
          displayName: "One",
          isDefault: true,
          defaultReasoningEffort: "medium",
          supportedReasoningEfforts: [
            { reasoningEffort: "medium" },
            { reasoningEffort: "high" },
          ],
          serviceTiers: [{ id: "priority", description: "Fast mode" }],
        },
        { model: "hidden", hidden: true },
        { model: "two" },
      ]),
    ).toEqual([
      {
        model: "one",
        name: "One",
        isDefault: true,
        defaultEffort: "medium",
        efforts: ["medium", "high"],
        fast: true,
        fastDescription: "Fast mode",
      },
      {
        model: "two",
        name: "two",
        isDefault: false,
        defaultEffort: "",
        efforts: [],
        fast: false,
        fastDescription: "",
      },
    ]);
  });
});
