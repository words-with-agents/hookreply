import { describe, expect, test } from "vitest";
import { parseHookEvent, printHookConfig, readHookEvent, runHook, type HookEvent } from "../src/index.ts";

const read = (payload: unknown) => readHookEvent(JSON.stringify(payload));

// Captured from live runs of Claude Code 2.1.336 (`claude -p`) and Codex CLI 0.173.0 (`codex exec`)
// with a hook that saved stdin. Only the project path and the user name differ.
const claudeSession = {
  session_id: "9ac485be-db44-4c49-8b5d-d70ad170c437",
  transcript_path: "/home/user/.claude/projects/-home-user-app/9ac485be-db44-4c49-8b5d-d70ad170c437.jsonl",
  cwd: "/home/user/app",
};
const claudeTurn = {
  ...claudeSession,
  prompt_id: "2dd1c1c7-cfdd-40d0-bb14-0159baf06cb1",
  permission_mode: "acceptEdits",
  effort: { level: "medium" },
};
const codexSession = {
  session_id: "01a24c53-05e5-7640-9afb-3fb22bc10f9b",
  transcript_path: null,
  cwd: "/home/user/app",
};
const codexTurn = {
  session_id: codexSession.session_id,
  turn_id: "01a24c53-066b-7f72-8b90-71e837093f3a",
  transcript_path: null,
  cwd: "/home/user/app",
};

const captured: [string, Record<string, unknown>, Partial<HookEvent>][] = [
  [
    "Claude Code SessionStart",
    { ...claudeSession, hook_event_name: "SessionStart", source: "startup" },
    { host: "claude-code", event: "session-start", name: "SessionStart", sessionId: claudeSession.session_id },
  ],
  [
    "Claude Code PostToolUse after Edit",
    {
      ...claudeTurn,
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_input: {
        file_path: "/home/user/app/src/main.ts",
        old_string: "export const a = 1;",
        new_string: "export const a = 2;",
        replace_all: false,
      },
      tool_response: { filePath: "/home/user/app/src/main.ts", userModified: false },
      tool_use_id: "toolu_0174F7aPe5BuDswNhjtMMLCh",
      duration_ms: 2477,
    },
    { host: "claude-code", event: "post-edit", files: ["/home/user/app/src/main.ts"] },
  ],
  [
    "Claude Code PostToolUse after Write",
    {
      ...claudeTurn,
      hook_event_name: "PostToolUse",
      tool_name: "Write",
      tool_input: { file_path: "/home/user/app/src/extra.ts", content: "export const b = 3;\n" },
      tool_response: { type: "create", filePath: "/home/user/app/src/extra.ts", originalFile: null },
      tool_use_id: "toolu_013KW6cyz947Wvg3FCs8QEbe",
      duration_ms: 249,
    },
    { host: "claude-code", event: "post-edit", files: ["/home/user/app/src/extra.ts"] },
  ],
  [
    "Claude Code Stop",
    {
      ...claudeTurn,
      hook_event_name: "Stop",
      stop_hook_active: false,
      last_assistant_message: "done.",
      background_tasks: [],
      session_crons: [],
    },
    { host: "claude-code", event: "stop", name: "Stop", stopHookActive: false },
  ],
  [
    "Codex SessionStart",
    {
      ...codexSession,
      hook_event_name: "SessionStart",
      model: "gpt-6.2-sol",
      permission_mode: "bypassPermissions",
      source: "startup",
    },
    { host: "codex", event: "session-start", sessionId: codexSession.session_id },
  ],
  [
    "Codex PostToolUse after apply_patch, which names files by absolute path",
    {
      ...codexTurn,
      hook_event_name: "PostToolUse",
      model: "gpt-6.2-sol",
      permission_mode: "bypassPermissions",
      tool_name: "apply_patch",
      tool_input: {
        command:
          "*** Begin Patch\n*** Update File: /home/user/app/src/main.ts\n@@\n-export const a = 1;\n+export const a = 2;\n*** Add File: /home/user/app/src/extra.ts\n+export const b = 3;\n*** End Patch",
      },
      tool_response: "Exit code: 0\nSuccess. Updated the following files:\nA /home/user/app/src/extra.ts\n",
      tool_use_id: "exec-91b417f4-7618-4f89-aaa6-79eb7d031a80",
    },
    {
      host: "codex",
      event: "post-edit",
      files: ["/home/user/app/src/main.ts", "/home/user/app/src/extra.ts"],
    },
  ],
  [
    "Codex Stop",
    {
      ...codexTurn,
      hook_event_name: "Stop",
      model: "gpt-6.2-sol",
      permission_mode: "bypassPermissions",
      stop_hook_active: false,
      last_assistant_message: "done",
    },
    { host: "codex", event: "stop", stopHookActive: false },
  ],
];

