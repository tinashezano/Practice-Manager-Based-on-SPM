// Runs on every deploy, before migrations (see package.json "start:railway"):
// takes a full backup so a bad change can always be undone. If the backup
// fails the deploy stops and the previous version keeps running.
import { PrismaClient } from "@prisma/client";
import { CREATE_BACKUP_TABLE, createBackup } from "../src/lib/backup";

const db = new PrismaClient();

async function main() {
  // A brand-new database has nothing to back up yet.
  const [{ exists }] = await db.$queryRawUnsafe<{ exists: boolean }[]>(`SELECT to_regclass('"Client"') IS NOT NULL AS exists`);
  if (!exists) return console.log("[backup] empty database, nothing to back up.");
  await db.$executeRawUnsafe(CREATE_BACKUP_TABLE);
  const b = await createBackup(db, "deploy");
  const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
  console.log(`[backup] saved ${total} records (${Math.round(b.sizeBytes / 1024)} KB) before migrating: clients ${b.counts.Client ?? 0}, projects ${b.counts.Project ?? 0}, tasks ${b.counts.Task ?? 0}.`);
}

main()
  .catch((err) => {
    console.error("[backup] FAILED, stopping the deploy so no data is put at risk:", err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
