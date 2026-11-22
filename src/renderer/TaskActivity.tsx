import { useCallback, useEffect, useRef, useState } from "react";
import { DateTime } from "luxon";
import { ChevronDown, History } from "lucide-react";
import type { Task, List } from "../shared/types";
import { taskActivityFields } from "../shared/task-activity";
import "./task-activity.css";

type Event = {id:string; at:string; kind:string; name?:string; before:Record<string,unknown>|null; after:Record<string,unknown>|null};
type Page = {events:Event[];hasMore:boolean};
export default function TaskActivity({task,lists,zone,isZh}: {task:Task;lists:List[];zone:string;isZh:boolean}) {
 const [open,setOpen]=useState(false), [events,setEvents]=useState<Event[]>([]), [loaded,setLoaded]=useState(false), [more,setMore]=useState(false), [loading,setLoading]=useState(false), [error,setError]=useState("");
 const t=(zh:string,en:string)=>isZh?zh:en;
 const when=(value:string)=>{const dt=DateTime.fromISO(value,{setZone:true}).setZone(zone).setLocale(isZh?"zh-CN":"en");return dt.isValid?dt.toFormat(isZh?"yyyy年M月d日 HH:mm":"MMM d, yyyy HH:mm"):value;};
 const attachmentIds = task.attachments?.map(file => file.id).join(",") ?? "";
 const latestLoad = useRef(0);
 const load = useCallback(async (offset: number) => {
  const request = ++latestLoad.current;
  setLoading(true);
  setError("");
  try {
   const page = await window.telldo.invoke<Page>("taskActivity", task.id, offset);
   if (request !== latestLoad.current) return;
   setEvents(previous => offset ? [...previous, ...page.events] : page.events);
   setMore(page.hasMore);
   setLoaded(true);
  } catch (error) {
   if (request === latestLoad.current) setError(String(error).replace(/^Error: /, ""));
  } finally {
   if (request === latestLoad.current) setLoading(false);
  }
 }, [task.id]);
 useEffect(() => {
  if (open) void load(0);
  return () => { latestLoad.current++; };
 }, [open, attachmentIds, load]);

 const label=(key:string)=>taskActivityFields[key]?.[isZh?0:1] || key;
 function format(key:string,value:unknown):string {
  if(value===null || value===undefined || value==="" || (Array.isArray(value)&&!value.length))return t("无","None");
  if(key==="list_id")return lists.find(l=>l.id===value)?.name || t("已删除清单","Deleted list");
  if(key==="priority")return ({none:t("无","None"),low:t("低","Low"),medium:t("中","Medium"),high:t("高","High")} as Record<string,string>)[String(value)] || String(value);
  if(key==="status")return ({todo:t("待办","To do"),done:t("已完成","Completed"),skipped:t("已跳过","Skipped")} as Record<string,string>)[String(value)] || String(value);
  if(key==="due_kind")return ({none:t("无","None"),date:t("仅日期","Date"),datetime:t("日期与时间","Date & time")} as Record<string,string>)[String(value)] || String(value);
  if(key==="rrule") {const v=String(value);if(v==="FREQ=DAILY")return t("每天","Daily");if(v==="FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")return t("工作日","Weekdays");if(v.startsWith("FREQ=WEEKLY"))return t("每周","Weekly")+" · "+v.replace("FREQ=WEEKLY;BYDAY=","");if(v.startsWith("FREQ=MONTHLY"))return t("每月","Monthly")+" · "+v.replace("FREQ=MONTHLY;","");return v;}
  if(Array.isArray(value))return value.join(", ");
  if(typeof value==="string" && /(?:Z|[+-]\d\d:\d\d)$/.test(value))return when(value);
  return String(value);
 }
 function render(event:Event){
  const before=event.before || {}, after=event.after || {};
  const keys=Object.keys(taskActivityFields).filter(key=>JSON.stringify(before[key] ?? null)!==JSON.stringify(after[key] ?? null));
  if(event.kind === "create")return <span>{t("创建任务","Task created")}</span>;
  if(event.kind === "delete")return <span>{t("删除任务","Task deleted")}</span>;
  if(event.kind === "attachment_add" || event.kind === "attachment_remove")return <span>{event.kind === "attachment_add"?t("添加附件","Added attachment"):t("移除附件","Removed attachment")} · {event.name}</span>;
  if(!keys.length)return null;
  const heading=event.kind === "undo"?t("撤销修改","Change undone"):event.kind === "repeat"?t("修改重复设置","Repeat updated"):event.kind === "occurrence"?t("修改单次日程","Occurrence updated"):before.status!==after.status?(after.status==="done"?t("完成任务","Completed task"):after.status==="todo"?t("重新打开任务","Reopened task"):t("修改任务","Task updated")):t("修改任务","Task updated");
  return <><span>{heading}{event.kind === "occurrence" && typeof after.occurrence_key === "string" ? ` · ${after.occurrence_key}` : ""}</span><div className="task-activity-changes">{keys.map(key=>key==="notes"?<details key={key}><summary>{t("备注已修改，查看变化","Notes changed · View changes")}</summary><div className="task-activity-notes"><p>{t("修改前","Before")}: {format(key,before[key])}</p><p>{t("修改后","After")}: {format(key,after[key])}</p></div></details>:<div key={key}><span>{label(key)}: </span>{format(key,before[key])} → {format(key,after[key])}</div>)}</div></>;
 }
 return <section className="task-activity-section">
  <div className="task-activity-meta"><span>{t("创建于","Created")} · {when(task.created_at)}</span>{task.completed_at && <span>{t("完成于","Completed")} · {when(task.completed_at)}</span>}</div>
  <details className="task-card-disclosure task-activity" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
   <summary><History size={16}/><span>{t("活动记录","Activity")}</span><span className="task-card-summary"/><ChevronDown size={15}/></summary>
   <div className="task-activity-list">
    {events.map(event=>{const body=render(event);return body?<div className="task-activity-item" key={event.id}><time>{when(event.at)}</time><div>{body}</div></div>:null;})}
    {loaded && !events.length && <p>{t("暂无可用的历史记录","No activity history available")}</p>}
    {error && <p role="alert">{t("记录读取失败","Could not load activity")} <button type="button" onClick={()=>void load(events.length)}>{t("重试","Retry")}</button></p>}
    {more && <button type="button" disabled={loading} onClick={()=>void load(events.length)}>{t("加载更多","Load more")}</button>}
    {loading && <p>{t("加载中…","Loading…")}</p>}
   </div>
  </details>
 </section>;
}
