import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Link } from "@tanstack/react-router";
import { T, Var, useMessages } from "gt-react";
import {
  AlertCircleIcon,
  MessageCircleIcon,
  ClipboardCheckIcon,
  ArrowUpRightIcon,
  ActivityIcon,
  CheckCheckIcon,
} from "lucide-react";
import { useState } from "react";
import type { EnvironmentPresentation } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { useCore } from "./core/connection";
import { useCurrentSummary } from "./core/ThreadSummary";
import type { FocusQueue } from "./focusQueue";
import { type DashboardQuotaBurnGuidance, formatCompactDuration } from "./homeDashboard.logic";
import type { DashboardActions } from "./HomeDashboardInbox";
import { HomeDashboardSnooze } from "./HomeDashboardSnooze";
import { formatResetCountdown } from "./HomeDashboardBurnGuidance";
import { PrStatusChip, AttentionBadgeLabel } from "./HomeDashboardRows";

export interface FocusPanel {
  queue: FocusQueue;
  picked: string | null;
  pick: (key: string | null) => void;
  guidance: DashboardQuotaBurnGuidance;
}
type Entry = FocusQueue["rows"][number];
function Signal({ row }: { row: Entry }) {
  if (row.running) return <ActivityIcon className="size-4 text-success-foreground" />;
  if (row.done) return <CheckCheckIcon className="size-4 text-muted-foreground" />;
  if (row.pulse?.code === "blocked" || row.item?.kind === "failed")
    return <AlertCircleIcon className="size-4 text-destructive" />;
  if (row.pulse?.code === "review-or-action")
    return <ClipboardCheckIcon className="size-4 text-info-foreground" />;
  return <MessageCircleIcon className="size-4 text-warning-foreground" />;
}

