-- Custom repeat rules for tasks, job templates and projects.

-- Tasks: convert the old fixed choices into rules, anchored on the due date.
ALTER TABLE "Task" ADD COLUMN "repeat" JSONB,
ADD COLUMN "repeatCount" INTEGER NOT NULL DEFAULT 1;

UPDATE "Task" SET "repeat" = CASE "recurrence"
  WHEN 'WEEKLY' THEN jsonb_build_object('freq', 'weekly', 'interval', 1,
    'weekdays', jsonb_build_array(extract(isodow from coalesce("dueDate", "startDate", current_date))::int),
    'ends', jsonb_build_object('type', 'never'))
  WHEN 'MONTHLY' THEN jsonb_build_object('freq', 'monthly', 'interval', 1,
    'monthDay', jsonb_build_object('type', 'day', 'day', extract(day from coalesce("dueDate", "startDate", current_date))::int),
    'ends', jsonb_build_object('type', 'never'))
  WHEN 'BIMONTHLY' THEN jsonb_build_object('freq', 'monthly', 'interval', 2,
    'monthDay', jsonb_build_object('type', 'day', 'day', extract(day from coalesce("dueDate", "startDate", current_date))::int),
    'ends', jsonb_build_object('type', 'never'))
  WHEN 'QUARTERLY' THEN jsonb_build_object('freq', 'monthly', 'interval', 3,
    'monthDay', jsonb_build_object('type', 'day', 'day', extract(day from coalesce("dueDate", "startDate", current_date))::int),
    'ends', jsonb_build_object('type', 'never'))
  WHEN 'ANNUALLY' THEN jsonb_build_object('freq', 'yearly', 'interval', 1,
    'month', extract(month from coalesce("dueDate", "startDate", current_date))::int,
    'monthDay', jsonb_build_object('type', 'day', 'day', extract(day from coalesce("dueDate", "startDate", current_date))::int),
    'ends', jsonb_build_object('type', 'never'))
END
WHERE "recurrence" <> 'NONE';

ALTER TABLE "Task" DROP COLUMN "recurrence";
DROP TYPE "Recurrence";

-- Job templates and recurring projects.
ALTER TABLE "ProjectTemplate" ADD COLUMN "repeat" JSONB;

ALTER TABLE "Project" ADD COLUMN "repeat" JSONB,
ADD COLUMN "repeatCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "seriesName" TEXT,
ADD COLUMN "nextRunDate" DATE;

CREATE INDEX "Project_nextRunDate_idx" ON "Project"("nextRunDate");
