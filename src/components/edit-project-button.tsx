"use client";

import type { ProjectStatus } from "@prisma/client";
import { Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { updateProject } from "@/app/(app)/clients/actions";
import { RepeatPicker } from "@/components/repeat-picker";
import { useAction } from "@/components/tasks/use-action";
import { Button, inputClass } from "@/components/ui";
import { VariableInput } from "@/components/variable-input";
import { formatDate, todayISO } from "@/lib/dates";
import { finalName, type Covers } from "@/lib/name-vars";
import type { RepeatRule } from "@/lib/recurrence";
import { PROJECT_STATUS_META } from "@/lib/task-meta";

export type EditableProject = {
  id: string;
  name: string;
  description: string | null;
  ownerId: string | null;
  status: ProjectStatus;
  startDate: string;
  dueDate: string | null;
  repeat: RepeatRule | null;
  namePattern: string | null;
  covers: Covers;
  nextRunDate: string | null;
  clientName: string;
  yearEndMonth: number | null;
};

/** Pencil button that opens a form to edit a project's details, owner and repeat schedule. */
export function EditProjectButton({ project, staff }: { project: EditableProject; staff: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        title="Edit project"
        aria-label={`Edit project ${project.name}`}
        className="rounded-md p-1.5 text-muted hover:bg-brand-soft hover:text-brand"
      >
        <Pencil size={14} />
      </button>
      {open && <EditProjectDialog project={project} staff={staff} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditProjectDialog({ project, staff, onClose }: { project: EditableProject; staff: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const { run, pending, toast } = useAction();
  const [v, setV] = useState({
    name: project.name,
    description: project.description ?? "",
    ownerId: project.ownerId ?? "",
    status: project.status,
    startDate: project.startDate,
    dueDate: project.dueDate ?? "",
    repeat: project.repeat,
    namePattern: project.namePattern ?? "",
    reassignTasks: true,
  });
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((s) => ({ ...s, [k]: value }));
  const ownerChanged = v.ownerId && v.ownerId !== (project.ownerId ?? "");
  const label = "block text-xs font-medium text-muted";

  const save = () =>
    run(
      () => updateProject({ projectId: project.id, ...v, description: v.description || null, ownerId: v.ownerId || null, dueDate: v.dueDate || null, namePattern: v.namePattern || null }),
      () => {
        onClose();
        router.refresh();
      },
    );

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-16" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {toast}
      <div role="dialog" aria-label="Edit project" className="w-full max-w-lg rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-base font-semibold">Edit project</h2>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-background" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="space-y-3 p-5">
          <label className={label}>
            Name
            <input value={v.name} onChange={(e) => set("name", e.target.value)} className={`${inputClass} mt-1`} aria-label="Project name" />
          </label>
          <label className={label}>
            Description
            <textarea value={v.description} onChange={(e) => set("description", e.target.value)} rows={2} className={`${inputClass} mt-1`} aria-label="Description" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              Owner
              <select value={v.ownerId} onChange={(e) => set("ownerId", e.target.value)} className={`${inputClass} mt-1`} aria-label="Owner">
                <option value="">No owner</option>
                {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
            <label className={label}>
              Status
              <select value={v.status} onChange={(e) => set("status", e.target.value as ProjectStatus)} className={`${inputClass} mt-1`} aria-label="Status">
                {Object.entries(PROJECT_STATUS_META).map(([s, m]) => <option key={s} value={s}>{m.label}</option>)}
              </select>
            </label>
            <label className={label}>
              Start
              <input type="date" value={v.startDate} onChange={(e) => e.target.value && set("startDate", e.target.value)} className={`${inputClass} mt-1`} aria-label="Start date" />
            </label>
            <label className={label}>
              Due
              <input type="date" value={v.dueDate} onChange={(e) => set("dueDate", e.target.value)} className={`${inputClass} mt-1`} aria-label="Due date" />
            </label>
          </div>
          {ownerChanged && (
            <label className="flex items-start gap-2 rounded-lg bg-background px-3 py-2 text-sm">
              <input type="checkbox" checked={v.reassignTasks} onChange={(e) => set("reassignTasks", e.target.checked)} className="mt-0.5" />
              <span>Also give the new owner this project&apos;s open tasks that the previous owner (or nobody) was assigned to</span>
            </label>
          )}
          <div className={label}>
            Repeats
            <RepeatPicker value={v.repeat} anchor={v.startDate} allowAfterDays={false} onChange={(r) => set("repeat", r)} className="mt-1" />
            {!v.repeat && project.repeat && <span className="mt-1 block font-normal text-warning">Saving stops the series: no further projects will be created.</span>}
            {v.repeat && project.nextRunDate && JSON.stringify(v.repeat) === JSON.stringify(project.repeat) && v.startDate === project.startDate && (
              <span className="mt-1 block font-normal">
                {project.nextRunDate <= todayISO()
                  ? `The next project (${formatDate(project.nextRunDate, { day: "numeric", month: "long", year: "numeric" })}) is overdue and will be created when you save.`
                  : `The next project starts ${formatDate(project.nextRunDate, { day: "numeric", month: "long", year: "numeric" })}.`}
              </span>
            )}
          </div>
          {v.repeat && (
            <div className={label}>
              Name for future projects
              <VariableInput
                defaultValue={v.namePattern}
                onCommit={(p) => set("namePattern", p)}
                allowEmpty
                preview={null}
                menuContext={{ date: project.nextRunDate ?? v.startDate, covers: project.covers, yearEndMonth: project.yearEndMonth, client: project.clientName }}
                placeholder={`${v.name} {{month_short}} {{year_short}}`}
                ariaLabel="Name for future projects"
                className="mt-1"
                inputClassName={inputClass}
              />
              {v.namePattern && (
                <span className="mt-1 block font-normal">
                  e.g. <strong className="text-foreground">{finalName(v.namePattern, { date: project.nextRunDate ?? v.startDate, covers: project.covers, yearEndMonth: project.yearEndMonth, client: project.clientName }, v.repeat)}</strong>
                </span>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save project"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
