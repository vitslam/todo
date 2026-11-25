import type { ConversationMessage } from "../shared/chat-history";

type NamedList = { id: string; name: string };
const createPrefix = /^(?:(?:请(?:帮我)?|帮我|麻烦(?:帮我)?)\s*)?(?:(?:新建|创建|新增|添加|记为|记成)\s*(?:(?:一个|一条|一项)\s*)?(?:待办|任务)|新[的]?待办|(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?(?:todo|task))\s*[:：]?\s*/i;
const relativeTask = /(?:刚才|刚刚|上一个|上一条|前面那|之前那|这[个项条几]|那[个项条几]).{0,12}(?:任务|待办|卡片|标题|标签)|(?:刚才|刚刚|前面|之前)(?:那[个项条几]|[建创改提])|^(?:应该是|其实是|我意思是|补充一下|更正|改成|改为|标题|标签|优先级|设为)|(?:this|that|previous|last|above)\s+(?:task|todo|card)|^(?:it should be|actually[ ,]|rename it|set (?:the )?(?:priority|tags?))/i;
const editAction = /(?:改成|改为|改个|改一?下|改到|更正|更名|重命名|标(?:记|成|为)|重开|重新打开|设(?:置|成|为)|改期|推迟|提前|延期|延后|移到|挪到|移至|调到|删除|删掉|完成了|已完成|做完了|补充|更新(?:任务|待办|标题|备注|标签)|修改(?:任务|待办|标题|备注|标签|时间|优先级)|(?:加上|添加|去掉|移除).{0,28}(?:标签|备注|附件)|(?:标题|标签|优先级|截止|提醒).{0,6}(?:加|改|设|删|去掉)|(?:rename|reschedule|postpone|move|delete|remove|complete|reopen|update|mark|set)\b)/i;
const question = /[?？]|(?:了吗|是什么|有哪些|怎么样|进展如何|现在如何|完成没)[。.!！]?$|^(?:请问|告诉我|请告诉我|查询|查一下|搜一下|找一下|列出|显示|看看|what\b|which\b|when\b|how\b|show\b|find\b|list\b|can you tell)/i;
const workTopic = /数据(?:资产|同步|处理|治理|管道|接入)|(?:data\s+(?:sync|asset|platform|pipeline|migration)|labelx|dataforge)/i;
const workAction = /梳理|制定|优化|确认|排查|核对|修复|设计|实现|整理|对齐|接入|完善|迁移|调研|同步方案|review|plan|design|investigate|optimi[sz]e/i;
const listQuestion = /(?:放|归|加|记|选|安排|存).{0,12}(?:哪个|哪一个|哪[个张份]|什么)清单|(?:哪个|哪一个|什么)清单|(?:which|what)\s+(?:existing\s+)?list/i;

const moveTasks = /(?:^|[，。；、,;\s]|先|再|请|帮我|让你)(?:移动|转移|挪动)(?!端|设备|应用|网络).{0,30}(?:任务|待办)|(?:任务|待办|清单).{0,48}(?:移动|转移|挪动)(?:过[去来]|去|到|至)|(?:把|将).{0,30}(?:任务|待办).{0,12}(?:放到|放入|归到|归入|分到).{0,24}清单/;

export function taskChangeIntent(text: string) {
  return referredToRecentTask(text) || editAction.test(text) || moveTasks.test(text);
}

export function referredToRecentTask(text: string) {
  return relativeTask.test(text) ||
    /^(?:第\s*)?[\d一二三四五六]+(?:[、,\s\d一二三四五六条项]*)(?:都)?\s*(?:已完成|完成了|改到|标记)|^(?:改一?下|改个标题)$|^(?:延期|提前|推迟|延后|完成|加上|改到|删除|删掉|重新打开)(?:这|那|到|了|[。！!]|$)/.test(text);
}

export function newTaskIntent(text: string) {
  const explicit = text.match(createPrefix)?.[0];
  if (explicit) {
    const title = text.slice(explicit.length).trim();
    return { title: title || undefined, work: workTopic.test(title) };
  }
  if (text.length <= 120 && !taskChangeIntent(text) && !question.test(text) &&
      workTopic.test(text) && workAction.test(text)) {
    return { title: text, work: true };
  }
  return undefined;
}

export function resolveListReply(
  messages: ConversationMessage[],
  text: string,
  lists: NamedList[],
): { title: string; list: NamedList } | undefined {
  const key = (name: string) => name.trim().normalize("NFKC").toLowerCase();
  const matches = lists.filter(list => key(list.name) === key(text));
  if (matches.length !== 1) return;
  const cancelledTurns = new Set(messages.filter(item => item.state === "cancelled" || item.error)
    .map(item => item.turnId || item.id));
  const recent = messages.filter(item => !cancelledTurns.has(item.turnId || item.id));
  const prompt = recent.at(-1);
  if (prompt?.role !== "assistant" || (prompt.state && prompt.state !== "completed") ||
      prompt.sources?.length || prompt.appliedProposalIds?.length || prompt.proposalId ||
      !listQuestion.test(prompt.content)) return;
  const original = [...recent.slice(0, -1)].reverse().find(item => item.role === "user");
  if (!original || !original.content.trim() || original.content.length > 500 ||
      (!newTaskIntent(original.content) &&
        (taskChangeIntent(original.content) || question.test(original.content)))) return;
  return { title: original.content, list: matches[0] };
}

export function workListForCapture(text: string, lists: NamedList[]) {
  if (!newTaskIntent(text)?.work) return undefined;
  const lower = text.toLowerCase();
  // An explicit destination in the request outranks inferred Work.
  if (lists.some(list => lower.includes(list.name.toLowerCase()) &&
    /清单|放进|放入|归到|move to|list/i.test(text))) return undefined;
  return lists.find(list => /^(work|工作)$/i.test(list.name));
}