// Examples from the Claude Code, Cursor, Grok and Gemini CLI hook references.
// cursor-agent needs a login and Grok Build's usage balance was exhausted.
const docsDerived: [string, Record<string, unknown>, Partial<HookEvent>][] = [
  [
    "Claude Code SessionStart with the model on resume",
    { ...claudeSession, hook_event_name: "SessionStart", source: "resume", model: "claude-opus-5" },
    { host: "claude-code", event: "session-start", sessionId: claudeSession.session_id },
  ],
  [
    "Cursor sessionStart",
    {
      hook_event_name: "sessionStart",
      session_id: "c1",
      conversation_id: "conv-1",
      workspace_roots: ["/home/user/app"],
      is_background_agent: false,
    },
    { host: "cursor", event: "session-start", sessionId: "conv-1", cwd: "/home/user/app" },
  ],
  [
    "Cursor afterFileEdit",
    {
      hook_event_name: "afterFileEdit",
      conversation_id: "conv-1",
      generation_id: "gen-1",
      workspace_roots: ["/home/user/app"],
      file_path: "/home/user/app/src/main.ts",
      edits: [{ old_string: "a", new_string: "b" }],
    },
    { host: "cursor", event: "post-edit", files: ["/home/user/app/src/main.ts"] },
  ],
  [
    "Cursor stop",
    {
      hook_event_name: "stop",
      conversation_id: "conv-1",
      workspace_roots: ["/home/user/app"],
      status: "completed",
      loop_count: 0,
    },
    { host: "cursor", event: "stop", stopHookActive: false },
  ],
  [
    "Cursor stop after an abort is not a stop to answer",
    { hook_event_name: "stop", conversation_id: "conv-1", status: "aborted", loop_count: 0 },
    { host: "cursor", event: "other" },
  ],
  [
    "Cursor stop on a follow-up loop",
    { hook_event_name: "stop", conversation_id: "conv-1", status: "completed", loop_count: 1 },
    { host: "cursor", event: "stop", stopHookActive: true },
  ],
  [
    "Grok PostToolUse after search_replace",
    {
      hookEventName: "post_tool_use",
      hook_event_name: "PostToolUse",
      sessionId: "g1",
      cwd: "/home/user/app",
      workspaceRoot: "/home/user/app",
      permissionMode: "default",
      toolName: "search_replace",
      toolInput: { file_path: "/home/user/app/src/main.ts", old_string: "a", new_string: "b" },
      toolUseId: "t1",
      toolInputTruncated: false,
    },
    {
      host: "grok",
      event: "post-edit",
      sessionId: "g1",
      cwd: "/home/user/app",
      files: ["/home/user/app/src/main.ts"],
    },
  ],
  [
    "Grok PostToolUse after read_file is not an edit",
    {
      hookEventName: "post_tool_use",
      hook_event_name: "PostToolUse",
      sessionId: "g1",
      toolName: "read_file",
      toolInput: { file_path: "/home/user/app/src/main.ts" },
    },
    { host: "grok", event: "other", files: [] },
  ],
  [
    "Grok Stop",
    {
      hookEventName: "stop",
      hook_event_name: "Stop",
      sessionId: "g1",
      cwd: "/home/user/app",
      stopHookActive: true,
      lastAssistantMessage: "done",
    },
    { host: "grok", event: "stop", stopHookActive: true },
  ],
  [
    "Grok SessionStart",
    { hookEventName: "session_start", hook_event_name: "SessionStart", sessionId: "g1", cwd: "/x" },
    { host: "grok", event: "session-start", sessionId: "g1" },
  ],
  [
    "Gemini CLI SessionStart",
    {
      session_id: "m1",
      transcript_path: "/home/user/.gemini/tmp/m1.json",
      cwd: "/home/user/app",
      hook_event_name: "SessionStart",
      timestamp: "2026-12-06T10:00:00.000Z",
      source: "startup",
    },
    { host: "gemini-cli", event: "session-start" },
  ],
  [
    "Gemini CLI AfterTool after write_file",
    {
      session_id: "m1",
      transcript_path: "/t.json",
      cwd: "/home/user/app",
      hook_event_name: "AfterTool",
      timestamp: "2026-12-06T10:00:00.000Z",
      tool_name: "write_file",
      tool_input: { file_path: "/home/user/app/src/a.ts", content: "x" },
      tool_response: { llmContent: "ok" },
    },
    { host: "gemini-cli", event: "post-edit", files: ["/home/user/app/src/a.ts"] },
  ],
  [
    "Gemini CLI AfterAgent",
    {
      session_id: "m1",
      transcript_path: "/t.json",
      cwd: "/home/user/app",
      hook_event_name: "AfterAgent",
      timestamp: "2026-12-06T10:00:00.000Z",
      prompt: "fix it",
      prompt_response: "done",
      stop_hook_active: false,
    },
    { host: "gemini-cli", event: "stop", stopHookActive: false },
  ],
];

