# hookreply

Write one hook for Claude Code, Codex, Cursor, Grok and Gemini CLI. hookreply reads each agent's JSON from stdin and formats your reply for that agent.

## Install

Use the [preview from #2](https://github.com/words-with-agents/hookreply/pull/2) while npm lists the 0.0.0 placeholder.

```sh
pnpm add https://pkg.pr.new/hookreply@cd694d5
```

Requires Node.js 22.12 or later. No runtime dependencies. Minor releases can break the API before 1.0.

## Use

Save this as `hook.mjs` in your project root to remind the agent to check types after editing a `.ts` or `.tsx` file.

```js
import { runHook } from "hookreply";

const reply = await runHook(process.stdin, ({ event, files }) => {
  if (event === "post-edit" && files.some((file) => file.endsWith(".ts") || file.endsWith(".tsx"))) {
    return { context: "Run pnpm typecheck before you finish." };
  }
});

process.stdout.write(reply.stdout);
if (reply.stderr) process.stderr.write(reply.stderr);
process.exitCode = reply.exitCode;
```

Try it with a Claude Code edit.

```sh
echo '{"hook_event_name":"PostToolUse","tool_name":"Edit","tool_input":{"file_path":"app.ts"}}' | node hook.mjs
```

```json
{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"Run pnpm typecheck before you finish."}}
```

To register the hook, merge the JSON from `printHookConfig("claude", 'node "$CLAUDE_PROJECT_DIR/hook.mjs"')` into `.claude/settings.json`. The command uses the project root even when the working directory is a subdirectory. For other agents, look up the file in `hookConfigPaths[host]`.

## Events and replies

`event` is `session-start`, `post-edit`, `stop` or `other`. Resolve relative paths in `files` against `cwd`. Pass `{ host }` as the third argument to `runHook` to skip host detection.

Return `{ context }` to share a note. On `stop`, return `{ block: { reason } }` to ask the agent to keep working. If `stopHookActive` is already set, `runHook` drops the second block to prevent a loop.

| Host | Context | Block on stop |
| --- | --- | --- |
| Claude Code (`claude`), Codex (`codex`), Grok (`grok`) | `hookSpecificOutput.additionalContext`, or `systemMessage` on stop | `decision: "block"` |
| Gemini CLI (`gemini`) | `hookSpecificOutput.additionalContext`, or `systemMessage` on stop | `decision: "deny"` |
| Cursor (`cursor`) | `additional_context` on session start only | `followup_message` |

`runHook` always returns exit code 0. If parsing or your handler throws, it leaves stdout empty and reports the error on stderr. Use `failOpen(message)` for your own errors.

For lower-level control, use `await readHookEvent(stream)` or `parseHookEvent(text)` for JSON already in memory. Both throw on malformed input. Call `renderHookReply(event.host, event, options)` to format the reply.

The [tests](./test/hookreply.test.ts) use events captured from Claude Code and Codex. Fixtures for Cursor, Grok and Gemini CLI come from their documentation.

## License

MIT
