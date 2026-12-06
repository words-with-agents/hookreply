export type HookHost = "claude" | "codex" | "cursor" | "grok" | "gemini";

export const hookHosts: readonly HookHost[] = ["claude", "codex", "cursor", "grok", "gemini"];

export type HookEventKind = "session-start" | "post-edit" | "stop" | "other";

export interface HookEvent {
  host: HookHost;
  event: HookEventKind;
  /** The event name as the host sent it, such as `PostToolUse` or `afterFileEdit`. */
  name: string;
  sessionId: string;
  /** The folder relative `files` resolve against. */
  cwd?: string;
  /** Files an edit wrote, as the host named them. Only `post-edit` events have any. */
  files: string[];
  /** True when a block already kept the agent working this turn; blocking again would loop. */
  stopHookActive: boolean;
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