describe("readHookEvent", () => {
  test.each([...captured, ...docsDerived])("%s", async (_, payload, expected) => {
    const event = await read(payload);
    expect(event).toMatchObject({ files: [], stopHookActive: false, ...expected });
    expect(event.raw).toEqual(payload);
    expect(parseHookEvent(JSON.stringify(payload))).toEqual(event);
  });

  test("a Claude Code Stop names the cwd and session", async () => {
    expect(await read({ ...claudeTurn, hook_event_name: "Stop" })).toMatchObject({
      cwd: "/home/user/app",
      sessionId: claudeSession.session_id,
    });
  });

  test("SubagentStop is not a stop", async () => {
    expect(await read({ ...claudeTurn, hook_event_name: "SubagentStop" })).toMatchObject({ event: "other" });
  });

  test("a Claude Code PostToolUse after Bash is not an edit", async () => {
    expect(
      await read({ ...claudeTurn, hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "x" } }),
    ).toMatchObject({ event: "other", files: [] });
  });

  test("a Codex move tells the hook which file it can read", async () => {
    const command = "*** Begin Patch\n*** Update File: a.ts\n*** Move to: b.ts\n@@\n-old\n+new\n*** End Patch";
    const event = await read({
      ...codexTurn,
      hook_event_name: "PostToolUse",
      tool_name: "apply_patch",
      tool_input: { command },
    });
    expect(event.files).toEqual(["b.ts"]);
  });

  test("a Codex patch that only deletes is not an edit", async () => {
    expect(
      await read({
        ...codexTurn,
        hook_event_name: "PostToolUse",
        tool_name: "apply_patch",
        tool_input: { command: "*** Begin Patch\n*** Delete File: a.ts\n*** End Patch" },
      }),
    ).toMatchObject({ event: "other", files: [] });
  });

  test("reads a stream of bytes", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...claudeTurn, hook_event_name: "Stop" }));
    async function* chunks() {
      yield bytes.slice(0, 10);
      yield bytes.slice(10);
    }
    expect(await readHookEvent(chunks())).toMatchObject({ host: "claude-code", event: "stop" });
  });

  test("a character split across byte chunks is decoded whole", async () => {
    const cwd = "/home/usér/app/日本";
    const bytes = new TextEncoder().encode(JSON.stringify({ ...claudeTurn, cwd, hook_event_name: "Stop" }));
    for (let split = 1; split < bytes.length; split++) {
      async function* chunks() {
        yield bytes.slice(0, split);
        yield bytes.slice(split);
      }
      expect((await readHookEvent(chunks())).cwd).toBe(cwd);
    }
  });

  test("reads a stream that mixes text and bytes", async () => {
    const text = JSON.stringify({ ...claudeTurn, hook_event_name: "Stop" });
    async function* chunks() {
      yield text.slice(0, 10);
      yield new TextEncoder().encode(text.slice(10));
    }
    expect(await readHookEvent(chunks())).toMatchObject({ host: "claude-code", event: "stop" });
  });

  test("the host option skips detection", async () => {
    expect(await readHookEvent(JSON.stringify({ hook_event_name: "Stop" }), { host: "codex" })).toMatchObject({
      host: "codex",
      event: "stop",
    });
  });

  test("rejects input that is not a JSON object", async () => {
    await expect(readHookEvent("[]")).rejects.toThrow("A hook event must be a JSON object.");
    await expect(readHookEvent("not json")).rejects.toThrow("must be JSON");
    await expect(readHookEvent("")).rejects.toThrow("must be JSON");
  });
});

