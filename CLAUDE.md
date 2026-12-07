# Outset PM — rules for code changes

## Never lose data the firm has entered

Clients, projects, tasks and subtasks (titles, start/due dates, assignee =
preparer, reviewer), deals, proposals, onboarding, SOPs, time entries and
settings are live business records in the production Postgres database.

- Deploys must never wipe or overwrite them. `prisma/seed.ts` only creates
  what is missing; keep it that way (no deletes, no overwriting user-edited rows).
- Migrations: add, don't remove. To rename or restructure, add the new column,
  copy the data across in the same migration (`UPDATE ... SET new = old`),
  and only then drop the old one, with a `-- data-safe: <how>` line.
  `prisma/check-migrations.ts` refuses data-deleting migrations without it, on
  every deploy and in `npm test`. Never edit an already-applied migration.
- Never use `prisma migrate reset`, `prisma db push --accept-data-loss` or
  `--force-reset` against production.
- Every deploy runs `prisma/backup.ts` before migrating (a failed backup stops
  the deploy); the daily job and Settings → Backups take more. Keep those working.
- Forms: don't change field `name`s or server-action input shapes in ways that
  silently drop values the user typed; editing one field must never clear others.

## Workflow

- Develop on the session branch; `npm run typecheck`, `npm run lint`, `npm test`.
- Migrations are written by hand (see existing ones) and checked with
  `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <shadow>`.
