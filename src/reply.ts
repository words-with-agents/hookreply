import { hookHostOf } from "whohosts/hooks";
import type { HookEvent, HookHost, HookReply, HookReplyOptions } from "./types.ts";

/**
 * Renders what a command answers into the stdout and exit code the host reads. The decision always
 * travels as JSON on stdout with exit 0: Claude Code reads exit 2 on `Stop` as a block, and a bug in
 * the hook command must not turn into one. Aliases such as `claude` and `gemini` work for `host`;
 * a host with no hooks throws.
 */
export function renderHookReply(
  host: HookHost | (string & {}),
  event: Pick<HookEvent, "event" | "name">,
  { context, block }: HookReplyOptions = {},
): HookReply {
  const id = hookHostOf(host);
  if (id === "cursor") return json(cursorReply(event, context, block));
  if (block) {
    const decision = id === "gemini-cli" ? "deny" : "block";
    return json({ decision, reason: block.reason });
  }
  if (context === undefined) return json(undefined);
  // `Stop` takes no additional context: a systemMessage shows the text to the person without continuing the turn.
  if (event.event === "stop") return json({ systemMessage: context });
  return json({ hookSpecificOutput: { hookEventName: event.name, additionalContext: context } });
}

// Cursor's `afterFileEdit` has no output channel, so a post-edit reply is empty rather than invented.
function cursorReply(
  event: Pick<HookEvent, "event">,
  context: string | undefined,
  block: HookReplyOptions["block"],
): unknown {
  if (event.event === "stop") return block ? { followup_message: block.reason } : undefined;
  if (context !== undefined && event.event === "session-start") return { additional_context: context };
  return undefined;
}

function json(output: unknown): HookReply {
  return { stdout: output === undefined ? "" : `${JSON.stringify(output)}\n`, exitCode: 0 };
}

/** The reply for a command that failed or was misused: the host carries on, and the person sees why on stderr. */
export function failOpen(message: string): HookReply {
  return { stdout: "", exitCode: 0, stderr: `hookreply: ${message}\n` };
}
