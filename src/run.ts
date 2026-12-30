import { readHookEvent, type ReadHookEventOptions } from "./read.ts";
import { failOpen, renderHookReply } from "./reply.ts";
import type { HookEvent, HookReply, HookReplyOptions } from "./types.ts";

/**
 * Reads the event, asks `handle` what to answer, and renders it. Never blocks by accident: input that
 * is not a hook event, or a handler that throws, answers with exit 0 and a note on stderr, and a block
 * is dropped to a warning when the host says one already kept the agent working.
 */
export async function runHook(
  stdin: string | AsyncIterable<string | Uint8Array>,
  handle: (event: HookEvent) => HookReplyOptions | void | Promise<HookReplyOptions | void>,
  options: ReadHookEventOptions = {},
): Promise<HookReply> {
  try {
    const event = await readHookEvent(stdin, options);
    const answer = (await handle(event)) ?? {};
    // Claude also resumes a stopped subagent when given additionalContext.
    if (event.host === "claude-code" && event.name === "SubagentStop" && event.stopHookActive) {
      return renderHookReply(event.host, { ...event, event: "stop" }, { context: answer.context ?? answer.block?.reason });
    }
    if (answer.block && event.stopHookActive && event.event === "stop") {
      if (event.host === "cursor") {
        return failOpen(`${event.host} ${event.name} already ran a follow-up: ${answer.block.reason}`);
      }
      return renderHookReply(event.host, event, { context: answer.context ?? answer.block.reason });
    }
    return renderHookReply(event.host, event, answer);
  } catch (error) {
    return failOpen(error instanceof Error ? error.message : String(error));
  }
}
