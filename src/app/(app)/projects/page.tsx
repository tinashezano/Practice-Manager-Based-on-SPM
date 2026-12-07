import Link from "next/link";
import type { Prisma, ProjectStatus } from "@prisma/client";
import { Avatar } from "@/components/avatar";
import { Badge, Button, Card, PageHeader, inputBase } from "@/components/ui";
import { formatDate, parseISODate, toISODate, todayISO } from "@/lib/dates";
import { parseRule } from "@/lib/recurrence";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { requirePermission } from "@/lib/session";
import { DeleteButton } from "@/components/delete-button";
import { EditProjectButton } from "@/components/edit-project-button";
import { ListMore, pageLimit } from "@/components/list-more";
import { deleteProjectAction } from "../delete-actions";
import { PROJECT_STATUS_META } from "@/lib/task-meta";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; limit?: string }> }) {
  const user = await requirePermission("tasks.work");
  const canDelete = can(user.role, "tasks.manageAll");
  const canEdit = can(user.role, "clients.manage");
  const { status, q, limit: limitParam } = await searchParams;
  const limit = pageLimit(limitParam);
  const statusFilter = status && status in PROJECT_STATUS_META ? (status as ProjectStatus) : status === "all" ? undefined : "ACTIVE";
  const today = parseISODate(todayISO())!;

  const where: Prisma.ProjectWhereInput = {
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { client: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [projects, total, staff] = await Promise.all([
    db.project.findMany({
      where,
      include: { client: { select: { id: true, name: true, yearEndMonth: true } }, owner: { select: { id: true, name: true } } },
      orderBy: [{ client: { name: "asc" } }, { name: "asc" }],
      take: limit,
    }),
    db.project.count({ where }),
    canEdit ? db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  const ids = projects.map((p) => p.id);
  const [byStatus, overdue] = await Promise.all([
    db.task.groupBy({ by: ["projectId", "status"], where: { projectId: { in: ids }, parentId: null }, _count: true }),
    db.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, parentId: null, status: { not: "DONE" }, dueDate: { lt: today } }, _count: true }),
  ]);
  const overdueBy = new Map(overdue.map((r) => [r.projectId, r._count]));

  return (
    <>
      <PageHeader title="Projects" subtitle="Engagements across all clients. Create projects from a client's page." />
      <form className="mb-4 flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search project or client" className={`${inputBase} w-64 py-1.5`} aria-label="Search projects" />
        <select name="status" defaultValue={status ?? "ACTIVE"} className={`${inputBase} py-1.5`}>
          {Object.entries(PROJECT_STATUS_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
          <option value="all">All</option>
        </select>
        <Button variant="secondary">Filter</Button>
      </form>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-5 py-3 font-medium">Project</th>
              <th className="px-3 py-3 font-medium">Client</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="w-48 px-3 py-3 font-medium">Progress</th>
              <th className="px-3 py-3 font-medium">Overdue</th>
              <th className="px-3 py-3 font-medium">Due</th>
              <th className="px-3 py-3 font-medium">Owner</th>
              <th className="w-20 px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const rows = byStatus.filter((r) => r.projectId === p.id);
              const total = rows.reduce((n, r) => n + r._count, 0);
              const done = rows.filter((r) => r.status === "DONE").reduce((n, r) => n + r._count, 0);
              const pct = total ? Math.round((done / total) * 100) : 0;
              return (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-background">
                  <td className="px-5 py-3"><Link href={`/clients/${p.client.id}?project=${p.id}`} className="font-medium hover:text-brand">{p.name}</Link></td>
                  <td className="px-3 py-3"><Link href={`/clients/${p.client.id}`} className="text-muted hover:text-brand">{p.client.name}</Link></td>
                  <td className="px-3 py-3"><Badge tone={PROJECT_STATUS_META[p.status].tone}>{PROJECT_STATUS_META[p.status].label}</Badge></td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background"><div className="h-full bg-success" style={{ width: `${pct}%` }} /></div>
                      <span className="text-xs text-muted">{done}/{total}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3">{overdueBy.get(p.id) ? <span className="font-medium text-danger">{overdueBy.get(p.id)}</span> : <span className="text-muted">0</span>}</td>
                  <td className="px-3 py-3 text-muted">{p.dueDate ? formatDate(p.dueDate) : "—"}</td>
                  <td className="px-3 py-3"><Avatar user={p.owner} /></td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">
                    {canEdit && (
                      <EditProjectButton
                        staff={staff}
                        project={{
                          id: p.id,
                          name: p.name,
                          description: p.description,
                          ownerId: p.ownerId,
                          status: p.status,
                          startDate: toISODate(p.startDate ?? p.createdAt),
                          dueDate: p.dueDate ? toISODate(p.dueDate) : null,
                          repeat: parseRule(p.repeat),
                          namePattern: p.namePattern,
                          covers: p.covers,
                          nextRunDate: p.nextRunDate ? toISODate(p.nextRunDate) : null,
                          clientName: p.client.name,
                          yearEndMonth: p.client.yearEndMonth,
                        }}
                      />
                    )}
                    {canDelete && <DeleteButton variant="icon" label={`Delete project ${p.name}`} action={deleteProjectAction.bind(null, p.id)} confirm={`Delete the project "${p.name}" (${p.client.name}) and all its tasks? Time already logged is kept.`} />}
                  </td>
                </tr>
              );
            })}
            {projects.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-muted">No projects.</td></tr>}
          </tbody>
        </table>
      </Card>
      <ListMore shown={projects.length} total={total} limit={limit} path="/projects" params={{ status, q }} noun="projects" />
    </>
  );
}
