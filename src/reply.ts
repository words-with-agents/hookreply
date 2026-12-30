import { hookFormats, hookHostOf } from "whohosts/hooks";
import type { HookAnswer, HookEvent, HookHost, HookReply } from "./types.ts";

type ReplyEvent = Pick<HookEvent, "event" | "name"> & Partial<Pick<HookEvent, "raw">>;

/**
 * Renders what a command answers into the stdout and exit code the host reads. The decision always
 * travels as JSON on stdout with exit 0: Claude Code reads exit 2 on `Stop` as a block, and a bug in
 * the hook command must not turn into one. Aliases such as `claude` and `gemini` work for `host`;
 * a host with no hooks throws.
 */
export function renderHookReply(
  host: HookHost | (string & {}),
  event: ReplyEvent,
  answer: HookAnswer = {},
): HookReply {
  const id = hookHostOf(host);
  if (answer.action) return renderAction(id, event, answer);
  const { context, block } = answer;
  if (block) return renderBlock(id, event, block.reason);
  if (context === undefined) return json(undefined);
  // A notice can reach the person without starting another round of work.
  if (event.event === "stop" && id !== "cursor") return json({ systemMessage: context });
  if (id === "claude-code" && event.name === "PreCompact") {
    // Claude treats stdout wrapped in braces as structured output.
    const text = context.trim();
    const prefix = text.startsWith("{") && text.endsWith("}") ? "Compaction instructions:\n" : "";
    return { stdout: `${prefix}${context}\n`, exitCode: 0 };
  }
  if (hookFormats[id].events.includes(event.name) && !contextEvents[id].includes(event.name)) {
    return unsupported(id, event.name, "context");
  }
  if (id === "cursor") return json({ additional_context: context });
  return specific(event.name, { additionalContext: context });
}

const contextEvents: Record<HookHost, readonly string[]> = {
  "claude-code": [
    "SessionStart",
    "UserPromptSubmit",
    "UserPromptExpansion",
    "PreToolUse",
    "PostToolUse",
    "PostToolUseFailure",
    "PostToolBatch",
    "SubagentStart",
    "SubagentStop",
    "PostModelSwitch",
  ],
  codex: ["SessionStart", "SubagentStart", "PreToolUse", "PostToolUse", "UserPromptSubmit"],
  cursor: ["sessionStart", "beforeSubmitPrompt", "preToolUse", "postToolUse", "postToolUseFailure"],
  grok: ["PreToolUse", "PostToolUse", "PostToolUseFailure", "SubagentStop", "SubagentEnd"],
  "gemini-cli": ["SessionStart", "BeforeAgent", "AfterTool"],
};

// These Codex output schemas reject a top-level decision.
const codexWithoutDecision = ["SessionStart", "SubagentStart", "Interrupt", "PreCompact", "PostCompact"];

const promptEvents: Record<HookHost, string> = {
  "claude-code": "UserPromptSubmit",
  codex: "UserPromptSubmit",
  cursor: "beforeSubmitPrompt",
  grok: "UserPromptSubmit",
  "gemini-cli": "BeforeAgent",
};

const preToolEvents: Record<HookHost, string> = {
  "claude-code": "PreToolUse",
  codex: "PreToolUse",
  cursor: "preToolUse",
  grok: "PreToolUse",
  "gemini-cli": "BeforeTool",
};

const stopEvents: Record<HookHost, string> = {
  "claude-code": "Stop",
  codex: "Stop",
  cursor: "stop",
  grok: "Stop",
  "gemini-cli": "AfterAgent",
};

function renderBlock(host: HookHost, { event, name, raw }: ReplyEvent, reason: string): HookReply {
  if (host === "cursor") {
    switch (name) {
      case "preToolUse":
      case "beforeShellExecution":
      case "beforeMCPExecution":
        return json({ permission: "deny", user_message: reason, agent_message: reason });
      case "beforeReadFile":
      case "beforeTabFileRead":
      case "subagentStart":
        return json({ permission: "deny", user_message: reason });
      case "beforeSubmitPrompt":
        return json({ continue: false, user_message: reason });
      case "subagentStop":
        if (raw?.status !== "completed" || typeof raw.loop_count !== "number") break;
        if (raw.loop_count > 0) {
          return failOpen(`${host} ${name} already ran a follow-up: ${reason}`);
        }
        return json({ followup_message: reason });
      case "stop":
        if (event === "stop") return json({ followup_message: reason });
    }
    return unsupported(host, name, "block");
  }

  if (name === "PreToolUse" && host !== "gemini-cli") {
    return specific(name, { permissionDecision: "deny", permissionDecisionReason: reason });
  }
  if (name === "PermissionRequest" && (host === "claude-code" || host === "codex")) {
    return specific(name, { decision: { behavior: "deny", message: reason } });
  }
  if (host === "codex" && codexWithoutDecision.includes(name)) {
    return unsupported(host, name, "block");
  }
  return json({ decision: host === "gemini-cli" ? "deny" : "block", reason });
}

function renderAction(
  host: HookHost,
  { event, name }: ReplyEvent,
  answer: Extract<HookAnswer, { action: string }>,
): HookReply {
  if (answer.action === "stop") {
    if (name === promptEvents[host] && host === "cursor") {
      return json({ continue: false, user_message: answer.reason });
    }
    const toolEvent =
      (host === "grok" && ["PreToolUse", "PostToolUse", "PostToolUseFailure"].includes(name)) ||
      (host === "gemini-cli" && ["BeforeTool", "AfterTool"].includes(name));
    const finishing = event === "stop" && name === stopEvents[host];
    if (host !== "cursor" && (finishing || name === promptEvents[host] || toolEvent)) {
      return json({ continue: false, stopReason: answer.reason });
    }
  } else if (name === preToolEvents[host]) {
    if (answer.action === "rewrite") {
      if (host === "cursor") return json({ updated_input: answer.input });
      if (host === "gemini-cli") return json({ hookSpecificOutput: { tool_input: answer.input } });
      if (host === "codex") return specific(name, { permissionDecision: "allow", updatedInput: answer.input });
      return specific(name, { updatedInput: answer.input });
    }
    if (host === "claude-code" || host === "grok") {
      return specific(name, { permissionDecision: "ask", permissionDecisionReason: answer.reason });
    }
  }
  return unsupported(host, name, answer.action);
}

function specific(name: string, fields: Record<string, unknown>): HookReply {
  return json({ hookSpecificOutput: { hookEventName: name, ...fields } });
}

function unsupported(host: HookHost, name: string, answer: string): HookReply {
  return failOpen(`${host} ${name} does not support ${answer}.`);
}

function json(output: unknown): HookReply {
  return { stdout: output === undefined ? "" : `${JSON.stringify(output)}\n`, exitCode: 0 };
}

/** The reply for a command that failed or was misused: the host carries on, and the person sees why on stderr. */
export function failOpen(message: string): HookReply {
  return { stdout: "", exitCode: 0, stderr: `hookreply: ${message}\n` };
}
