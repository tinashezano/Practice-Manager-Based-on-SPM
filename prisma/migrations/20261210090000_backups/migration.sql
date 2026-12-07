-- Backups of every record, taken before each deploy's migrations and daily.
-- IF NOT EXISTS: prisma/backup.ts creates the same table on the first deploy,
-- before this migration has run.
CREATE TABLE IF NOT EXISTS "Backup" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "counts" JSONB NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "Backup_pkey" PRIMARY KEY ("id")
);
