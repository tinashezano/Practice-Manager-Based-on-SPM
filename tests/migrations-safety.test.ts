import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkMigrations } from "../prisma/check-migrations";

describe("migration safety", () => {
  it("the repository's migrations don't delete data", () => {
    expect(checkMigrations(join(__dirname, "../prisma/migrations"))).toEqual([]);
  });

  it("flags new data-deleting migrations unless they explain how data is kept", () => {
    const dir = mkdtempSync(join(tmpdir(), "mig-"));
    const add = (name: string, sql: string) => { mkdirSync(join(dir, name)); writeFileSync(join(dir, name, "migration.sql"), sql); };
    add("20200101000000_old", `ALTER TABLE "Task" DROP COLUMN "x";`);
    add("20270101000000_drop", `ALTER TABLE "Task" DROP COLUMN "reviewerId";`);
    add("20270102000000_type", `ALTER TABLE "Task" ALTER COLUMN "dueDate" SET DATA TYPE TEXT;`);
    add("20270103000000_ok", `-- data-safe: copied into "Task"."checkerId" above\nUPDATE "Task" SET "checkerId" = "reviewerId";\nALTER TABLE "Task" DROP COLUMN "reviewerId";`);
    add("20270104000000_add", `ALTER TABLE "Task" ADD COLUMN "notes" TEXT; -- DROP COLUMN in a comment is fine`);
    expect(checkMigrations(dir)).toEqual(["20270101000000_drop drops a column", "20270102000000_type changes a column's type"]);
  });
});
