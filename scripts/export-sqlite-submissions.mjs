#!/usr/bin/env node

import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const databasePath = resolve(root, process.argv[2] ?? "backend/data/raveorb.db");
const database = new DatabaseSync(databasePath, { readOnly: true });
const rows = database.prepare("SELECT * FROM submissions ORDER BY created_at").all();
database.close();

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

const columns = [
  "id", "status", "created_at", "reviewed_at", "reject_reason", "event_status",
  "last_changed_at", "change_note", "submitter_email", "title", "date", "start_time",
  "end_time", "timezone", "venue_name", "address", "city", "region", "country_code",
  "latitude", "longitude", "artists", "style", "description", "ticket_url",
  "price_min", "price_max", "currency", "age_restriction",
];

process.stdout.write("-- Export generated from the local SQLite submissions database.\\nBEGIN;\\n");
for (const row of rows) {
  const values = columns.map((column) => {
    if (column === "artists") {
      return `${literal(row[column])}::jsonb`;
    }
    if (column === "created_at" || column === "reviewed_at" || column === "last_changed_at") {
      return row[column] === null ? "NULL" : `${literal(row[column])}::timestamptz`;
    }
    return literal(row[column]);
  });
  process.stdout.write(
    `INSERT INTO public.submissions (${columns.join(", ")}) VALUES (${values.join(", ")}) ` +
      "ON CONFLICT (id) DO NOTHING;\\n",
  );
}
process.stdout.write("COMMIT;\\n");
