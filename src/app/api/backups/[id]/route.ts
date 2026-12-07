import { auth } from "@/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";

/** Downloads a backup (gzipped JSON). Directors only. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !can(session.user.role, "settings.manage")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const backup = await db.backup.findUnique({ where: { id } });
  if (!backup) return new Response("Not found", { status: 404 });
  const stamp = backup.createdAt.toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new Response(new Uint8Array(backup.data), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="outset-pm-backup-${stamp}.json.gz"`,
      "Cache-Control": "private, no-store",
    },
  });
}
