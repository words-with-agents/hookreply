import { describe, expect, test } from "vitest";
import { failOpen, renderHookReply } from "../src/index.ts";

const stop = { event: "stop", name: "Stop" } as const;
const edit = { event: "post-edit", name: "PostToolUse" } as const;
const start = { event: "session-start", name: "SessionStart" } as const;

describe("renderHookReply edge cases", () => {
  test("a block wins over context on every host", () => {
    const answer = { context: "ignored", block: { reason: "fix it" } };
    expect(renderHookReply("claude-code", stop, answer).stdout).toBe('{"decision":"block","reason":"fix it"}\n');
    expect(renderHookReply("gemini-cli", { event: "stop", name: "AfterAgent" }, answer).stdout).toBe(
      '{"decision":"deny","reason":"fix it"}\n',
    );
    expect(renderHookReply("cursor", { event: "stop", name: "stop" }, answer).stdout).toBe(
      '{"followup_message":"fix it"}\n',
    );
  });

  test("context with quotes and newlines stays one JSON line that parses back", () => {
    const context = 'line one\nline "two"\ttabbed';
    const { stdout } = renderHookReply("codex", edit, { context });
    expect(stdout.endsWith("\n")).toBe(true);
    expect(stdout.slice(0, -1)).not.toContain("\n");
    expect(JSON.parse(stdout)).toEqual({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: context } });
  });

  test("an empty string is still context, not silence", () => {
    expect(renderHookReply("claude-code", start, { context: "" }).stdout).toBe(
      '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":""}}\n',
    );
  });

  test("grok reads the Claude Code shape for context", () => {
    expect(renderHookReply("grok", edit, { context: "c" })).toEqual(renderHookReply("claude-code", edit, { context: "c" }));
  });

  test("Cursor drops a block outside stop instead of inventing a channel", () => {
    const block = { block: { reason: "r" } };
    expect(renderHookReply("cursor", { event: "post-edit", name: "afterFileEdit" }, block).stdout).toBe("");
    expect(renderHookReply("cursor", { event: "session-start", name: "sessionStart" }, block).stdout).toBe("");
  });

  test("the exit code is 0 for every host, event and answer", () => {
    const hosts = ["claude-code", "codex", "cursor", "grok", "gemini-cli"] as const;
    const answers = [{}, { context: "c" }, { block: { reason: "r" } }];
    for (const host of hosts) {
      for (const event of [stop, edit, start]) {
        for (const answer of answers) expect(renderHookReply(host, event, answer).exitCode).toBe(0);
      }
    }
  });
});

describe("failOpen", () => {
  test("lets the host carry on and explains why on stderr", () => {
    expect(failOpen("config not found")).toEqual({ stdout: "", exitCode: 0, stderr: "hookreply: config not found\n" });
  });
});
