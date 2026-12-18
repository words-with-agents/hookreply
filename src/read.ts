import { readHookPayload } from "whohosts/hooks";
import type { HookEvent, HookHost } from "./types.ts";

export interface ReadHookEventOptions {
  /** Skips detection when the command already knows its host, for instance from a `--host` flag. Aliases such as `claude` work. */
  host?: HookHost | (string & {});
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
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new Error("A hook event must be a JSON object.");
  }
  const record = payload as Record<string, unknown>;
  return { ...readHookPayload(record, options.host), raw: record };
}

async function collect(stream: AsyncIterable<string | Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of stream) {
    text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
