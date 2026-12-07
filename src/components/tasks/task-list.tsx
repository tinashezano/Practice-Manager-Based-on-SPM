"use client";

import clsx from "clsx";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, FolderKanban, Repeat } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteTask, updateTask } from "@/app/(app)/tasks/actions";
import { DeleteButton } from "@/components/delete-button";
import { Avatar } from "@/components/avatar";
import { formatMinutes } from "@/lib/time-format";
import { describeRule, parseRule } from "@/lib/recurrence";
import type { TaskRow } from "@/lib/task-queries";
import { taskHome } from "@/lib/task-meta";
import { Badge } from "@/components/ui";
import { CommentCount, DueDate, PriorityBadge, StatusBadge, SubtaskProgress } from "./task-bits";
import { QuickAdd } from "./quick-add";
import { useAction } from "./use-action";
import { useParamLink } from "./use-task-link";

type Group = { key: string; clientId: string | null; dealId: string | null; name: string; href: string; isLead: boolean; projects: { id: string | null; name: string; tasks: TaskRow[] }[] };

function groupTasks(tasks: TaskRow[]): Group[] {
  const clients = new Map<string, Group>();
  for (const t of tasks) {
    const home = taskHome(t);
    let g = clients.get(home.key);
    if (!g) {
      g = { key: home.key, clientId: t.clientId, dealId: t.dealId, name: home.name, href: home.href, isLead: home.isLead, projects: [] };
      clients.set(home.key, g);
    }
    const pid = t.project?.id ?? null;
    let p = g.projects.find((x) => x.id === pid);
    if (!p) {
      p = { id: pid, name: t.project?.name ?? "General", tasks: [] };
      g.projects.push(p);
    }
    p.tasks.push(t);
  }
  for (const g of clients.values()) g.projects.sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : a.name.localeCompare(b.name)));
  return [...clients.values()];
}

function Check({ done, onToggle, disabled }: { done: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onToggle}
      disabled={disabled}
      aria-label={done ? "Mark as not done" : "Mark as done"}
      className={clsx(
        "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
        done ? "border-success bg-success text-white" : "border-slate-300 hover:border-success",
      )}
    >
      {done && <svg viewBox="0 0 12 12" className="h-2.5 w-2.5"><path d="M2.5 6.5l2.2 2L9.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>}
    </button>
  );
}

function Row({ task, depth, expanded, onExpand }: { task: TaskRow | TaskRow["subtasks"][number]; depth: number; expanded?: boolean; onExpand?: () => void }) {
  const { hrefWith, go, params } = useParamLink();
  const { run, pending, toast } = useAction();
  const done = task.status === "DONE";
  const selected = params.get("task") === task.id;
  const subtasks = "subtasks" in task ? task.subtasks : [];
  const comments = "_count" in task ? task._count.comments : 0;

  return (
    <div
      // The whole row opens the task; its own buttons and links keep working.
      onClick={(e) => !(e.target as HTMLElement).closest("button, a, input, select, textarea, label, [role=dialog]") && go({ task: task.id })}
      className={clsx(
        "group grid cursor-pointer grid-cols-[1fr_auto_auto] items-center gap-3 border-b border-border px-3 py-2 last:border-0 sm:grid-cols-[1fr_130px_90px_64px_100px_32px_28px]",
        selected ? "bg-brand-soft" : "hover:bg-background",
      )}
    >
      {toast}
      <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 24 }}>
        {onExpand && subtasks.length > 0 ? (
          <button onClick={onExpand} className="text-muted hover:text-foreground" aria-label="Toggle subtasks">
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="w-3.5" />
        )}
        <Check done={done} disabled={pending} onToggle={() => run(() => updateTask(task.id, { status: done ? "TODO" : "DONE" }))} />
        <Link href={hrefWith({ task: task.id })} scroll={false} className={clsx("truncate text-sm hover:text-brand", done && "text-muted line-through")}>
          {task.title}
        </Link>
        {!!task.repeat && <span title={describeRule(parseRule(task.repeat))} className="shrink-0 text-muted"><Repeat size={12} aria-label="Repeats" /></span>}
        <SubtaskProgress subtasks={subtasks} />
        <CommentCount count={comments} />
        <PriorityBadge priority={task.priority} />
      </div>
      <div className="hidden sm:block"><StatusBadge status={task.status} /></div>
      <div className="hidden sm:block"><DueDate date={task.dueDate} done={done} /></div>
      <div className="hidden text-xs tabular-nums text-muted sm:block" title="Estimate">{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : ""}</div>
      <div className="hidden truncate text-xs text-muted sm:block">{task.assignee?.name.split(" ")[0] ?? "Unassigned"}</div>
      <Avatar user={task.assignee} />
      <span className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
        <DeleteButton
          variant="icon"
          label={`Delete ${task.title}`}
          action={() => deleteTask(task.id)}
          confirm={subtasks.length ? `Delete "${task.title}" and its ${subtasks.length} subtask${subtasks.length === 1 ? "" : "s"}?` : `Delete "${task.title}"?`}
        />
      </span>
    </div>
  );
}

