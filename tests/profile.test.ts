import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { prepareTodoProfile } from "../src/main/profile";

it("moves the previous profile and SQLite sidecars without replacing unrelated files", () => {
  const root = mkdtempSync(join(tmpdir(), "todo-profile-"));
  try {
    const legacy = join(root, "Telldo");
    mkdirSync(legacy);
    writeFileSync(join(legacy, "telldo.sqlite"), "database");
    writeFileSync(join(legacy, "telldo.sqlite-wal"), "journal");
    writeFileSync(join(legacy, "memos.sqlite"), "attachments");

    const target = prepareTodoProfile(root);
    expect(target).toBe(join(root, "Todo"));
    expect(existsSync(legacy)).toBe(false);
    expect(readFileSync(join(target, "todo.sqlite"), "utf8")).toBe("database");
    expect(readFileSync(join(target, "todo.sqlite-wal"), "utf8")).toBe("journal");
    expect(readFileSync(join(target, "memos.sqlite"), "utf8")).toBe("attachments");
    expect(prepareTodoProfile(root)).toBe(target);

    writeFileSync(join(target, "telldo.sqlite"), "another profile");
    expect(() => prepareTodoProfile(root)).toThrow(/两份任务数据库/);
    expect(readFileSync(join(target, "todo.sqlite"), "utf8")).toBe("database");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
