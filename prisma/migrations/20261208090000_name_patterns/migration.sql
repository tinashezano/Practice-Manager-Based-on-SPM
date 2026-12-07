-- Dynamic names ({{month_name}}, {{year}}, {{fy}} …) for tasks, job templates and projects.

CREATE TYPE "Covers" AS ENUM ('CURRENT', 'PREV_MONTH', 'PREV_QUARTER', 'PREV_YEAR');

ALTER TABLE "Client" ADD COLUMN "yearEndMonth" INTEGER;

ALTER TABLE "Task" ADD COLUMN "titlePattern" TEXT,
ADD COLUMN "covers" "Covers" NOT NULL DEFAULT 'CURRENT',
ADD COLUMN "templateTaskId" TEXT;

ALTER TABLE "Task" ADD CONSTRAINT "Task_templateTaskId_fkey" FOREIGN KEY ("templateTaskId") REFERENCES "TemplateTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProjectTemplate" ADD COLUMN "namePattern" TEXT,
ADD COLUMN "covers" "Covers" NOT NULL DEFAULT 'CURRENT';

-- Recurring projects keep the names they had: "Series – June 2026" / "Series – 2026" / "Series – 7 Jun 2026".
ALTER TABLE "Project" ADD COLUMN "namePattern" TEXT,
ADD COLUMN "covers" "Covers" NOT NULL DEFAULT 'CURRENT';

UPDATE "Project" SET "namePattern" = "seriesName" || ' – ' || CASE "repeat"->>'freq'
  WHEN 'monthly' THEN '{{month_name}} {{year}}'
  WHEN 'yearly' THEN '{{year}}'
  ELSE '{{date_formatted:D MMM YYYY}}'
END
WHERE "seriesName" IS NOT NULL AND "repeat" IS NOT NULL;

ALTER TABLE "Project" DROP COLUMN "seriesName";
