import type Database from "./sqlite";
import { taskActivityFields } from "../shared/task-activity";
import type { Task } from "../shared/types";

const visibleChange = Object.keys(taskActivityFields).map(
  key => `json_extract(before_json, '$.${key}') IS NOT json_extract(after_json, '$.${key}')`,
).join(" OR ");

/** Use the latest visible event from each indexed activity log without loading its details. */
export function prepareLatestTaskActivity(tasks: Database.Database, memos: Database.Database) {
  const latestTask = tasks.prepare(`
    SELECT at FROM audit_log WHERE entity=:id
      AND (action IN ('create', 'delete') OR ${visibleChange})
    ORDER BY at DESC LIMIT 1
  `);
  const latestSchedule = tasks.prepare(`
    SELECT at FROM task_schedule_activity WHERE task_id=:id
      AND (${visibleChange})
    ORDER BY at DESC LIMIT 1
  `);
  const latestAttachment = memos.prepare(`
    SELECT at FROM task_attachment_activity WHERE task_id=:id
    ORDER BY at DESC LIMIT 1
  `);
  return (task: Pick<Task, "id" | "created_at">): string => {
    const id = { id: task.id };
    const taskAt = latestTask.get(id)?.at ?? "";
    const scheduleAt = latestSchedule.get(id)?.at ?? "";
    const attachmentAt = latestAttachment.get(id)?.at ?? "";
    // All three logs store UTC ISO timestamps, so lexical order is chronological.
    const latest = [taskAt, scheduleAt, attachmentAt].sort().at(-1);
    return latest || task.created_at;
  };
}
