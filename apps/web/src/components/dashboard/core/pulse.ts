import type { Overview } from "./api";

export function pulseRanking<T extends { environmentId: string; id: string }>(
  overview: Overview,
  visible: readonly T[],
  filter: string | null,
) {
  const live = new Set(
    overview.sources
      .filter((s) => s.state === "online" && s.coverage === "complete" && s.lastReadAt !== null)
      .map((s) => s.environmentId),
  );
  const threads = new Map(visible.map((t) => [JSON.stringify([t.environmentId, t.id]), t]));
  const ranked: { thread: T; reasonText: string; code: string }[] = [];
  for (const item of overview.priorities) {
    const { environmentId, threadId } = item.thread;
    if ((filter !== null && filter !== environmentId) || !live.has(environmentId)) continue;
    const thread = threads.get(JSON.stringify([environmentId, threadId]));
    if (thread) ranked.push({ thread, reasonText: item.reason.summary, code: item.reason.code });
  }
  return ranked;
}

export function pulseChoice<T extends { environmentId: string; id: string }>(
  overview: Overview,
  visible: readonly T[],
  filter: string | null,
) {
  const first = pulseRanking(overview, visible, filter).find(
    (item) => item.code !== "done-no-action",
  );
  return first && { thread: first.thread, reasonText: first.reasonText };
}
