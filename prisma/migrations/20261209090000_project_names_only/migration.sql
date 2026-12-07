-- Dynamic names apply to project names only; task titles are plain text again
-- (titles already filled in are kept as they are).
ALTER TABLE "Task" DROP CONSTRAINT "Task_templateTaskId_fkey";
ALTER TABLE "Task" DROP COLUMN "titlePattern",
DROP COLUMN "covers",
DROP COLUMN "templateTaskId";
