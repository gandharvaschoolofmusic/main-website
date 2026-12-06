/** Retry transient attendance failures while the main classroom connection is active. */
export function reportLessonJoin(lessonId: string, signal: AbortSignal): Promise<void> {
  return reportLessonPresence(lessonId, "join", signal);
}

export async function reportLessonPresence(lessonId: string, event: "join" | "leave", signal: AbortSignal): Promise<void> {
  let attempt = 0;
  while (!signal.aborted) {
    try {
      const response = await fetch(`/api/lessons/${encodeURIComponent(lessonId)}/${event}`, {
        method: "POST", keepalive: event === "leave",
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (response.ok || [401, 403, 404, 409].includes(response.status)) return;
    } catch {
      if (signal.aborted) return;
    }
    // Leave retries are bounded because the classroom has already closed.
    if (event === "leave" && ++attempt >= 3) return;
    if (event === "join") attempt++;
    await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timer); signal.removeEventListener("abort", finish); resolve(); };
      const timer = setTimeout(finish, Math.min(1000 * 2 ** Math.min(attempt - 1, 5), 30000));
      signal.addEventListener("abort", finish, { once: true });
      if (signal.aborted) finish();
    });
  }
}
