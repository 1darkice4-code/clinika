/**
 * Next.js вызывает при старте сервера. Планировщик фоновых задач работает только в
 * production-сервере (не при сборке и не в dev). Отключить: SCHEDULER_DISABLED=true.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.SCHEDULER_DISABLED === "true") return;
  const { startScheduler } = await import("./domain/scheduler/scheduler");
  startScheduler();
}
