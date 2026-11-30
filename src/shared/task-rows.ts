import { localDay, taskFromOccurrence, type Clock } from "./dates";
import type { Occurrence, Snapshot, Task } from "./types";

export interface TaskRow { task: Task; occurrence?: Occurrence; template?: boolean }

/** One visible record per task/series, shared by task lists and navigation counts. */
export function projectTaskRows(data: Pick<Snapshot, "tasks" | "recurrences" | "occurrences">, zone: string, now: Clock = new Date()): TaskRow[] {
  const today = localDay(zone, now);
  return data.tasks.filter(task => !task.parent_id && !task.deleted_at).map(task => {
    const series = data.recurrences.find(item => item.task_id === task.id);
    if (!series) return { task };
    const ordered = data.occurrences
      .filter(item => item.series_id === series.id && item.status !== "skipped")
      .sort((a, b) => (a.override_date || a.due_date).localeCompare(b.override_date || b.due_date));
    const occurrence = ordered.find(item => item.status === "todo" && (item.override_date || item.due_date) === today)
      || ordered.find(item => item.status === "todo") || ordered.at(-1);
    return occurrence ? { task: taskFromOccurrence(task, occurrence, series.tzid), occurrence } : { task, template: true };
  });
}

const priorityRank = { high: 0, medium: 1, low: 2, none: 3 };

export function compareTasksByPriority(a: Task, b: Task, tieBreak: "activity" | "manual" = "activity"): number {
  const priority = priorityRank[a.priority] - priorityRank[b.priority];
  if (priority) return priority;
  if (tieBreak === "manual") {
    return a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
  }
  return Date.parse(b.latestActivityAt || b.created_at) - Date.parse(a.latestActivityAt || a.created_at) ||
    Date.parse(b.created_at) - Date.parse(a.created_at);
}

/** Keep matching children next to their parent, even when the parent is only context. */
export function groupListTaskRows(rows: TaskRow[], showDone: boolean, tag: string, query = "") {
  const needle = query.trim().toLowerCase();
  const visible = ({ task }: TaskRow) =>
    (showDone || task.status !== "done") &&
    (!tag || task.tags.includes(tag)) &&
    (!needle || [task.title, task.notes, ...task.tags].some(text => text.toLowerCase().includes(needle)));
  const children = new Map<string, TaskRow[]>();
  for (const row of rows) {
    const parentId = row.task.parent_id;
    if (!parentId || !visible(row)) continue;
    const siblings = children.get(parentId);
    if (siblings) siblings.push(row);
    else children.set(parentId, [row]);
  }
  const active: TaskRow[] = [];
  const completed: TaskRow[] = [];
  for (const row of rows) {
    if (row.task.parent_id) continue;
    const nested = children.get(row.task.id) ?? [];
    if (!visible(row) && !nested.length) continue;
    const destination = row.task.status === "todo" || nested.some(child => child.task.status === "todo")
      ? active
      : completed;
    destination.push(row, ...nested);
  }
  return { active, completed };
}
