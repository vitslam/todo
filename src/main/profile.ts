import { existsSync, readlinkSync, renameSync } from "node:fs";
import { join } from "node:path";

function assertLegacyProfileClosed(directory: string) {
  try {
    const lock = readlinkSync(join(directory, "SingletonLock"));
    const pid = Number(lock.match(/-(\d+)$/)?.[1]);
    if (!Number.isSafeInteger(pid) || pid < 1) return;
    process.kill(pid, 0);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "EINVAL" || code === "ESRCH") return;
    if (code !== "EPERM") throw error;
  }
  throw new Error("Quit the previous application before moving its data / 请先退出旧版应用再迁移数据");
}

export function prepareTodoProfile(appData: string): string {
  const directory = join(appData, "Todo");
  const legacy = join(appData, "Telldo");
  if (!existsSync(directory) && existsSync(legacy)) {
    assertLegacyProfileClosed(legacy);
    try { renameSync(legacy, directory); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !existsSync(directory)) throw error;
    }
  }

  const oldDatabase = join(directory, "telldo.sqlite");
  const database = join(directory, "todo.sqlite");
  if (existsSync(oldDatabase)) {
    if (existsSync(database)) throw new Error("Both task databases exist / 检测到两份任务数据库");
    // Preserve any WAL left by a stopped application; move the main file last.
    for (const suffix of ["-wal", "-shm", ""]) {
      const from = oldDatabase + suffix;
      const to = database + suffix;
      if (existsSync(from)) {
        if (existsSync(to)) throw new Error("Task database migration files conflict / 任务数据库迁移文件冲突");
        renameSync(from, to);
      }
    }
  }
  return directory;
}
