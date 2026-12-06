import type { HookHost } from "./types.ts";

export interface HookConfigOptions {
  /** Seconds the host waits for the command. Defaults to 60. */
  timeout?: number;
  /** Command for Windows hosts, where the host has a field for it (Codex). */
  commandWindows?: string;
}

/** The JSON that registers `command` for session start, file edits and stop. */
export function printHookConfig(
  host: HookHost,
  command: string,
  { timeout = 60, commandWindows }: HookConfigOptions = {},
): string {
  return `${JSON.stringify(config(host, command, timeout, commandWindows), null, 2)}\n`;
}

/** Where each host reads that JSON from, relative to the project. */
export const hookConfigPaths: Record<HookHost, string> = {
  claude: ".claude/settings.json",
  codex: ".codex/hooks.json",
  cursor: ".cursor/hooks.json",
  grok: ".grok/hooks/<name>.json",
  gemini: ".gemini/settings.json",
};

function config(host: HookHost, command: string, timeout: number, commandWindows?: string): unknown {
  if (host === "cursor") {
    const entry = { command, timeout };
    return {
      version: 1,
      hooks: { sessionStart: [entry], afterFileEdit: [entry], stop: [entry] },
    };
  }
  const handler = (timeoutValue: number): Record<string, unknown> => ({
    hooks: [
      {
        type: "command",
        command,
        ...(host === "codex" && commandWindows ? { commandWindows } : {}),
        timeout: timeoutValue,
      },
    ],
  });
  if (host === "gemini") {
    // Gemini CLI counts hook timeouts in milliseconds and names its turn-end event AfterAgent.
    const hook = handler(timeout * 1000);
    return {
      hooks: {
        SessionStart: [hook],
        AfterTool: [{ matcher: "write_file|replace", ...hook }],
        AfterAgent: [hook],
      },
    };
  }
  const hook = handler(timeout);
  return {
    hooks: {
      SessionStart: [hook],
      PostToolUse: [
        { matcher: host === "codex" ? "^apply_patch$" : "Write|Edit|MultiEdit", ...hook },
      ],
      Stop: [hook],
    },
  };
}
