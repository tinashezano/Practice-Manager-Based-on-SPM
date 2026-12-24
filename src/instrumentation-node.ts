import { startWorker } from "@/lib/jobs";

if (process.env.WORKER_ENABLED !== "false") {
  startWorker(Number(process.env.WORKER_INTERVAL_MS ?? 10_000));
  // Make sure the daily housekeeping job is scheduled.
  import("@/lib/automations/handlers")
    .then((h) => h.scheduleNextDaily())
    // Fill any recurring projects missed while the app was down or asleep.
    .then(() => import("@/lib/projects"))
    .then((p) => p.catchUpRecurringProjects())
    // Monthly headings in the house style ("Monthly Bookkeeping Jan 27").
    .then(() => import("@/lib/month-headings"))
    .then((m) => m.applyMonthHeadings())
    .catch((err) => console.error("[jobs] couldn't schedule the daily job:", err));
}
