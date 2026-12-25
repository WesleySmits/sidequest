import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { fakeYapper, idle } from "../../../test/fakeYapper";
import { act, render, stubGlobal } from "../../../test/render";
import { SidebarProvider } from "../ui/sidebar";
import { createYapperStore, type YapperStore } from "./connection";
import { SidebarYapperCall } from "./SidebarYapperCall";

/** The sidebar under the app's thread route, with the real store and router. */
async function renderRow(store: YapperStore, path: string) {
  const root = createRootRoute({
    component: () => (
      <SidebarProvider>
        <input aria-label="Message" />
        <SidebarYapperCall store={store} />
        <Outlet />
      </SidebarProvider>
    ),
  });
  const routeTree = root.addChildren(
    ["/", "/$environmentId/$threadId"].map((route) =>
      createRoute({ getParentRoute: () => root, path: route }),
    ),
  );
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createRouter({ routeTree, history });
  // The row reads its thread from this router, so the test brings its own routes.
  const screen = await render(<RouterProvider router={router} />, { router: false });
  return { screen, open: (next: string) => act(() => router.navigate({ href: next })) };
}

it("sends the thread that is open at the click and keeps it for the whole call", async () => {
  const { app, requests, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  const store = createYapperStore("t3code://app");
  await using stack = new AsyncDisposableStack();
  const { screen, open } = await renderRow(store, "/env-1/thread-1");
  stack.use(screen);
  const start = screen.getByRole("button", { name: "Call Yapper" });
  const hangUp = screen.getByRole("button", { name: "Hang up" });
  await expect.element(start).toBeVisible();
  await open("/env-1/thread-2");
  expect(requests).toEqual([]);

  // A double click is one call, and does not hang it up again.
  await userEvent.dblClick(start);
  await expect.element(hangUp).toHaveFocus();
  await open("/env-1/thread-3");
  app.call = { ...app.call, phase: "active", seconds: 65, status: "Listening" };
  await act(store.refresh);
  await expect.element(screen.getByRole("timer")).toHaveTextContent("1:05");
  await userEvent.click(screen.getByRole("button", { name: "Turn microphone off" }));
  await expect.element(screen.getByRole("button", { name: "Turn microphone on" })).toBeVisible();
  await userEvent.click(hangUp);
  await expect.element(screen.getByRole("status")).toHaveTextContent("Ending the call");
  app.call = idle;
  await act(store.refresh);
  // A keyboard user can go on from here.
  await expect.element(start).toHaveFocus();

  await open("/");
  await userEvent.keyboard("{Enter}");
  await expect.element(hangUp).toBeVisible();
  expect(requests).toEqual([
    { path: "/start", body: { context: { environmentId: "env-1", threadId: "thread-2" } } },
    { path: "/mute", body: { muted: true } },
    { path: "/end", body: {} },
    { path: "/start", body: {} },
  ]);
});

it("leaves the focus where the user types when Yapper ends the call", async () => {
  const { app, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  app.call = { ...idle, phase: "active" };
  const store = createYapperStore("t3code://app");
  await using stack = new AsyncDisposableStack();
  const { screen } = await renderRow(store, "/");
  stack.use(screen);
  await userEvent.click(screen.getByRole("button", { name: "Turn microphone off" }));
  const message = screen.getByLabelText("Message");
  await userEvent.click(message);
  app.call = { ...idle, failed: true, status: "No connection" };
  await act(store.refresh);
  await expect.element(screen.getByRole("button", { name: /No connection/ })).toBeVisible();
  await expect.element(message).toHaveFocus();
});
