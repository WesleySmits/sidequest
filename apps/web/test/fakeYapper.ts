import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as S from "effect/Schema";
import type { Call } from "../src/components/yapper/api";

const decodeStart = S.decodeUnknownSync(
  S.Struct({
    context: S.optional(S.Struct({ environmentId: EnvironmentId, threadId: ThreadId })),
  }),
);
export const session = { port: 44322, session: "s".repeat(43) };
export const idle: Call = {
  phase: "idle",
  seconds: 0,
  muted: false,
  status: "Ready",
  failed: false,
  endingSoon: false,
  context: null,
};

/** A Yapper app that follows its v1 contract, with every request it received. */
export function fakeYapper() {
  const requests: { path: string; body: unknown }[] = [];
  const app = { call: idle, running: true, deaf: false, session };
  const fetch = async (url: string, init: RequestInit) => {
    if (!app.running) throw new TypeError("Failed to fetch");
    if (url === "/.yapper-session.json") return Response.json(app.session);
    const authorization = new Headers(init.headers).get("authorization");
    if (authorization !== "Bearer " + app.session.session)
      return Response.json({}, { status: 401 });
    const path = url.replace("http://127.0.0.1:44322/v1/call", "");
    const body: unknown = init.body ? JSON.parse(String(init.body)) : undefined;
    if (path) requests.push({ path, body });
    if (path && app.deaf) return Response.json({}, { status: 503 });
    if (path === "/start") {
      if (app.call.phase !== "idle") return Response.json({}, { status: 409 });
      app.call = { ...idle, phase: "connecting", context: decodeStart(body).context ?? null };
    }
    if (path === "/mute") app.call = { ...app.call, muted: !app.call.muted };
    if (path === "/end") app.call = { ...app.call, phase: "ending" };
    return Response.json(app.call);
  };
  return { app, requests, fetch };
}
