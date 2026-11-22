import type { ContextScheduleItem } from "./context-repository";
import type { ChatSource } from "../shared/conversation";
import type { Task, List, Proposal } from "../shared/types";
import type { MemoAttachment } from "../shared/memo";
import type { TaskService } from "./task-service";

type RecordSource = {
  id: string;
  title: string;
  body: string;
  summary: string;
  created_at: string;
  attachments: unknown[];
};
/** Bounded display snapshots of records already retrieved in this turn. */
export function chatSources(
  tasks: Task[],
  records: RecordSource[],
  lists: Pick<List, "id" | "name">[],
  attachments: (id: string) => MemoAttachment[],
  schedule: ContextScheduleItem[] = [],
  selection?: {summary: string; taskIds?: string[]; references?: {kind: "task" | "memo"; id: string}[]},
  limit = 6,
): ChatSource[] {
  // Retrieved candidates are not automatically sources for the final answer.
  if (selection) {
    const normalized = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const summary = normalized(selection.summary);
    const relevant = (kind: "task" | "memo", id: string, title: string) =>
      (kind === "task" && selection.taskIds?.includes(id)) ||
      selection.references?.some(ref => ref.kind === kind && ref.id === id) ||
      (normalized(title).length > 0 && summary.includes(normalized(title)));
    tasks = tasks.filter(task => relevant("task", task.id, task.title));
    records = records.filter(record => relevant("memo", record.id, record.title));
    schedule = schedule.filter(item => relevant("task", item.task_id, item.title));
    const position = (title: string) => { const at = summary.indexOf(normalized(title)); return at < 0 ? Number.MAX_SAFE_INTEGER : at; };
    tasks.sort((a, b) => position(a.title) - position(b.title));
    records.sort((a, b) => position(a.title) - position(b.title));
  }
  const files = (values: unknown[]): NonNullable<ChatSource["attachments"]> =>
    values.slice(0, 3).flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const file = value as Record<string, unknown>;
      if (typeof file.id !== "string" || typeof file.name !== "string")
        return [];
      const kind =
        file.kind === "image" ? ("image" as const) : ("file" as const);
      return [
        {
          id: file.id,
          name: file.name.slice(0, 200),
          kind,
          ...(kind === "image"
            ? {
                previewUrl: `telldo-memo://attachment/${encodeURIComponent(file.id)}`,
              }
            : {}),
        },
      ];
    });
  const scheduled = schedule
    .filter(
      (item, index, items) =>
        !tasks.some((task) => task.id === item.task_id) &&
        items.findIndex((other) => other.task_id === item.task_id) === index,
    )
    .slice(0, Math.max(0, limit - tasks.length));
  return [
    ...tasks.slice(0, limit).map((task): ChatSource => ({
      kind: "task",
      id: task.id,
      title: task.title.slice(0, 200),
      text: task.notes.slice(0, 500),
      listName: lists.find((list) => list.id === task.list_id)?.name,
      status: task.status,
      priority: task.priority,
      tags: task.tags,
      reminderAt: task.reminder_at || undefined,
      createdAt: task.created_at,
      ...(task.completed_at ? {completedAt: task.completed_at} : {}),
      dueDate: task.due_date || task.planned_date || undefined,
      dueAt: task.due_at || undefined,
      timeZone: task.time_zone || undefined,
      attachments: files(attachments(task.id)),
    })),
    ...scheduled.map((item): ChatSource => ({
      kind: "task",
      id: item.task_id,
      title: item.title.slice(0, 200),
      status: item.status,
      listName: lists.find((list) => list.id === item.list_id)?.name,
      dueDate: item.due_date || item.planned_date || undefined,
      dueAt: item.due_at || undefined,
      timeZone: item.time_zone || undefined,
    })),
    ...records
      .slice(0, Math.max(0, limit - tasks.length - scheduled.length))
      .map((record): ChatSource => ({
        kind: "memo",
        id: record.id,
        title: record.title.slice(0, 200),
        text: (record.body || record.summary).slice(0, 500),
        createdAt: record.created_at,
        attachments: files(record.attachments),
      })),
  ];
}

/** Build receipts from the rows that were actually applied, in first-action order. */
export function appliedTaskSources(
  service: TaskService,
  proposals: Iterable<Proposal>,
  attachments: (id: string) => MemoAttachment[],
): { sources: ChatSource[]; complete: boolean } {
  const ids = new Set<string>();
  let complete = true;
  for (const proposal of proposals) {
    if (proposal.status !== "applied") continue;
    for (const id of service.proposalTaskTargets(proposal)) {
      if (id) ids.add(id);
      else complete = false;
    }
  }
  if (!ids.size) return { sources: [], complete: false };
  const tasks = [...ids].flatMap((id) => {
    try {
      return [service.getTask(id)];
    } catch {
      // A later action may have deleted this task.
      return [];
    }
  });
  const sources = chatSources(tasks, [], service.listLists(), attachments, [], undefined, 100);
  return { sources, complete: complete && sources.length === ids.size };
}
