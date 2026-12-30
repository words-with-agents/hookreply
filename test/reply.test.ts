import { describe, expect, test } from "vitest";
import { failOpen, renderHookReply } from "../src/index.ts";

const hosts = ["claude-code", "codex", "cursor", "grok", "gemini-cli"] as const;
const stop = { event: "stop", name: "Stop" } as const;
const edit = { event: "post-edit", name: "PostToolUse" } as const;
const start = { event: "session-start", name: "SessionStart" } as const;
const cursorStop = { event: "stop", name: "stop" } as const;
const cursorEdit = { event: "post-edit", name: "afterFileEdit" } as const;
const cursorStart = { event: "session-start", name: "sessionStart" } as const;
const afterTool = { event: "post-edit", name: "AfterTool" } as const;
const afterAgent = { event: "stop", name: "AfterAgent" } as const;

describe("renderHookReply", () => {
  test("an alias replies in its host's format, and a host with no hooks throws", () => {
    const block = { block: { reason: "Fix VITE0022." } };
    expect(renderHookReply("gemini", afterAgent, block)).toEqual(renderHookReply("gemini-cli", afterAgent, block));
    expect(() => renderHookReply("opencode", stop, block)).toThrow('No hook format for host "opencode".');
  });

  test("Cursor returns the reason when refusing a tool call", () => {
    const event = { event: "other", name: "preToolUse" } as const;
    expect(renderHookReply("cursor", event, { block: { reason: "Use the fixture." } })).toEqual({
      stdout: '{"permission":"deny","user_message":"Use the fixture.","agent_message":"Use the fixture."}\n',
      exitCode: 0,
    });
  });

  test.each(["claude-code", "codex"] as const)("%s sends context through hookSpecificOutput", (host) => {
    expect(renderHookReply(host, edit, { context: "1 problem" })).toEqual({
      stdout: '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"1 problem"}}\n',
      exitCode: 0,
    });
    expect(renderHookReply(host, start, { context: "inventory" }).stdout).toContain('"hookEventName":"SessionStart"');
  });

  test.each(["claude-code", "codex", "grok"] as const)("%s blocks with a JSON decision and exit 0", (host) => {
    expect(renderHookReply(host, stop, { block: { reason: "Fix VITE0022." } })).toEqual({
      stdout: '{"decision":"block","reason":"Fix VITE0022."}\n',
      exitCode: 0,
    });
  });

  test.each([
    ["claude-code", stop, '{"decision":"block","reason":"fix it"}\n'],
    ["gemini-cli", afterAgent, '{"decision":"deny","reason":"fix it"}\n'],
    ["cursor", cursorStop, '{"followup_message":"fix it"}\n'],
  ] as const)("%s gives a block priority over context", (host, event, stdout) => {
    expect(renderHookReply(host, event, { context: "ignored", block: { reason: "fix it" } })).toEqual({ stdout, exitCode: 0 });
  });

  test.each([
    ["claude-code", stop, { context: "2 warnings" }, '{"systemMessage":"2 warnings"}\n'],
    ["gemini-cli", afterAgent, { block: { reason: "r" } }, '{"decision":"deny","reason":"r"}\n'],
    ["gemini-cli", afterTool, { context: "c" }, '{"hookSpecificOutput":{"hookEventName":"AfterTool","additionalContext":"c"}}\n'],
    ["cursor", cursorStop, { block: { reason: "again" } }, '{"followup_message":"again"}\n'],
    ["cursor", cursorStart, { context: "c" }, '{"additional_context":"c"}\n'],
  ] as const)("%s renders %o", (host, event, answer, stdout) => {
    expect(renderHookReply(host, event, answer)).toEqual({ stdout, exitCode: 0 });
  });

  test.each(hosts)("%s returns empty stdout and exit 0 for an empty reply", (host) => {
    expect(renderHookReply(host, stop)).toEqual({ stdout: "", exitCode: 0 });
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

  test.each([
    ["claude-code", "PostToolUse"],
    ["claude-code", "SubagentStop"],
    ["claude-code", "PreCompact"],
    ["codex", "PostToolUse"],
    ["codex", "SubagentStop"],
    ["grok", "PostToolUse"],
    ["grok", "SubagentStop"],
    ["claude-code", "FutureHook"],
  ] as const)("%s keeps its top-level block for %s", (host, name) => {
    expect(renderHookReply(host, { event: "other", name }, { block: { reason: "check" } })).toEqual({
      stdout: '{"decision":"block","reason":"check"}\n',
      exitCode: 0,
    });
  });

  test.each(["claude-code", "gemini-cli"] as const)("%s diagnoses advisory events", (host) => {
    for (const name of ["SessionStart", "SessionEnd", "Notification"]) {
      expect(renderHookReply(host, { event: "other", name }, { block: { reason: "check" } })).toEqual(
        failOpen(`${host} ${name} does not support block.`),
      );
    }
  });

  test("Gemini can replace a tool result with a block reason", () => {
    expect(renderHookReply("gemini-cli", afterTool, { block: { reason: "check" } })).toEqual({
      stdout: '{"decision":"deny","reason":"check"}\n',
      exitCode: 0,
    });
  });

  test("Claude receives JSON-shaped compaction instructions as plain text", () => {
    const event = { event: "other", name: "PreCompact" } as const;
    const context = '{"summary":"Keep the fixture paths"}';
    expect(renderHookReply("claude-code", event, { context })).toEqual({
      stdout: `Compaction instructions:\n${context}\n`,
      exitCode: 0,
    });
  });

  test("Claude receives ordinary compaction instructions verbatim", () => {
    expect(renderHookReply("claude-code", { event: "other", name: "PreCompact" }, { context: "Keep the paths" })).toEqual({
      stdout: "Keep the paths\n",
      exitCode: 0,
    });
  });

  test.each(["subagentStart", "subagentStop"])("Cursor does not accept context on %s", (name) => {
    expect(renderHookReply("cursor", { event: "other", name }, { context: "c" })).toEqual(
      failOpen(`cursor ${name} does not support context.`),
    );
  });

  test("Cursor reports unsupported context and delivers context for a submitted prompt", () => {
    expect(renderHookReply("cursor", cursorEdit, { context: "c" })).toEqual(
      failOpen("cursor afterFileEdit does not support context."),
    );
    expect(renderHookReply("cursor", { event: "other", name: "beforeSubmitPrompt" }, { context: "c" })).toEqual({
      stdout: '{"additional_context":"c"}\n',
      exitCode: 0,
    });
  });

  test("Cursor explains why an aborted subagent cannot follow up", () => {
    const event = { event: "other", name: "subagentStop", raw: { status: "aborted" } } as const;
    expect(renderHookReply("cursor", event, { block: { reason: "r" } })).toEqual(
      failOpen("cursor subagentStop does not support block."),
    );
  });

  test("Cursor follows up on a completed subagent only on its first reported stop", () => {
    const render = (raw: Record<string, unknown>) =>
      renderHookReply("cursor", { event: "other", name: "subagentStop", raw }, { block: { reason: "again" } });
    expect(render({ status: "completed", loop_count: 0 })).toEqual({
      stdout: '{"followup_message":"again"}\n',
      exitCode: 0,
    });
    expect(render({ status: "completed", loop_count: 1 })).toEqual(
      failOpen("cursor subagentStop already ran a follow-up: again"),
    );
    expect(render({ status: "completed", loop_count: -1 })).toEqual(
      failOpen("cursor subagentStop does not support block."),
    );
    expect(render({ status: "completed" })).toEqual(
      failOpen("cursor subagentStop does not support block."),
    );
  });

  test.each([cursorEdit, cursorStart])("Cursor explains unsupported blocks on $name", (event) => {
    expect(renderHookReply("cursor", event, { block: { reason: "r" } })).toEqual(
      failOpen(`cursor ${event.name} does not support block.`),
    );
  });

  test.each(hosts)("%s exits with 0 for every event and answer", (host) => {
    for (const event of [stop, edit, start]) {
      for (const answer of [{}, { context: "c" }, { block: { reason: "r" } }]) {
        expect(renderHookReply(host, event, answer).exitCode).toBe(0);
      }
    }
  });
});

describe("failOpen", () => {
  test("lets the host carry on and explains why on stderr", () => {
    expect(failOpen("config not found")).toEqual({ stdout: "", exitCode: 0, stderr: "hookreply: config not found\n" });
  });
});
