import { runBotMessageJobs } from "@/domain/messenger/bot-messages";
import { runOwnerReports } from "@/domain/reports/owner-report";
import { log } from "@/lib/logger";

/**
 * Фоновые задачи внутри приложения: раз в 5 минут. Каждая задача сама проверяет, пора ли
 * работать (время клиники, переключатели в «Настройках»), и не отправляет повторно
 * (уникальные ключи в журнале). Отдельного cron на сервере не нужно.
 */
const INTERVAL_MS = 5 * 60_000;
const FIRST_RUN_DELAY_MS = 60_000;

type SchedulerState = { started: boolean; running: boolean };
const globalState = globalThis as typeof globalThis & { __clinikaScheduler?: SchedulerState };
const state: SchedulerState = (globalState.__clinikaScheduler ??= {
  started: false,
  running: false
});

export async function runScheduledJobs(now: Date = new Date()) {
  // Задачи независимы: сбой одной не должен останавливать другую.
  const [botMessages, ownerReports] = await Promise.allSettled([
    runBotMessageJobs(now),
    runOwnerReports(now)
  ]);
  for (const result of [botMessages, ownerReports]) {
    if (result.status === "rejected") {
      log("error", "Scheduled job failed", {
        error: result.reason instanceof Error ? result.reason.message : String(result.reason)
      });
    }
  }
  return { botMessages, ownerReports };
}

async function tick() {
  if (state.running) return;
  state.running = true;
  try {
    await runScheduledJobs();
  } catch (error) {
    log("error", "Scheduled jobs failed", {
      error: error instanceof Error ? error.message : error
    });
  } finally {
    state.running = false;
  }
}

export function startScheduler() {
  if (state.started) return;
  state.started = true;
  setTimeout(() => void tick(), FIRST_RUN_DELAY_MS).unref();
  setInterval(() => void tick(), INTERVAL_MS).unref();
  log("info", "Scheduler started", { intervalMinutes: INTERVAL_MS / 60_000 });
}
