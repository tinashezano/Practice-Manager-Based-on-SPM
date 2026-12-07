import { gzipSync } from "node:zlib";
import type { PrismaClient } from "@prisma/client";

/**
 * Backups: a gzipped JSON snapshot of every record, so nothing typed into the
 * app (clients, projects, tasks and subtasks with their dates, preparers and
 * reviewers, proposals, onboarding …) can be lost to a code change.
 * Taken before each deploy's migrations (prisma/backup.ts), every morning and
 * on demand from Settings → Backups. Uploaded file contents are left out
 * (they'd make every copy huge); the file records themselves are included.
 */

/** Tables never copied: the job queue (rebuilt automatically) and the backups themselves. */
const SKIP = new Set(["_prisma_migrations", "Job", "Backup"]);
/** Columns never copied. */
const SKIP_COLUMNS: Record<string, string[]> = { StoredFile: ["data"] };
const KEEP = 14;

export const CREATE_BACKUP_TABLE = `CREATE TABLE IF NOT EXISTS "Backup" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "counts" JSONB NOT NULL,
    "data" BYTEA NOT NULL,
    CONSTRAINT "Backup_pkey" PRIMARY KEY ("id")
)`;

/** Every record as { table: rows[] } (JSON-safe), with row counts. */
export async function snapshot(db: PrismaClient) {
  const tables = await db.$queryRawUnsafe<{ table_name: string }[]>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const { table_name: t } of tables) {
    if (SKIP.has(t)) continue;
    const skip = SKIP_COLUMNS[t] ?? [];
    const select = skip.length ? `to_jsonb(x) - ARRAY[${skip.map((c) => `'${c}'`).join(",")}]` : "to_jsonb(x)";
    const rows = await db.$queryRawUnsafe<{ r: unknown }[]>(`SELECT ${select} AS r FROM "${t.replace(/"/g, "")}" x`);
    data[t] = rows.map((row) => row.r);
    counts[t] = rows.length;
  }
  return { data, counts };
}

/** Takes a backup and keeps the latest 14. Returns its id and size. */
export async function createBackup(db: PrismaClient, reason: "deploy" | "daily" | "manual") {
  const { data, counts } = await snapshot(db);
  const body = gzipSync(JSON.stringify({ format: "outset-pm-backup", version: 1, createdAt: new Date().toISOString(), reason, counts, tables: data }));
  const backup = await db.backup.create({ data: { reason, sizeBytes: body.length, counts, data: body }, select: { id: true, sizeBytes: true } });
  const old = await db.backup.findMany({ orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
  if (old.length) await db.backup.deleteMany({ where: { id: { in: old.map((b) => b.id) } } });
  return { ...backup, counts };
}
