import { DashboardProjects } from "./DashboardProjects";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { render } from "../../../test/render";
import { makeThreadFixture } from "../../test-fixtures";
import { DashboardFocus } from "./DashboardFocus";
import { focusQueue } from "./focusQueue";
import type { Overview } from "./core/api";
import { memberKey } from "./projectSnooze";

const now = "2026-01-01T01:00:00.000Z";
const first = makeThreadFixture({ title: "Review changes", hasPendingApprovals: true });
const second = makeThreadFixture({
  title: "Completed checks",
  environmentId: EnvironmentId.make("remote"),
});
const threads = [first, second];
const overview: Overview = {
  revision: 1,
  generatedAt: now,
  quota: { accounts: [] },
  sources: threads.map(({ environmentId }) => ({
    environmentId,
    state: "online",
    coverage: "complete",
    lastReadAt: now,
  })),
  priorities: threads.map(({ environmentId, id }, index) => ({
    rank: index + 1,
    thread: { environmentId, threadId: id },
    reason: { code: "done-no-action", summary: "Checks passed" },
  })),
};
function queue(data: Overview | null, snoozed = new Map<string, number>()) {
  return focusQueue(
    threads,
    new Set(),
    now,
    null,
    snoozed,
    { decisions: [], unread: [], running: [], staleRunning: [] },
    data,
    new Set(threads.map((t) => t.environmentId)),
  );
}
it("keeps local requests when Core is offline and excludes snoozed projects by machine", () => {
  expect(queue(null).needs.map((r) => r.thread)).toEqual([first]);
  const focused = queue({
    ...overview,
    priorities: overview.priorities.map((p) => ({
      ...p,
      reason: { ...p.reason, code: "focus-open" },
    })),
  });
  expect(focused.open.map((r) => r.thread)).toEqual([second]);
  expect(queue(null).done).toHaveLength(0);
  expect(
    queue(overview, new Map([[memberKey(first), Date.parse(now) + 60000]])).rows.map(
      (r) => r.thread,
    ),
  ).toEqual([second]);
});
it("separates identical thread IDs and requires an explicit settlement after review", async () => {
  const settle = vi.fn(async () => {});
  await using screen = await render(
    <DashboardFocus
      queue={queue(overview)}
      picked={null}
      pick={vi.fn()}
      guidance={{ items: [], topPick: null }}
      projects={new Map()}
      environments={[]}
      nowMs={Date.parse(now)}
      actions={{
        canSettle: () => true,
        canSnooze: () => true,
        canTriage: () => true,
        settle,
        snooze: vi.fn(),
        wake: vi.fn(),
        keepOpen: vi.fn(),
      }}
    />,
  );
  await expect.element(screen.getByRole("heading", { name: first.title })).toBeVisible();
  await expect.element(screen.getByText("No current summary")).toBeVisible();
  await screen.getByRole("button", { name: /Review to settle/ }).click();
  await expect.element(screen.getByRole("heading", { name: second.title })).toBeVisible();
  expect(settle).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Settle", exact: true }).click();
  expect(settle).toHaveBeenCalledWith([second]);
});

it("filters projects, picks a scoped thread and restores a snoozed project", async () => {
  const current = new Date("2099-01-02T10:00:00Z");
  const onPick = vi.fn();
  const snapshot = { decisions: [], unread: [], running: [], staleRunning: [] };

  await using screen = await render(
    <DashboardProjects
      groups={[
        {
          key: "example",
          label: "Example",
          memberProjectRefs: [{ environmentId: first.environmentId, projectId: first.projectId }],
        },
      ]}
      queue={queue(null)}
      onPick={onPick}
      threads={[first]}
      delegatedUnderParent={new Set()}
      snapshot={snapshot}
      allSnapshot={snapshot}
      filter={null}
      live={new Set([first.environmentId])}
      environments={[]}
      nowMs={current.getTime()}
      nowIso={current.toISOString()}
      guidance={{ items: [], topPick: null }}
    />,
  );
  const filter = screen.getByRole("searchbox");
  const snooze = screen.getByRole("button", { name: "Snooze Example" });
  await expect.element(snooze).toBeVisible();
  await filter.fill("unrelated");
  await expect.element(snooze).not.toBeInTheDocument();
  await filter.fill("example");
  await screen.getByRole("button", { name: first.title }).click();
  expect(onPick).toHaveBeenCalledWith(queue(null).needs[0]?.key);
  await snooze.click();
  await screen.getByRole("button", { name: /Snooze until/ }).click();
  await expect.element(snooze).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Undo" }).click();
  await expect.element(snooze).toBeVisible();
});
