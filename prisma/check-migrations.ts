// Runs on every deploy and in the tests: refuses any new migration that could
// delete data (dropping a table or column, emptying a table, changing a
// column's type) unless it says how the data is kept, with a line
//   -- data-safe: <how the data is copied or why nothing is lost>
// Migrations up to the cutoff were reviewed when this check was added.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const CUTOFF = "20261210090000";
const RISKY: [RegExp, string][] = [
  [/\bDROP\s+TABLE\b/i, "drops a table"],
  [/\bDROP\s+COLUMN\b/i, "drops a column"],
  [/\bTRUNCATE\b/i, "empties a table"],
  [/\bDELETE\s+FROM\b/i, "deletes rows"],
  [/\bALTER\s+COLUMN\s+"?\w+"?\s+(SET\s+DATA\s+)?TYPE\b/i, "changes a column's type"],
  [/\bDROP\s+TYPE\b/i, "drops an enum"],
];

export function checkMigrations(dir = join(__dirname, "migrations")) {
  const problems: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (name <= CUTOFF || !/^\d{14}_/.test(name)) continue;
    let sql: string;
    try { sql = readFileSync(join(dir, name, "migration.sql"), "utf8"); } catch { continue; }
    if (/^--\s*data-safe:\s*\S/im.test(sql)) continue;
    const code = sql.replace(/--.*$/gm, "");
    for (const [re, what] of RISKY) if (re.test(code)) problems.push(`${name} ${what}`);
  }
  return problems;
}

if (require.main === module) {
  const problems = checkMigrations();
  if (problems.length) {
    console.error(`[migrations] Refusing to deploy: these could delete data you've entered:\n  ${problems.join("\n  ")}\nCopy the data first and add a "-- data-safe:" line explaining how, or change the migration.`);
    process.exit(1);
  }
  console.log("[migrations] no data-deleting changes.");
}
