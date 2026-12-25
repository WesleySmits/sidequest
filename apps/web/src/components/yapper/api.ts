import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as S from "effect/Schema";

const session = S.Struct({
  port: S.Int.check(S.isBetween({ minimum: 1024, maximum: 65535 })),
  session: S.String.check(S.isPattern(/^[\w-]{43}$/)),
});
const call = S.Struct({
  phase: S.Literals(["idle", "connecting", "active", "ending"]),
  seconds: S.Int.check(S.isGreaterThanOrEqualTo(0)),
  muted: S.Boolean,
  status: S.String.check(S.isMaxLength(500)),
  failed: S.Boolean,
  endingSoon: S.Boolean,
  /** The thread the running call was started from. */
  context: S.NullOr(S.Struct({ environmentId: EnvironmentId, threadId: ThreadId })),
});
export type Call = typeof call.Type;
export type CallThread = NonNullable<Call["context"]>;

export function createYapperClient(input: unknown) {
  const config = S.decodeUnknownSync(session)(input);
  const stop = new AbortController();
  async function request(path: string, body?: unknown): Promise<Call> {
    const response = await fetch("http://127.0.0.1:" + config.port + "/v1/call" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + config.session,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(4000)]),
    });
    if (!response.ok) throw new Error("Yapper request failed");
    return S.decodeUnknownSync(call)(await response.json());
  }
  return {
    close: () => stop.abort(),
    read: () => request(""),
    start: (thread: CallThread | null) => request("/start", thread ? { context: thread } : {}),
    mute: (muted: boolean) => request("/mute", { muted }),
    end: () => request("/end", {}),
  };
}
export type YapperClient = ReturnType<typeof createYapperClient>;
