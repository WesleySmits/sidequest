import { createYapperClient, type Call, type CallThread, type YapperClient } from "./api";

type State = {
  /** Null while Yapper cannot be reached. */
  call: Call | null;
  /** A start, mute or hang-up is on its way. */
  busy: boolean;
  /** The last start, mute or hang-up had no effect. */
  refused: boolean;
};

/**
 * Follows the local Yapper app. It reads the session file that Yapper puts next
 * to the private desktop assets, and never starts a call by itself.
 */
export function createYapperStore(origin: string) {
  const available = origin === "t3code://app";
  let state: State = { call: null, busy: false, refused: false };
  let client: YapperClient | null = null;
  let reading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // An answer that was asked for before a command must not undo its result.
  let commands = 0;
  let pending: "start" | "mute" | "end" | null = null;
  const listeners = new Set<() => void>();

  function update(patch: Partial<State>) {
    state = { ...state, ...patch };
    for (const notify of listeners) notify();
  }
  function lost() {
    client?.close();
    client = null;
    update({ call: null, refused: false });
  }
  function schedule() {
    clearTimeout(timer);
    if (!listeners.size || document.hidden) return;
    const running = state.call !== null && state.call.phase !== "idle";
    timer = setTimeout(() => void refresh(), running ? 1_000 : 15_000);
  }
  async function connect() {
    // The desktop custom frontend directory must be private and writable.
    // Bundled and remotely hosted frontends cannot publish a local session.
    const response = await fetch("/.yapper-session.json", {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
    if (!response.ok) throw new Error("Yapper is not running");
    return createYapperClient(await response.json());
  }
  async function refresh() {
    if (!available || reading || state.busy) return;
    reading = true;
    const seen = commands;
    try {
      client ??= await connect();
      const call = await client.read();
      if (seen === commands)
        update({ call, refused: state.refused && call.phase === state.call?.phase });
    } catch {
      if (seen === commands) lost();
    } finally {
      reading = false;
      schedule();
    }
  }
  async function run(
    kind: "start" | "mute" | "end",
    command: (active: YapperClient) => Promise<Call>,
    worked: (call: Call) => boolean,
  ): Promise<void> {
    if (!client || (pending && !(kind === "end" && pending === "mute"))) return;
    const active = client;
    pending = kind;
    const generation = ++commands;
    update({ busy: true, refused: false });
    let done = true;
    try {
      const call = await command(active);
      if (generation !== commands) return;
      update({ call });
    } catch {
      done = false;
    }
    if (generation !== commands) return;
    pending = null;
    update({ busy: false });
    // After a refusal or timeout only Yapper knows what happened.
    if (done) schedule();
    else await refresh();
    if (generation === commands && state.call && !worked(state.call)) update({ refused: true });
  }

  function wake() {
    if (document.hidden) clearTimeout(timer);
    else void refresh();
  }

  return {
    /** Loopback in a browser tab can be another machine than the one running T3 Code. */
    available,
    read: () => state,
    /** Keeps the state current while anything listens. */
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) {
        window.addEventListener("focus", wake);
        document.addEventListener("visibilitychange", wake);
        wake();
      }
      return () => {
        listeners.delete(notify);
        if (listeners.size) return;
        window.removeEventListener("focus", wake);
        document.removeEventListener("visibilitychange", wake);
        clearTimeout(timer);
      };
    },
    refresh,
    /** Starts a paid call: only ever from a click or key press of the user. */
    start: (thread: CallThread | null) =>
      run(
        "start",
        (active) => active.start(thread),
        (call) => call.phase !== "idle",
      ),
    setMuted: (muted: boolean) =>
      run(
        "mute",
        (active) => active.mute(muted),
        (call) => call.phase !== "active" || call.muted === muted,
      ),
    end: () =>
      run(
        "end",
        (active) => active.end(),
        (call) => call.phase === "ending" || call.phase === "idle",
      ),
  };
}

export type YapperStore = ReturnType<typeof createYapperStore>;

export const yapper = createYapperStore(
  typeof window === "undefined" ? "" : window.location.origin,
);
