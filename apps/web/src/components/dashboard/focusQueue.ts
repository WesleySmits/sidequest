import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { partitionThreadList } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { Overview } from "./core/api";
import { pulseRanking } from "./core/pulse";
import type { DashboardSnapshot } from "./homeDashboard.logic";
import { dashboardThreadKey, needsDashboardDecision } from "./homeDashboardWorkspace.logic";
import { memberKey } from "./projectSnooze";

const actionReasons = new Set([
  "urgent-or-waiting-for-input",
  "waiting-for-answer",
  "blocked",
  "review-or-action",
]);

export type FocusQueue = ReturnType<typeof focusQueue>;
export function focusQueue(
  threads: readonly EnvironmentThreadShell[],
  delegatedUnderParent: ReadonlySet<string>,
  now: string,
  filter: string | null,
  snoozed: ReadonlyMap<string, number>,
  snapshot: DashboardSnapshot,
  overview: Overview | null,
  live: ReadonlySet<string>,
) {
  const partition = partitionThreadList({ threads, delegatedUnderParent, now });
  const open = [
    ...partition.pinnedThreads,
    ...partition.activeThreads,
    ...partition.workingThreads,
  ].filter(
    (t) =>
      (!filter || t.environmentId === filter) &&
      !snoozed.has(memberKey(t)) &&
      !effectiveSnoozed(t, { now }),
  );
  const ranked = overview
    ? pulseRanking(
        overview,
        open.filter((t) => live.has(t.environmentId)),
        filter,
      )
    : [];
  const priority = new Map(ranked.map((item) => [dashboardThreadKey(item.thread), item]));
  const attention = new Map(
    [...snapshot.unread, ...snapshot.decisions].map((item) => [
      dashboardThreadKey(item.thread),
      item,
    ]),
  );
  const running = new Set(snapshot.running.map((item) => dashboardThreadKey(item.thread)));
  const ordered = new Set([...ranked.map((item) => item.thread), ...open]);
  const rows = Array.from(ordered, (thread, rank) => {
    const key = dashboardThreadKey(thread);
    const item = attention.get(key);
    const pulse = priority.get(key);
    const decision =
      needsDashboardDecision(item) || thread.hasPendingApprovals || thread.hasPendingUserInput;
    const done =
      pulse?.code === "done-no-action" &&
      !decision &&
      !running.has(key) &&
      (!item || item.kind === "completed");
    const needs = decision || (!done && (!!item || (!!pulse && actionReasons.has(pulse.code))));
    return { key, rank, thread, item, pulse, needs, done, running: running.has(key) };
  });
  return {
    rows,
    needs: rows.filter((r) => r.needs),
    running: rows.filter((r) => r.running),
    done: rows.filter((r) => r.done),
    open: rows.filter((r) => !r.done && !r.needs && !r.running),
  };
}
