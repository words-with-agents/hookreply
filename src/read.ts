import type { HookEvent, HookEventKind, HookHost } from "./types.ts";

export interface ReadHookEventOptions {
  /** Skips detection when the command already knows its host, for instance from a `--host` flag. */
  host?: HookHost;
}

/** Reads a hook event from stdin text or a stream, such as `process.stdin`. Throws on input that is not a hook event. */
export async function readHookEvent(
  stdin: string | AsyncIterable<string | Uint8Array>,
  options: ReadHookEventOptions = {},
): Promise<HookEvent> {
  const text = typeof stdin === "string" ? stdin : await collect(stdin);
  return parseHookEvent(text, options);
}

/** Parses a complete hook event synchronously when the caller already has the JSON text. */
export function parseHookEvent(text: string, options: ReadHookEventOptions = {}): HookEvent {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("A hook event must be JSON on stdin.");
  }
  if (!isRecord(payload)) throw new Error("A hook event must be a JSON object.");
  const host = options.host ?? detectHost(payload);
  const parts = parsers[host](payload);
  return {
    host,
    event: parts.event,
    name: parts.name,
    sessionId: parts.sessionId,
    cwd: parts.cwd,
    files: parts.files ?? [],
    stopHookActive: parts.stopHookActive ?? false,
    raw: payload,
  };
}

async function collect(stream: AsyncIterable<string | Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of stream) {
    text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

const cursorEvents = new Set([
  "sessionStart",
  "sessionEnd",
  "afterFileEdit",
  "stop",
  "preToolUse",
  "postToolUse",
  "beforeSubmitPrompt",
]);
const geminiEvents = new Set([
  "BeforeTool",
  "AfterTool",
  "BeforeAgent",
  "AfterAgent",
  "BeforeModel",
  "AfterModel",
  "BeforeToolSelection",
]);

/**
 * Hosts share event names, so the shape decides: Cursor names events in camelCase, Grok adds camelCase
 * fields beside the Claude ones, Gemini has its own tool events, and Codex sends `turn_id` or a null
 * `transcript_path` where Claude Code sends a path.
 */
export function detectHost(payload: Record<string, unknown>): HookHost {
  const name = str(payload, "hook_event_name") ?? str(payload, "hookEventName") ?? "";
  if (cursorEvents.has(name) || "conversation_id" in payload) return "cursor";
  if ("sessionId" in payload || "hookEventName" in payload) return "grok";
  if (geminiEvents.has(name)) return "gemini";
  if (
    "turn_id" in payload ||
    payload.transcript_path === null ||
    typeof payload.model === "string" ||
    str(payload, "tool_name") === "apply_patch"
  ) {
    return "codex";
  }
  if (typeof payload.timestamp === "string" && !("prompt_id" in payload)) return "gemini";
  return "claude";
}

interface Parts {
  event: HookEventKind;
  name: string;
  sessionId: string;
  cwd?: string;
  files?: string[];
  stopHookActive?: boolean;
}

const claudeEditTools = new Set(["Write", "Edit", "MultiEdit"]);
// Grok maps Claude's Edit, Write and MultiEdit to `search_replace`; the others are its other file tools.
const grokEditTools = new Set([...claudeEditTools, "search_replace", "write_file", "edit_file"]);
const geminiEditTools = new Set(["write_file", "replace"]);

const parsers: Record<HookHost, (payload: Record<string, unknown>) => Parts> = {
  claude: (payload) => claudeLike(payload, (tool, input) => editedFile(claudeEditTools, tool, input)),
  codex: (payload) =>
    claudeLike(payload, (tool, input) =>
      tool === "apply_patch" ? patchedFiles(str(input, "command") ?? "") : [],
    ),
  gemini: (payload) =>
    claudeLike(payload, (tool, input) => editedFile(geminiEditTools, tool, input), {
      edit: "AfterTool",
      stop: "AfterAgent",
    }),
  grok: (payload) => {
    const name = str(payload, "hook_event_name") ?? "";
    const input = isRecord(payload.toolInput) ? payload.toolInput : {};
    const files = editedFile(grokEditTools, str(payload, "toolName"), input, [
      "file_path",
      "filePath",
      "path",
      "target_file",
    ]);
    return {
      event: name === "PostToolUse" && files.length ? "post-edit" : kindOf(name, "Stop"),
      name,
      sessionId: str(payload, "sessionId") ?? str(payload, "session_id") ?? "",
      cwd: str(payload, "cwd") ?? str(payload, "workspaceRoot"),
      files: name === "PostToolUse" ? files : [],
      stopHookActive: payload.stopHookActive === true || payload.stop_hook_active === true,
    };
  },
  cursor: (payload) => {
    const name = str(payload, "hook_event_name") ?? "";
    const roots = Array.isArray(payload.workspace_roots) ? payload.workspace_roots : [];
    const file = str(payload, "file_path");
    const loops = typeof payload.loop_count === "number" ? payload.loop_count : 0;
    // A stop that is not `completed` (aborted, errored) must not be answered with a follow-up message.
    const stops = name === "stop" && (payload.status === undefined || payload.status === "completed");
    return {
      event:
        name === "afterFileEdit" && file
          ? "post-edit"
          : name === "sessionStart"
            ? "session-start"
            : stops
              ? "stop"
              : "other",
      name,
      sessionId: str(payload, "conversation_id") ?? str(payload, "session_id") ?? "",
      cwd: typeof roots[0] === "string" ? roots[0] : undefined,
      files: name === "afterFileEdit" && file ? [file] : [],
      stopHookActive: loops > 0,
    };
  },
};

/** The shape Claude Code, Codex and Gemini CLI share: snake_case fields, PascalCase event names. */
function claudeLike(
  payload: Record<string, unknown>,
  filesOf: (tool: string | undefined, input: Record<string, unknown>) => string[],
  names: { edit: string; stop: string } = { edit: "PostToolUse", stop: "Stop" },
): Parts {
  const name = str(payload, "hook_event_name") ?? "";
  const input = isRecord(payload.tool_input) ? payload.tool_input : {};
  const files = name === names.edit ? filesOf(str(payload, "tool_name"), input) : [];
  return {
    event: files.length ? "post-edit" : kindOf(name, names.stop),
    name,
    sessionId: str(payload, "session_id") ?? "",
    cwd: str(payload, "cwd"),
    files,
    stopHookActive: payload.stop_hook_active === true,
  };
}

// SubagentStop is deliberately `other`: blocking a read-only subagent on the parent's findings would trap it.
function kindOf(name: string, stopName: string): HookEventKind {
  if (name === "SessionStart") return "session-start";
  if (name === stopName) return "stop";
  return "other";
}

function editedFile(
  tools: Set<string>,
  tool: string | undefined,
  input: Record<string, unknown>,
  keys: string[] = ["file_path"],
): string[] {
  if (!tool || !tools.has(tool)) return [];
  for (const key of keys) {
    const file = str(input, key);
    if (file) return [file];
  }
  return [];
}

/** Files an `apply_patch` envelope adds, updates or moves to. Deleted files have nothing left to read. */
function patchedFiles(patch: string): string[] {
  const files = new Set<string>();
  for (const line of patch.split(/\r?\n/)) {
    const match = /^\*\*\* (?:Add File|Update File|Move to): (.+)$/.exec(line);
    if (match?.[1]) files.add(match[1].trim());
  }
  return [...files];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}