describe("runHook fails open", () => {
  const stopInput = (extra: object = {}) => JSON.stringify({ ...claudeTurn, hook_event_name: "Stop", ...extra });

  test("bad input exits 0 with a note on stderr", async () => {
    const reply = await runHook("not json", () => ({ block: { reason: "x" } }));
    expect(reply).toEqual({ stdout: "", exitCode: 0, stderr: "hookreply: A hook event must be JSON on stdin.\n" });
  });

  test("a throwing handler exits 0", async () => {
    const reply = await runHook(stopInput(), () => {
      throw new Error("boom");
    });
    expect(reply).toMatchObject({ stdout: "", exitCode: 0, stderr: "hookreply: boom\n" });
  });

  test("a block on a stop the host already blocked once becomes a warning", async () => {
    const reply = await runHook(stopInput({ stop_hook_active: true }), () => ({ block: { reason: "still broken" } }));
    expect(reply).toEqual({ stdout: '{"systemMessage":"still broken"}\n', exitCode: 0 });
  });

  test("a thrown value that is not an Error still exits 0", async () => {
    const reply = await runHook(stopInput(), () => {
      throw "plain";
    });
    expect(reply).toEqual({ stdout: "", exitCode: 0, stderr: "hookreply: plain\n" });
  });

  test("an already blocked stop keeps the handler's context over the block reason", async () => {
    const reply = await runHook(stopInput({ stop_hook_active: true }), () => ({
      context: "2 warnings",
      block: { reason: "still broken" },
    }));
    expect(reply).toEqual({ stdout: '{"systemMessage":"2 warnings"}\n', exitCode: 0 });
  });

  test("Cursor's second block on the same stop sends no follow-up", async () => {
    const stop = JSON.stringify({ hook_event_name: "stop", conversation_id: "conv-1", status: "completed", loop_count: 1 });
    expect(await runHook(stop, () => ({ block: { reason: "again" } }))).toEqual({
      stdout: "",
      exitCode: 0,
      stderr: "hookreply: cursor stop already ran a follow-up: again\n",
    });
  });

  test("runHook returns a tool rewrite in the host's format", async () => {
    const event = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash" });
    const input = { command: "printf fixture" };
    expect(await runHook(event, () => ({ action: "rewrite", input }), { host: "claude-code" })).toEqual({
      stdout: '{"hookSpecificOutput":{"hookEventName":"PreToolUse","updatedInput":{"command":"printf fixture"}}}\n',
      exitCode: 0,
    });
  });

  test("a handler that answers nothing stays silent", async () => {
    expect(await runHook(stopInput(), () => {})).toEqual({ stdout: "", exitCode: 0 });
  });

  test("waits for an async handler", async () => {
    const reply = await runHook(stopInput(), async (event) => {
      await Promise.resolve();
      return { context: `checked ${event.sessionId}` };
    });
    expect(reply).toEqual({ stdout: `{"systemMessage":"checked ${claudeTurn.session_id}"}\n`, exitCode: 0 });
  });

  test("the host option reaches the reply format", async () => {
    const stop = JSON.stringify({ hook_event_name: "AfterAgent" });
    const reply = await runHook(stop, () => ({ block: { reason: "fix it" } }), { host: "gemini-cli" });
    expect(reply).toEqual({ stdout: '{"decision":"deny","reason":"fix it"}\n', exitCode: 0 });
  });

  test("a block on a fresh stop goes through", async () => {
    const reply = await runHook(stopInput(), (event) => ({ block: { reason: `stop in ${event.cwd}` } }));
    expect(reply.stdout).toBe('{"decision":"block","reason":"stop in /home/user/app"}\n');
  });
});

