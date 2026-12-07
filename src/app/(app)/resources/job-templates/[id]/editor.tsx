"use client";

import { ArrowDown, ArrowUp, Braces, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Covers, Priority } from "@prisma/client";
import { useAction } from "@/components/tasks/use-action";
import { Button, inputBase, inputClass } from "@/components/ui";
import { PRIORITIES, PRIORITY_META } from "@/lib/task-meta";
import { RepeatPicker } from "@/components/repeat-picker";
import { VariableInput } from "@/components/variable-input";
import { formatDate } from "@/lib/dates";
import { COVERS_LABELS, defaultPeriodPattern, hasVariables, renderName, type NameContext } from "@/lib/name-vars";
import type { RepeatRule } from "@/lib/recurrence";
import { addTemplateTask, deleteTemplate, deleteTemplateTask, moveTemplateTask, renameOpenFromTemplate, setTemplateNaming, setTemplateRepeat, updateTemplate, updateTemplateTask } from "../actions";

type T = { id: string; title: string; dueOffsetDays: number | null; estimateMinutes: number | null; priority: Priority; resourceId: string | null; subtasks: T[] };
type Opt = { id: string; title: string };

function Row({ t, depth, resources, first, last, preview }: { t: T; depth: number; resources: Opt[]; first: boolean; last: boolean; preview: NameContext }) {
  const { run, toast } = useAction();
  const save = (patch: Parameters<typeof updateTemplateTask>[1]) => run(() => updateTemplateTask(t.id, patch));
  const k = `${t.id}-${t.title}-${t.dueOffsetDays}-${t.estimateMinutes}`;
  return (
    <div className="grid grid-cols-[1fr_80px_80px_110px_minmax(140px,220px)_80px] items-center gap-2 border-b border-border px-3 py-2 last:border-0" style={{ paddingLeft: 12 + depth * 28 }}>
      {toast}
      <VariableInput key={`t${k}`} compact defaultValue={t.title} onCommit={(title) => save({ title })} preview={preview} ariaLabel="Task title" inputClassName={`${inputClass} py-1 ${depth ? "text-xs" : "font-medium"}`} />
      <input key={`d${k}`} type="number" min={0} defaultValue={t.dueOffsetDays ?? ""} placeholder="—" onBlur={(e) => save({ dueOffsetDays: e.target.value === "" ? null : Number(e.target.value) })} className={`${inputBase} w-full py-1 text-right`} aria-label="Due (days after start)" />
      <input key={`e${k}`} type="number" min={0} step={0.25} defaultValue={t.estimateMinutes ? Math.round((t.estimateMinutes / 60) * 100) / 100 : ""} placeholder="—" onBlur={(e) => save({ estimateMinutes: e.target.value === "" ? null : Math.round(Number(e.target.value) * 60) })} className={`${inputBase} w-full py-1 text-right`} aria-label="Estimate (hours)" />
      <select value={t.priority} onChange={(e) => save({ priority: e.target.value as Priority })} className={`${inputBase} py-1 text-xs`} aria-label="Priority">
        {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
      </select>
      <select value={t.resourceId ?? ""} onChange={(e) => save({ resourceId: e.target.value || null })} className={`${inputBase} py-1 text-xs`} aria-label="SOP">
        <option value="">No SOP</option>
        {resources.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
      </select>
      <div className="flex items-center justify-end gap-0.5 text-muted">
        <button disabled={first} onClick={() => run(() => moveTemplateTask(t.id, -1))} className="rounded p-1 hover:text-foreground disabled:opacity-30" aria-label="Move up"><ArrowUp size={13} /></button>
        <button disabled={last} onClick={() => run(() => moveTemplateTask(t.id, 1))} className="rounded p-1 hover:text-foreground disabled:opacity-30" aria-label="Move down"><ArrowDown size={13} /></button>
        <button onClick={() => confirm(`Delete "${t.title}"${t.subtasks.length ? " and its subtasks" : ""}?`) && run(() => deleteTemplateTask(t.id))} className="rounded p-1 hover:text-danger" aria-label="Delete"><Trash2 size={13} /></button>
      </div>
    </div>
  );
}

export function TemplateEditor({ id, name, description, repeat, namePattern, covers, anchor, tasks, resources }: {
  id: string;
  name: string;
  description: string;
  repeat: RepeatRule | null;
  namePattern: string;
  covers: Covers;
  anchor: string;
  tasks: T[];
  resources: Opt[];
}) {
  const { run, pending, toast } = useAction();
  const [v, setV] = useState({ name, description });
  const [rule, setRule] = useState(repeat);
  const [cover, setCover] = useState(covers);
  const [pattern, setPattern] = useState(namePattern);
  const [renamed, setRenamed] = useState<string | null>(null);
  // Previews use an example client with a February year-end.
  const preview: NameContext = { date: anchor, covers: cover, yearEndMonth: 2, client: "Example Client (Pty) Ltd" };
  const shownName = renderName(rule && !hasVariables(pattern || name) ? `${pattern || name} – ${defaultPeriodPattern(rule.freq)}` : pattern || name, preview);
  const dirty = v.name !== name || v.description !== description;
  return (
    <div className="space-y-4">
      {toast}
      <div className="space-y-2">
        <input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={`${inputClass} text-lg font-semibold`} aria-label="Template name" />
        <input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} placeholder="What this job covers" className={inputClass} aria-label="Description" />
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-background px-3 py-2.5">
          <span className="text-sm font-medium">Repeats</span>
          <RepeatPicker value={repeat} anchor={anchor} allowAfterDays={false} onChange={(r) => { setRule(r); run(() => setTemplateRepeat(id, r)); }} className="w-72" />
          <span className="text-xs text-muted">{rule ? "Each project from this template is followed by the next one automatically (e.g. one per month), with all these tasks." : "One-off: projects from this template don't repeat."}</span>
        </div>
        <div className="space-y-2 rounded-lg bg-background px-3 py-2.5">
          <div className="flex flex-wrap items-start gap-3">
            <span className="mt-1.5 text-sm font-medium">Project name</span>
            <VariableInput
              defaultValue={namePattern}
              placeholder={`${name} – e.g. {{month_name}} {{year}} or FY{{fy}}`}
              onCommit={(v) => { setPattern(v); run(() => setTemplateNaming(id, { namePattern: v, covers: cover })); }}
              preview={null}
              allowEmpty
              ariaLabel="Project name pattern"
              className="min-w-64 flex-1"
              inputClassName={`${inputBase} w-full`}
            />
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium">Names cover</span>
              <select
                value={cover}
                onChange={(e) => { const c = e.target.value as Covers; setCover(c); run(() => setTemplateNaming(id, { namePattern: pattern, covers: c })); }}
                className={`${inputBase} py-1.5`}
                aria-label="Names cover"
              >
                {Object.entries(COVERS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
          <p className="text-xs text-muted">
            A project starting {formatDate(anchor, { day: "numeric", month: "long", year: "numeric" })} would be called <strong className="text-foreground">{shownName}</strong>. Task titles below can use variables too (the <Braces size={11} className="inline" /> button); they fill in from the project&apos;s period.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => confirm("Rename this template's open projects and their unfinished tasks to match the current names?") && run(() => renameOpenFromTemplate(id), (r) => setRenamed(`Renamed ${(r as { renamed?: number }).renamed ?? 0} open projects and tasks.`))}
            >
              Rename open ones too
            </Button>
            <span className="text-xs text-muted">{renamed ?? "Changes apply to projects started from now on. Use this to update ones already open."}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={!dirty || pending} onClick={() => run(() => updateTemplate(id, v))}>Save name</Button>
          <Button variant="ghost" className="ml-auto text-danger" onClick={() => confirm("Delete this template? Existing projects keep their tasks.") && run(() => deleteTemplate(id))}><Trash2 size={14} /> Delete template</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <div className="grid min-w-[760px] grid-cols-[1fr_80px_80px_110px_minmax(140px,220px)_80px] gap-2 border-b border-border bg-background px-3 py-2 text-xs font-medium text-muted">
          <span>Task</span><span className="text-right" title="Days after the project starts">Due day</span><span className="text-right">Hours</span><span>Priority</span><span>SOP</span><span />
        </div>
        <div className="min-w-[760px]">
          {tasks.map((t, i) => (
            <div key={t.id}>
              <Row t={t} depth={0} resources={resources} first={i === 0} last={i === tasks.length - 1} preview={preview} />
              {t.subtasks.map((s, j) => <Row key={s.id} t={s} depth={1} resources={resources} first={j === 0} last={j === t.subtasks.length - 1} preview={preview} />)}
              <div className="border-b border-border py-1 pl-10"><button onClick={() => run(() => addTemplateTask(id, t.id))} className="inline-flex items-center gap-1 text-xs text-muted hover:text-brand"><Plus size={12} /> Add subtask</button></div>
            </div>
          ))}
          {!tasks.length && <p className="px-3 py-6 text-center text-sm text-muted">No tasks yet.</p>}
        </div>
      </div>
      <Button variant="secondary" onClick={() => run(() => addTemplateTask(id, null))}><Plus size={14} /> Add task</Button>
      <p className="text-xs text-muted">“Due day” is the number of days after the project start date. Changes apply to new projects; existing projects keep their tasks.</p>
    </div>
  );
}
