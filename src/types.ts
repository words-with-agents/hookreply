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
  /** Keeps the agent working, with `reason` as its next instruction. Only `stop` events honour it on every host. */
  block?: { reason: string };
}

export interface HookReply {
  stdout: string;
  /** Always 0 for a rendered reply: the decision travels in `stdout`, so a bug never blocks the agent. */
  exitCode: number;
  /** Diagnostics for the person running the host, set by the fail-open helpers. */
  stderr?: string;
}
