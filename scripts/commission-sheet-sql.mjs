// Turns the hand-calculated commission test sheet (src/lib/commission-test-sheet.json)
// into database tests, so the database and the app are both checked against the same
// pencil-and-paper numbers.
//
// Run after changing the sheet:  node scripts/commission-sheet-sql.mjs
// A unit test fails if the generated block in the database test file is out of date.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

export const BEGIN = "-- BEGIN GENERATED SHEET (do not edit by hand; run: node scripts/commission-sheet-sql.mjs)";
export const END = "-- END GENERATED SHEET";

export function sheetSql(sheet) {
  const tests = sheet.cases.map((c) => {
    const e = c.expected;
    const title = `test sheet: ${c.title}`.replace(/'/g, "''");
    return [
      "select results_eq(",
      `  $$ select * from public.calculate_commission(${c.dealCents}, ${c.rateBps}, ${c.agentShareBps}, ${c.vatRateBps}, '${c.vatMode}') $$,`,
      `  $$ values (${e.commissionCents}::bigint, ${e.vatCents}::bigint, ${e.totalCents}::bigint, ${e.agentCents}::bigint, ${e.agencyCents}::bigint) $$,`,
      `  '${title}'`,
      ");",
    ].join("\n");
  });
  return [BEGIN, ...tests, END].join("\n");
}

/** Replace the generated block inside a test file's text. */
export function withSheetBlock(fileText, sheet) {
  const start = fileText.indexOf(BEGIN);
  const end = fileText.indexOf(END);
  if (start === -1 || end === -1) throw new Error("Generated block markers not found");
  return fileText.slice(0, start) + sheetSql(sheet) + fileText.slice(end + END.length);
}

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sheet = JSON.parse(readFileSync(join(root, "src/lib/commission-test-sheet.json"), "utf8"));
  const target = join(root, "supabase/tests/database/04_commissions.test.sql");
  const text = readFileSync(target, "utf8");
  writeFileSync(target, withSheetBlock(text, sheet), "utf8");
  console.log(`Updated ${sheet.cases.length} test sheet cases in 04_commissions.test.sql`);
}
