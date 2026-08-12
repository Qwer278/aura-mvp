/**
 * Aura — Ambient scheduler.
 *
 * Uses `node-cron` to run the proactive worker periodically, so Aura
 * "checks in" on stale users without anyone manually invoking it.
 *
 * Run:  npm run worker:scheduler
 *
 * In production you'd deploy this as a persistent worker (e.g. a separate
 * Node process, Vercel Cron, or a queue worker) rather than inside Next.
 */

import cron from "node-cron";
import { spawn } from "node:child_process";

const CRON_SCHEDULE = process.env.AURA_CRON_SCHEDULE ?? "*/15 * * * *"; // every 15 min
const NODE = process.execPath;

function runWorker() {
  console.log(`[scheduler] ${new Date().toISOString()} running proactive worker…`);
  const child = spawn(NODE, ["--import", "tsx", "scripts/proactive-worker.ts"], {
    stdio: "inherit",
  });
  child.on("exit", (code) => {
    console.log(`[scheduler] worker exited with code ${code}`);
  });
}

// Allow a single immediate run, then schedule.
runWorker();
cron.schedule(CRON_SCHEDULE, runWorker);
console.log(`[scheduler] Aura ambient worker scheduled: "${CRON_SCHEDULE}"`);

// Keep the process alive.
process.stdin.resume();
