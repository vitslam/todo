import {describe,it,expect} from "vitest";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {TaskService} from "../src/main/task-service";
import {MemoService} from "../src/main/memo-service";
import { prepareLatestTaskActivity } from "../src/main/task-activity";

describe("task activity is transactional",()=>{
  it("uses the latest visible task, schedule or attachment event for sorting", async () => {
    const dir = mkdtempSync(join(tmpdir(), "telldo-activity-sort-"));
    const tasks = new TaskService(":memory:");
    const memos = new MemoService(dir);
    try {
      const task = tasks.createTask({ title: "Older task", due_kind: "date", due_date: "2030-01-01" });
      const latest = prepareLatestTaskActivity(tasks.db, memos.db);
      const created = "2026-11-18T00:00:00.000Z";
      const changed = "2026-11-19T00:00:00.000Z";
      const repeated = "2026-11-20T00:00:00.000Z";
      const attached = "2026-11-21T00:00:00.000Z";
      const noOp = "2026-11-22T00:00:00.000Z";
      tasks.db.prepare("UPDATE audit_log SET at=? WHERE entity=?").run(created, task.id);
      expect(latest(task)).toBe(created);

      const updated = tasks.updateTask(task.id, task.version, { notes: "New details" });
      tasks.db.prepare("UPDATE audit_log SET at=? WHERE entity=? AND action='update'").run(changed, task.id);
      tasks.updateTask(task.id, updated.version, {});
      tasks.db.prepare("UPDATE audit_log SET at=? WHERE entity=? AND at NOT IN (?,?)")
        .run(noOp, task.id, created, changed);
      expect(latest(task)).toBe(changed);

      tasks.schedules.setRecurrence(task.id, {
        rrule: "FREQ=DAILY", dtstart: "2030-01-01", tzid: "Asia/Shanghai",
      });
      tasks.db.prepare("UPDATE task_schedule_activity SET at=? WHERE task_id=?").run(repeated, task.id);
      expect(latest(task)).toBe(repeated);

      const memo = await memos.create({ text: "notes", attachments: [{ name: "notes.txt", bytes: Buffer.from("notes") }] });
      memos.attachToTask(task.id, [memo.attachments[0].id]);
      memos.db.prepare("UPDATE task_attachment_activity SET at=? WHERE task_id=?").run(attached, task.id);
      expect(latest(task)).toBe(attached);
      expect(latest({ id: "preexisting-task", created_at: created })).toBe(created);
    } finally {
      memos.close();
      tasks.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
 it("records successful task edits and does not record failed writes",()=>{
  const s=new TaskService(":memory:");try{const task=s.createTask({title:"Example",list_id:s.listLists()[0].id});s.updateTask(task.id,task.version,{priority:"high",status:"done"});expect(()=>s.updateTask(task.id,task.version,{title:"stale"})).toThrow();const rows=s.db.prepare("SELECT action,before_json,after_json FROM audit_log WHERE entity=? ORDER BY rowid").all(task.id);expect(rows.map(x=>x.action)).toEqual(["create","update"]);expect(JSON.parse(rows[1].before_json).priority).toBe("none");expect(JSON.parse(rows[1].after_json)).toMatchObject({priority:"high",status:"done"});}finally{s.close();}
 });
 it("records recurrence and occurrence changes, and rolls them back with failed writes",()=>{
  const s=new TaskService(":memory:");try{const task=s.createTask({title:"Repeat",list_id:s.listLists()[0].id,due_kind:"date",due_date:"2030-01-01"});const r=s.schedules.setRecurrence(task.id,{rrule:"FREQ=DAILY",dtstart:"2030-01-01",tzid:"Asia/Shanghai"});const occurrence=s.schedules.listOccurrences()[0];s.schedules.updateOccurrence(r.id,occurrence.occurrence_key,{status:"done"},occurrence.version);expect(()=>s.db.transaction(()=>{s.schedules.removeRecurrence(task.id);throw Error("rollback");})()).toThrow();const events=s.db.prepare("SELECT kind,before_json,after_json FROM task_schedule_activity WHERE task_id=? ORDER BY rowid").all(task.id);expect(events.map(e=>e.kind)).toEqual(["repeat","occurrence"]);expect(JSON.parse(events[1].after_json).status).toBe("done");expect(s.schedules.listRecurrences()).toHaveLength(1);}finally{s.close();}
 });
 it("records attachment additions and removals only when they commit",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"telldo-activity-"));const s=new TaskService(":memory:");const m=new MemoService(dir);try{const task=s.createTask({title:"Files",list_id:s.listLists()[0].id});const memo=await m.create({text:"test",attachments:[{name:"note.txt",bytes:Buffer.from("hello")}]});const file=memo.attachments[0];m.attachToTask(task.id,[file.id]);m.attachToTask(task.id,[file.id]);expect(()=>m.db.transaction(()=>{m.detachFromTask(task.id,[file.id]);throw Error("rollback");})()).toThrow();m.detachFromTask(task.id,[file.id]);const events=m.db.prepare("SELECT kind,name FROM task_attachment_activity WHERE task_id=? ORDER BY rowid").all(task.id);expect(events.map(e=>[e.kind,e.name])).toEqual([["attachment_add","note.txt"],["attachment_remove","note.txt"]]);}finally{m.close();s.close();rmSync(dir,{recursive:true,force:true});}
 });
});
