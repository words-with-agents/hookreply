import type { HookFormatId, HookPayload } from "whohosts/hooks";

export { HOOK_AGENTS as hookHosts } from "whohosts/hooks";
export type { HookEventKind } from "whohosts/hooks";

/** A host id from the `skills` CLI: `claude-code`, `codex`, `cursor`, `grok` or `gemini-cli`. */
export type HookHost = HookFormatId;

export interface HookEvent extends HookPayload {
  /** The parsed JSON payload, untouched. */
  raw: Record<string, unknown>;
}

export interface HookReplyOptions {
  /** Text for the agent to read, without blocking it. */
  context?: string;
  /** Refuses or reports an action, or asks the agent to keep working on a stop event. */
  block?: { reason: string };
}

export type HookAnswer =
  | (HookReplyOptions & { action?: never })
  | ({ action: "rewrite"; input: Record<string, unknown> } & { context?: never; block?: never })
  | ({ action: "ask" | "stop"; reason: string } & { context?: never; block?: never });

export interface HookReply {
  stdout: string;
  /** Always 0 for a rendered reply: the decision travels in `stdout`, so a bug never blocks the agent. */
  exitCode: number;
  /** Diagnostics for the person running the host, set by the fail-open helpers. */
  stderr?: string;
}
