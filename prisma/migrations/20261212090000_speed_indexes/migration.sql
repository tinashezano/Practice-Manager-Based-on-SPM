-- Indexes only: speeds up the task list, review queue, overdue counts and the
-- recent emails list. No data is changed.
CREATE INDEX IF NOT EXISTS "Task_reviewerId_status_idx" ON "Task"("reviewerId", "status");
CREATE INDEX IF NOT EXISTS "Task_status_dueDate_idx" ON "Task"("status", "dueDate");
CREATE INDEX IF NOT EXISTS "Task_completedAt_idx" ON "Task"("completedAt");
CREATE INDEX IF NOT EXISTS "EmailMessage_createdAt_idx" ON "EmailMessage"("createdAt");