function TaskWithSubtasks({ task }: { task: TaskRow }) {
  const [expanded, setExpanded] = useState(task.subtasks.some((s) => s.status !== "DONE"));
  return (
    <>
      <Row task={task} depth={0} expanded={expanded} onExpand={() => setExpanded((e) => !e)} />
      {expanded && (
        <>
          {task.subtasks.map((s) => <Row key={s.id} task={s} depth={1} />)}
          <div className="border-b border-border px-3"><QuickAdd parentId={task.id} label="Add subtask" indent={70} /></div>
        </>
      )}
    </>
  );
}

const STORAGE_KEY = "outset:tasks-collapsed";

/** Collapsed clients and projects, remembered in this browser. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setCollapsed(JSON.parse(saved));
    } catch {}
  }, []);
  const update = (next: Record<string, boolean>) => {
    setCollapsed(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };
  return [collapsed, update] as const;
}

export function TaskList({ tasks, showClients = true, emptyText = "No tasks match these filters." }: { tasks: TaskRow[]; showClients?: boolean; emptyText?: string }) {
  const [collapsed, setCollapsed] = useCollapsed();
  const groups = groupTasks(tasks);

  if (!groups.length) return <div className="rounded-xl border border-dashed border-border bg-surface py-14 text-center text-sm text-muted">{emptyText}</div>;

  const projectKey = (g: Group, p: Group["projects"][number]) => `${g.key}:${p.id ?? "none"}`;
  const allKeys = groups.flatMap((g) => [...(showClients ? [g.key] : []), ...g.projects.map((p) => projectKey(g, p))]);
  const anyOpen = allKeys.some((k) => !collapsed[k]);
  const toggle = (key: string) => setCollapsed({ ...collapsed, [key]: !collapsed[key] });

  return (
    <div className="space-y-4">
      <div className="-mb-2 flex justify-end">
        <button
          onClick={() => setCollapsed(anyOpen ? Object.fromEntries(allKeys.map((k) => [k, true])) : {})}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-foreground"
        >
          {anyOpen ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />} {anyOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>
      {groups.map((g) => {
        const open = g.projects.reduce((n, p) => n + p.tasks.filter((t) => t.status !== "DONE").length, 0);
        return (
          <section key={g.key} className="overflow-hidden rounded-xl border border-border bg-surface">
            {showClients && (
              <button
                onClick={() => toggle(g.key)}
                aria-expanded={!collapsed[g.key]}
                className="flex w-full items-center gap-2 border-b border-border bg-background/60 px-3 py-2.5 text-left"
              >
                {collapsed[g.key] ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                {g.isLead && <Badge tone="warning">Lead</Badge>}
                <Link href={g.href} onClick={(e) => e.stopPropagation()} className="text-sm font-semibold hover:text-brand">
                  {g.name}
                </Link>
                <span className="text-xs text-muted">{open} open</span>
              </button>
            )}
            {!collapsed[g.key] &&
              g.projects.map((p) => {
                const key = projectKey(g, p);
                const shut = !!collapsed[key];
                const openHere = p.tasks.filter((t) => t.status !== "DONE").length;
                // Hours still to do: open tasks and their open subtasks.
                const left = p.tasks.reduce((n, t) => n + (t.status !== "DONE" ? (t.estimateMinutes ?? 0) + t.subtasks.reduce((k, s) => k + (s.status !== "DONE" ? (s.estimateMinutes ?? 0) : 0), 0) : 0), 0);
                return (
                  <div key={p.id ?? "none"}>
                    <button
                      onClick={() => toggle(key)}
                      aria-expanded={!shut}
                      className="flex w-full items-center gap-2 border-b border-border px-3 py-1.5 text-left text-xs font-medium text-muted hover:bg-background"
                    >
                      {shut ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      <FolderKanban size={13} /> <span className="text-foreground/80">{p.name}</span>
                      <span className="font-normal">{openHere} open{openHere !== p.tasks.length && ` of ${p.tasks.length}`}{left > 0 && ` · ${formatMinutes(left)} to do`}</span>
                    </button>
                    {!shut && (
                      <>
                        {p.tasks.map((t) => <TaskWithSubtasks key={t.id} task={t} />)}
                        <div className="border-b border-border px-3 last:border-0"><QuickAdd clientId={g.clientId ?? undefined} dealId={g.dealId ?? undefined} projectId={p.id} indent={22} /></div>
                      </>
                    )}
                  </div>
                );
              })}
          </section>
        );
      })}
    </div>
  );
}
