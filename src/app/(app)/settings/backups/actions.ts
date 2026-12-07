"use server";

import { revalidatePath } from "next/cache";
import { createBackup } from "@/lib/backup";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/session";

export async function backUpNow() {
  await requirePermission("settings.manage");
  await createBackup(db, "manual");
  revalidatePath("/settings/backups");
}
