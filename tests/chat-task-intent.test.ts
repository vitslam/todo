import { describe, expect, it } from "vitest";
import { newTaskIntent, resolveListReply, taskChangeIntent, workListForCapture } from "../src/main/chat-task-intent";
import type { ConversationMessage } from "../src/shared/chat-history";

const title = "数据资产平台梳理数据同步方案";
const lists = [{ id: "life", name: "Life" }, { id: "work", name: "Work" }];

describe("chat task intent", () => {
  it("routes an independent work task directly to Work and honors explicit destinations", () => {
    expect(newTaskIntent(title)).toEqual({ title, work: true });
    expect(taskChangeIntent(title)).toBe(false);
    expect(workListForCapture(title, lists)?.id).toBe("work");
    expect(workListForCapture("新建待办：" + title + "，放到 Life 清单", lists)).toBeUndefined();
    expect(newTaskIntent(title + "完成了吗")).toBeUndefined();
  });

  it("distinguishes a previous-card correction from a standalone task", () => {
    expect(taskChangeIntent("应该是优化 LabelX 平台视频封面加载速度")).toBe(true);
    expect(taskChangeIntent("给数据同步方案加上 LabelX 标签")).toBe(true);
    expect(taskChangeIntent("1、6 已完成")).toBe(true);
    expect(newTaskIntent("这个任务时间推迟了半小时")).toBeUndefined();
    expect(newTaskIntent("新建待办：修复列表里的图片")).toMatchObject({
      title: "修复列表里的图片",
    });
  });

  it("treats project-list moves and confirmations as changes to existing tasks", () => {
    for (const request of [
      "我想试试以项目维度去创建清单，比如 Dataforge 有关的任务全到放到 Dataforge 清单里。你帮我梳理下 work 里的所有任务，能放到其他清单里的全都移动过去",
      "不是让你创建任务，是让你移动 work 里的任务到其他地方",
      "先移动明确匹配的任务",
      "把 Work 清单的 DataForge 待办归入 DataForge 清单",
    ]) {
      expect(taskChangeIntent(request)).toBe(true);
      expect(newTaskIntent(request)).toBeUndefined();
      expect(workListForCapture(request, lists)).toBeUndefined();
    }
    const mobile = "梳理 DataForge 移动端任务";
    expect(newTaskIntent(mobile)).toEqual({ title: mobile, work: true });
    expect(newTaskIntent("创建任务：把 Work 任务移动到其他清单")).toMatchObject({
      title: "把 Work 任务移动到其他清单",
    });
  });

  it("binds a list reply to the original new task across a cancelled turn", () => {
    const history: ConversationMessage[] = [
      { id: "u1", role: "user", content: title },
      { id: "a1", role: "assistant", content: "请问放入哪个清单？", state: "completed" },
      { id: "u2", role: "user", content: "Life", turnId: "attempt" },
      { id: "a2", role: "assistant", content: "", turnId: "attempt", state: "cancelled" },
    ];
    expect(resolveListReply(history, "Work", lists)).toEqual({ title, list: lists[1] });
    expect(resolveListReply([...history, {
      id: "a3", role: "assistant", content: "Other reply", state: "completed",
    }], "Work", lists)).toBeUndefined();
  });
});