describe("printHookConfig", () => {
  const parse = (host: Parameters<typeof printHookConfig>[0], options?: Parameters<typeof printHookConfig>[2]) =>
    JSON.parse(printHookConfig(host, "acme hook", options));
  const hook = { hooks: [{ type: "command", command: "acme hook", timeout: 60 }] };

  test("claude-code", () => {
    expect(parse("claude-code")).toEqual({
      hooks: { SessionStart: [hook], PostToolUse: [{ matcher: "Write|Edit|MultiEdit", ...hook }], Stop: [hook] },
    });
  });

  test("codex", () => {
    const codexHook = { hooks: [{ ...hook.hooks[0], commandWindows: "acme.cmd hook" }] };
    expect(parse("codex", { commandWindows: "acme.cmd hook" })).toEqual({
      hooks: { SessionStart: [codexHook], PostToolUse: [{ matcher: "^apply_patch$", ...codexHook }], Stop: [codexHook] },
    });
  });

  test("grok reads the Claude Code shape", () => {
    expect(parse("grok")).toEqual(parse("claude-code"));
  });

  test("cursor", () => {
    const entry = { command: "acme hook", timeout: 60 };
    expect(parse("cursor")).toEqual({
      version: 1,
      hooks: { sessionStart: [entry], afterFileEdit: [entry], stop: [entry] },
    });
  });

  test("a custom timeout stays in seconds, and in milliseconds for Gemini CLI", () => {
    expect(parse("claude-code", { timeout: 5 }).hooks.Stop[0].hooks[0].timeout).toBe(5);
    expect(parse("codex", { timeout: 5 }).hooks.PostToolUse[0].hooks[0].timeout).toBe(5);
    expect(parse("cursor", { timeout: 5 }).hooks.stop[0].timeout).toBe(5);
    expect(parse("gemini-cli", { timeout: 5 }).hooks.AfterAgent[0].hooks[0].timeout).toBe(5000);
  });

  test("an alias prints its host's config, and a host with no hooks throws", () => {
    expect(parse("gemini")).toEqual(parse("gemini-cli"));
    expect(parse("claude")).toEqual(parse("claude-code"));
    expect(() => parse("opencode")).toThrow('No hook format for host "opencode".');
  });

  test.each(["claude-code", "grok", "gemini-cli", "cursor"] as const)(
    "%s has no field for a Windows command, so it is left out",
    (host) => {
      const text = printHookConfig(host, "acme hook", { commandWindows: "acme.cmd hook" });
      expect(text).not.toContain("acme.cmd");
      expect(text).toBe(printHookConfig(host, "acme hook"));
    },
  );

  test("prints indented JSON that ends with one newline", () => {
    const text = printHookConfig("cursor", "acme hook");
    expect(text.startsWith('{\n  "version": 1,\n')).toBe(true);
    expect(text.endsWith("}\n")).toBe(true);
  });

  test("gemini counts timeouts in milliseconds", () => {
    const geminiHook = { hooks: [{ type: "command", command: "acme hook", timeout: 60000 }] };
    expect(parse("gemini-cli")).toEqual({
      hooks: {
        SessionStart: [geminiHook],
        AfterTool: [{ matcher: "write_file|replace", ...geminiHook }],
        AfterAgent: [geminiHook],
      },
    });
  });
});
