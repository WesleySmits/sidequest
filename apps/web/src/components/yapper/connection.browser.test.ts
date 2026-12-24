import { expect, it } from "vite-plus/test";
import { stubGlobal } from "../../../test/render";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { createYapperStore } from "./connection";
import { fakeYapper, idle, session } from "../../../test/fakeYapper";

it("only calls when asked and passes the thread, mute and hang-up on", async () => {
  const { app, requests, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  const store = createYapperStore("t3code://app");
  await store.refresh();
  expect(store.read().call?.phase).toBe("idle");
  expect(requests).toEqual([]);

  const thread = {
    environmentId: EnvironmentId.make("env-1"),
    threadId: ThreadId.make("thread-1"),
  };
  // A double click is one paid call.
  await Promise.all([store.start(thread), store.start(thread)]);
  expect(store.read().call?.phase).toBe("connecting");
  app.call = { ...idle, phase: "active", seconds: 65 };
  await store.refresh();
  expect(store.read().call).toMatchObject({ phase: "active", seconds: 65 });
  await store.setMuted(true);
  expect(store.read().call?.muted).toBe(true);
  await store.end();
  expect(store.read().call?.phase).toBe("ending");
  expect(requests).toEqual([
    { path: "/start", body: { context: thread } },
    { path: "/mute", body: { muted: true } },
    { path: "/end", body: {} },
  ]);
});

it("hangs up during mute and ignores the late mute response", async () => {
  const { app, fetch } = fakeYapper();
  const gate = Promise.withResolvers<void>();
  using _fetch = stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const result = await fetch(url, init);
    if (url.endsWith("/mute")) await gate.promise;
    return result;
  });
  const store = createYapperStore("t3code://app");
  app.call = { ...idle, phase: "active" };
  await store.refresh();
  const mute = store.setMuted(true);
  await store.end();
  gate.resolve();
  await mute;
  expect(store.read()).toMatchObject({ busy: false, refused: false, call: { phase: "ending" } });
});

it("shows a call that was started elsewhere instead of a second one", async () => {
  const { app, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  const store = createYapperStore("t3code://app");
  await store.refresh();
  app.call = { ...idle, phase: "active", seconds: 12 };
  await store.start(null);
  expect(store.read()).toMatchObject({
    busy: false,
    refused: false,
    call: { phase: "active", seconds: 12 },
  });
});

it("says so when a hang-up had no effect, until the next one works", async () => {
  const { app, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  const store = createYapperStore("t3code://app");
  app.call = { ...idle, phase: "active", seconds: 12 };
  await store.refresh();
  app.deaf = true;
  await store.end();
  await store.refresh();
  expect(store.read()).toMatchObject({ refused: true, call: { phase: "active" } });
  app.deaf = false;
  await store.end();
  expect(store.read()).toMatchObject({ refused: false, call: { phase: "ending" } });
});

it("drops the state when Yapper stops and finds its next session", async () => {
  const { app, fetch } = fakeYapper();
  using _fetch = stubGlobal("fetch", fetch);
  const store = createYapperStore("t3code://app");
  await store.refresh();
  app.running = false;
  await store.refresh();
  expect(store.read().call).toBeNull();
  await store.start(null);
  expect(store.read().call).toBeNull();
  app.running = true;
  app.session = { ...session, session: "t".repeat(43) };
  await store.refresh();
  expect(store.read().call?.phase).toBe("idle");
});

it("never looks for Yapper from a web page", async () => {
  let asked = 0;
  using _fetch = stubGlobal("fetch", async () => {
    asked += 1;
    return Response.json(session);
  });
  const store = createYapperStore("https://app.example.test");
  await store.refresh();
  await store.start(null);
  expect(asked).toBe(0);
});
