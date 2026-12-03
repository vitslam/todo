import { _electron as electron, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const dir = await mkdtemp(join(tmpdir(), "todo-status-smoke-"));
const executablePath = process.env.TODO_EXECUTABLE;
const app = await electron.launch({
  ...(executablePath ? { executablePath } : {}),
  args: [
    ...(executablePath ? [] : [process.cwd()]),
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
  ],
  env: { ...process.env, TODO_TEST_DATA: dir, PATH: "/usr/bin:/bin" },
});

try {
  const page = await app.firstWindow();
  await page.waitForSelector(".app-shell");
  const invoke = (method, ...args) =>
    page.evaluate(({ method, args }) => window.todo.invoke(method, ...args), { method, args });
  await invoke("settings", { language: "en" });
  const list = await invoke("createList", "Status regression", "#b97868");
  const task = await invoke("createTask", { list_id: list.id, title: "Check card stability" });
  await page.reload();
  await page.locator(".list-nav").getByText(list.name, { exact: true }).click();
  await page.locator(".task-title-text").getByText(task.title, { exact: true }).click();

  const card = page.getByRole("dialog", { name: "Task details" });
  const title = card.getByRole("textbox", { name: "Title", exact: true });
  const checkbox = card.getByRole("checkbox", { name: "Completed" });
  await expect(checkbox).toBeVisible();
  await page.evaluate(async () => {
    const panel = document.querySelector(".task-detail-card");
    const overlay = panel.parentElement;
    await Promise.allSettled(overlay.getAnimations({ subtree: true }).map(animation => animation.finished));
    window.cardProbe = { panel, overlay, animations: [] };
    document.addEventListener("animationstart", event => {
      if (event.animationName.startsWith("record-")) {
        window.cardProbe.animations.push(event.animationName);
      }
    });
  });
  await title.fill("Unsaved edit");

  // Alternate which IPC result arrives first: a background snapshot or the status write.
  await app.evaluate(({ ipcMain }) => {
    const dispatch = ipcMain._invokeHandlers.get("todo:invoke");
    const delay = () => new Promise(resolve => setTimeout(resolve, 240));
    let statusWrites = 0;
    ipcMain.removeHandler("todo:invoke");
    ipcMain.handle("todo:invoke", async (event, method, ...args) => {
      if (method === "snapshot" && statusWrites % 2 === 0 && statusWrites > 0) {
        await delay();
      }
      const result = await dispatch(event, method, ...args);
      if (method === "updateTask" && Object.hasOwn(args[2], "status")) {
        statusWrites++;
        event.sender.send("todo:event", { type: "changed" });
        if (statusWrites % 2 === 1) await delay();
      }
      return result;
    });
  });

  for (const done of [true, false, true, false]) {
    await checkbox.click();
    if (done) await expect(checkbox).toBeChecked();
    else await expect(checkbox).not.toBeChecked();
    await expect(checkbox).toBeEnabled();
    await expect(title).toHaveValue("Unsaved edit");
    const probe = await page.evaluate(() => {
      const { panel, overlay, animations } = window.cardProbe;
      return {
        samePanel: panel === document.querySelector(".task-detail-card"),
        sameOverlay: overlay === document.querySelector(".task-detail-card")?.parentElement,
        animations,
      };
    });
    assert.deepEqual(probe, { samePanel: true, sameOverlay: true, animations: [] });
  }
  const saved = (await invoke("snapshot")).tasks.find(record => record.id === task.id);
  assert.equal(saved.status, "todo");
  assert.equal(saved.title, task.title);
  console.log("PASS: repeated status toggles preserve the task card, backdrop, and unsaved draft.");
} finally {
  await app.close();
  await rm(dir, { recursive: true, force: true });
}
