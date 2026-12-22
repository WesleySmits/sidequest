import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useRouter } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { MicIcon, MicOffIcon, PhoneIcon, PhoneOffIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";
import { readOpenThreadRef } from "../../lib/openThreadRef";
import { useQuietThreadShell } from "../../state/entities";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton } from "../ui/sidebar";
import type { Call } from "./api";
import { yapper, type YapperStore } from "./connection";

/** One fixed row, so a call never moves the thread list or the buttons below it. */
export function SidebarYapperCall({ store = yapper }: { store?: YapperStore }) {
  const gt = useGT();
  const { call, refused } = useSyncExternalStore(store.subscribe, store.read);
  // Starting and ending swap the pressed button. Its replacement takes over the focus, but only
  // when the focus is still here: Yapper also ends calls while the user types elsewhere.
  const [focused, setFocused] = useState(false);
  if (!store.available) return null;

  const announcement =
    call === null
      ? ""
      : refused
        ? gt`Yapper did not respond. Try again.`
        : call.phase === "connecting"
          ? gt`Connecting to Yapper`
          : call.phase === "ending"
            ? gt`Ending the call`
            : call.phase === "active"
              ? call.endingSoon
                ? gt`Silence. The call ends soon.`
                : call.muted
                  ? gt`Microphone off`
                  : gt`In a call with Yapper`
              : call.failed
                ? call.status
                : "";

  return (
    <div
      className="-mb-1 h-8"
      data-yapper={call?.phase ?? "off"}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span className="sr-only" role="status">
        {announcement}
      </span>
      {call === null || call.phase === "idle" ? (
        <StartRow store={store} call={call} refused={refused} autoFocus={focused} />
      ) : (
        <CallRow store={store} call={call} refused={refused} autoFocus={focused} />
      )}
    </div>
  );
}

function StartRow({
  store,
  call,
  refused,
  autoFocus,
}: {
  store: YapperStore;
  call: Call | null;
  refused: boolean;
  autoFocus: boolean;
}) {
  const gt = useGT();
  const router = useRouter();
  const problem = call?.failed ? call.status : refused ? gt`Could not call` : null;
  return (
    <SharedTooltipTrigger
      render={
        <SidebarMenuButton
          aria-disabled={call === null}
          // The focus stays in the row when the call it was in has ended.
          autoFocus={autoFocus}
          type="button"
          onClick={(event) => {
            // The second click of a double click on hang-up must not start a paid call.
            if (call === null || event.detail > 1) return;
            void store.start(readOpenThreadRef(router));
          }}
        />
      }
      label={problem}
      disabled={problem === null}
    >
      <YapperIcon />
      {call === null ? (
        <span className="flex-1 truncate">
          <T>Yapper is off</T>
        </span>
      ) : problem === null ? (
        <span className="flex-1 truncate text-sidebar-foreground">
          <T>Call Yapper</T>
        </span>
      ) : (
        <span className="flex-1 truncate font-normal text-destructive-foreground">
          {problem}
          <span className="sr-only">
            {" "}
            <T>Call Yapper again</T>
          </span>
        </span>
      )}
      {call === null ? null : <PhoneIcon />}
    </SharedTooltipTrigger>
  );
}

function CallRow({
  store,
  call,
  refused,
  autoFocus,
}: {
  store: YapperStore;
  call: Call;
  refused: boolean;
  autoFocus: boolean;
}) {
  const gt = useGT();
  // Yapper keeps the thread the call started from, whatever thread is open now.
  const thread = useQuietThreadShell(
    call.context && scopeThreadRef(call.context.environmentId, call.context.threadId),
  );
  const ending = call.phase === "ending";
  const status = refused
    ? gt`No response`
    : call.phase === "connecting"
      ? gt`Connecting`
      : ending
        ? gt`Hanging up`
        : call.endingSoon
          ? gt`Silent, ends soon`
          : call.muted
            ? gt`Microphone off`
            : call.status;
  const title = thread?.title;
  const warns = !ending && (call.endingSoon || call.muted);
  const muteLabel = call.muted ? gt`Turn microphone on` : gt`Turn microphone off`;
  return (
    <div
      role="group"
      aria-label={title ? gt`Yapper call about ${{ title }}` : gt`Yapper call`}
      className="flex h-8 items-center gap-1 rounded-(--control-radius) bg-sidebar-row-active ps-(--sidebar-row-content-inset) pe-0.5 text-sm"
    >
      <SharedTooltipTrigger
        render={
          <div className="flex h-full min-w-0 flex-1 items-center gap-(--sidebar-control-gap)" />
        }
        label={
          <span className="flex flex-col gap-0.5">
            <span>{status}</span>
            {title ? <span className="text-muted-foreground">{title}</span> : null}
          </span>
        }
      >
        <YapperIcon />
        {call.phase === "connecting" ? null : (
          <span role="timer" className="font-medium text-sidebar-foreground tabular-nums">
            {formatCallDuration(call.seconds)}
          </span>
        )}
        <span
          aria-hidden
          className={cn(
            "min-w-0 flex-1 truncate text-xs",
            refused
              ? "text-destructive-foreground"
              : warns
                ? "text-warning-foreground"
                : "text-sidebar-muted-foreground",
          )}
        >
          {status}
        </span>
      </SharedTooltipTrigger>
      {call.phase === "active" ? (
        <SharedTooltipTrigger
          render={
            <Button
              aria-label={muteLabel}
              size="icon-sm"
              variant={call.muted ? "warning-outline" : "ghost"}
              onClick={() => void store.setMuted(!call.muted)}
            />
          }
          label={muteLabel}
        >
          {call.muted ? <MicOffIcon /> : <MicIcon />}
        </SharedTooltipTrigger>
      ) : null}
      <SharedTooltipTrigger
        render={
          <Button
            aria-disabled={ending}
            aria-label={gt`Hang up`}
            autoFocus={autoFocus}
            size="icon-sm"
            variant="destructive"
            onClick={(event) => {
              // The second click of a double click on the row must not end the call it started.
              if (!ending && event.detail < 2) void store.end();
            }}
          />
        }
        label={gt`Hang up`}
      >
        <PhoneOffIcon />
      </SharedTooltipTrigger>
    </div>
  );
}

const formatCallDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function YapperIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 112 112"
      fill="none"
      stroke="currentColor"
      strokeWidth="8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4 shrink-0 text-sidebar-foreground"
    >
      <path d="M20 98V53C20 11 75 1 85 44L100 53L84 57C74 85 46 81 20 98ZM20 98Q31 54 67 49Q57 69 20 98M68 37h1M85 44l13-5" />
    </svg>
  );
}
