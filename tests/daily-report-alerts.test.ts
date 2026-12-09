import "./setup.ts";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { beijingAt } from "@aihot/contracts/time";
import { closeDb, sql } from "@aihot/backend/db";
import { getBoss, stopBoss } from "@aihot/backend/jobs/queue";
import { checkAlerts, collectFindings } from "@aihot/backend/operations/alerts";

const at = (date: string, time = "10:00") => beijingAt(date, time).getTime();
const key = (date: string) => `report.daily:${date}`;
const daily = (keys: string[]) => keys.filter(k => k.startsWith("report.daily"));
async function report(date: string) {
  await sql`INSERT INTO reports(kind,key,window_start,window_end,content,generated_at) VALUES('daily',${date},${new Date(at(date))},${new Date(at(date))},'{}',${new Date(at(date))})`;
}
before(async () => { await getBoss(); });
beforeEach(async () => {
  Object.assign(process.env, { COLLECT_ENABLED: "true", MODEL_CALLS_ENABLED: "true", FEISHU_INTERNAL_ENABLED: "false" });
  await sql`DELETE FROM reports`;
  await sql`DELETE FROM job_runs WHERE job='reports.compose'`;
  await sql`DELETE FROM settings WHERE key IN ('alerts.state','heartbeat.worker')`;
});
after(async () => { await stopBoss(); await closeDb(); });

test("missing daily editions and earlier reminders stay silent across nights", async () => {
  await report("2026-10-01");
  await sql`INSERT INTO job_runs(job,started_at,status) VALUES('reports.compose',${new Date(at("2026-10-02"))},'failed')`;
  const oldKeys = ["report.daily", key("2026-10-02"), key("2026-10-06")];
  const reminders = Object.fromEntries(oldKeys.map(k => [k, {
    title: "日报还没生成", since: new Date(at("2026-10-02")).toISOString(), sentAt: new Date(at("2026-10-02")).toISOString(),
  }]));
  await sql`INSERT INTO settings(key,value) VALUES('alerts.state',${sql.json(reminders)})`;

  for (const date of ["2026-10-07", "2026-10-08", "2026-10-15"]) {
    assert.deepEqual(daily((await collectFindings(at(date))).map(f => f.key)), []);
    const result = await checkAlerts(at(date));
    assert.deepEqual(daily(result.sent), [], "no missing, recovery or expiry notification");
    assert.deepEqual(daily(result.open), []);
    const [saved] = await sql`SELECT value FROM settings WHERE key='alerts.state'`;
    assert.deepEqual(daily(Object.keys(saved!.value)), [], "earlier reminders are retired");
  }
});