export function Capacity({
  guidance,
  nowMs,
}: {
  guidance: DashboardQuotaBurnGuidance;
  nowMs: number;
}) {
  const m = useMessages();
  const quota = useCore().overview?.quota;
  const shared = quota?.accounts.filter((a) => a.shared).length;
  return (
    <section className="space-y-3 border-t border-border/60 pt-5">
      <h3 className="text-base font-semibold">
        <T>Capacity used</T>
      </h3>
      {guidance.items.map((item) => {
        const used = 100 - item.remainingPercent;
        const resetText = formatResetCountdown(item.nextResetAtMs, nowMs, m);
        return (
          <div
            key={item.id}
            className="grid grid-cols-[minmax(0,1fr)_minmax(60px,1fr)_auto] items-center gap-x-3 gap-y-1 text-xs tabular-nums"
          >
            <span className="wrap-anywhere">{item.title}</span>
            <div className="h-1.5 overflow-hidden rounded-sm bg-muted">
              <div
                className={
                  used >= 85
                    ? "h-full bg-destructive"
                    : used >= 65
                      ? "h-full bg-warning"
                      : "h-full bg-info"
                }
                style={{ width: `${used}%` }}
              />
            </div>
            <span>{used}%</span>
            <span className="col-span-3 text-muted-foreground">
              {item.windowLabel}
              {resetText ? (
                <>
                  {" "}
                  ·{" "}
                  <T>
                    Resets in <Var>{resetText}</Var>
                  </T>
                </>
              ) : null}
            </span>
          </div>
        );
      })}
      {!guidance.items.length ? (
        <p className="text-sm text-muted-foreground">
          <T>No current quota data for this selection.</T>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {shared ? (
          <span>
            <T>Shared accounts</T> · {shared}
          </span>
        ) : null}
        {quota?.sources?.some((s) => s.state !== "fresh" || s.coverage !== "complete") ? (
          <span className="text-warning-foreground">
            <T>Partial coverage</T>
          </span>
        ) : null}
      </div>
    </section>
  );
}

export function DashboardFocus({
  queue,
  pick,
  picked,
  guidance,
  projects,
  environments,
  actions,
  nowMs,
}: FocusPanel & {
  projects: ReadonlyMap<string, EnvironmentProject>;
  environments: readonly EnvironmentPresentation[];
  actions: DashboardActions;
  nowMs: number;
}) {
  const m = useMessages();
  const [expanded, expand] = useState(false);
  const groups = ["needs", "running", "open", "done"] as const;
  const [section, change] = useState<(typeof groups)[number] | null>(null);
  const chosen = queue.rows.find((row) => row.key === picked);
  const group =
    (section && chosen && queue[section].includes(chosen) ? section : undefined) ??
    groups.find((g) => chosen && queue[g].includes(chosen)) ??
    (section && queue[section].length ? section : groups.find((g) => queue[g].length)) ??
    "needs";
  const rows = queue[group];
  const selected = chosen ?? rows[0];
  const thread = selected?.thread;
  const card = useCurrentSummary(thread);
  const context = ({ thread: t }: Entry) =>
    [
      projects.get(`${t.environmentId}:${t.projectId}`)?.title,
      environments.find((e) => e.environmentId === t.environmentId)?.label,
    ]
      .filter(Boolean)
      .join("   ·   ");
  const labels = {
    needs: <T>Needs you</T>,
    running: <T>Running now</T>,
    open: <T>Open threads</T>,
    done: <T>Review to settle</T>,
  };
  const limit = expanded ? rows.length : Math.max(6, selected ? rows.indexOf(selected) + 1 : 0);
  return (
    <div className="@container">
      <div className="grid gap-5 @3xl:grid-cols-[38%_minmax(0,1fr)] @3xl:gap-7">
        <section className="min-w-0 @3xl:border-r @3xl:border-border/60 @3xl:pr-6">
          <div className="flex items-center justify-between py-3">
            <h2 className="font-semibold">
              {labels[group]} <span className="ml-1 text-muted-foreground">{rows.length}</span>
            </h2>
            {rows.some((r) => r.pulse) ? (
              <span className="text-xs text-info-foreground">
                <T>Pulse</T>
              </span>
            ) : null}
          </div>
          <div className="max-h-60 overflow-y-auto @3xl:max-h-[32rem]">
            {rows.slice(0, limit).map((row) => (
              <button
                type="button"
                key={row.key}
                aria-pressed={selected === row}
                onClick={() => pick(row.key)}
                className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-3 py-3.5 text-left hover:bg-accent aria-pressed:bg-info/15"
              >
                <Signal row={row} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{row.thread.title}</span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {context(row)}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatCompactDuration(row.thread.updatedAt, nowMs, m)}
                </span>
              </button>
            ))}
          </div>
          {rows.length > limit ? (
            <Button variant="ghost" size="sm" onClick={() => expand(true)}>
              <T>Show more</T> · {rows.length - limit}
            </Button>
          ) : null}
          {groups
            .filter((g) => g !== group)
            .map((g) => (
              <button
                type="button"
                key={g}
                disabled={!queue[g].length}
                className="flex w-full justify-between border-t border-border/60 py-3 text-sm font-medium hover:text-primary disabled:text-muted-foreground"
                onClick={() => {
                  pick(null);
                  change(g);
                  expand(false);
                }}
              >
                {labels[g]}
                <span>{queue[g].length}</span>
              </button>
            ))}
        </section>
        <div className="min-w-0 space-y-6 py-3">
          {thread && selected ? (
            <section className="space-y-5">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Signal row={selected} />
                {selected.item ? <AttentionBadgeLabel kind={selected.item.kind} /> : null}
                {context(selected)}
              </div>
              <h2 className="text-2xl font-semibold tracking-tight wrap-anywhere">
                {thread.title}
              </h2>
              {selected.item?.prSummary ? <PrStatusChip pr={selected.item.prSummary} /> : null}
              <div className="space-y-2 border-t border-border/60 pt-5 text-sm leading-6 wrap-anywhere">
                <h3 className="font-semibold">
                  <T>Progress</T>
                </h3>
                {card ? (
                  <>
                    <p>{card.currentState}</p>
                    {card.progressOrBlockers && card.progressOrBlockers !== card.currentState ? (
                      <p>{card.progressOrBlockers}</p>
                    ) : null}
                    {card.expectedAction ? (
                      <>
                        <h3 className="pt-3 font-semibold">
                          <T>Your action</T>
                        </h3>
                        <p>{card.expectedAction}</p>
                      </>
                    ) : null}
                  </>
                ) : (
                  <p className="text-muted-foreground">
                    <T>No current summary</T>
                  </p>
                )}
                {selected.pulse ? (
                  <p className="text-xs text-muted-foreground">
                    <T>Pulse</T> · {selected.pulse.reasonText}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  render={
                    <Link
                      to="/$environmentId/$threadId"
                      params={buildThreadRouteParams(
                        scopeThreadRef(thread.environmentId, thread.id),
                      )}
                    />
                  }
                >
                  <ArrowUpRightIcon />
                  <T>Open thread</T>
                </Button>
                <HomeDashboardSnooze
                  threads={[thread]}
                  onSnooze={actions.snooze}
                  disabled={!actions.canSnooze(thread)}
                />
                {selected.done ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!actions.canSettle(thread)}
                    onClick={() => void actions.settle([thread])}
                  >
                    <T>Settle</T>
                  </Button>
                ) : null}
              </div>
            </section>
          ) : (
            <p className="text-muted-foreground">
              <T>No open threads</T>
            </p>
          )}
          <Capacity guidance={guidance} nowMs={nowMs} />
        </div>
      </div>
    </div>
  );
}
