# hookreply

Write one hook for Claude Code, Codex, Cursor, Grok and Gemini CLI.

- A hook reads host JSON on stdin and replies.
- Your host registers and runs it.

Requires Node.js 22.12+ with no runtime dependencies. Pre-1.0 minor releases can break the API.

## Test a hook

Start an npm project with `{}` in `package.json`.

1. Install `hookreply`.

```sh
npm install hookreply
```

2. Save this event handler as `hook.mjs` in the project root.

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

3. Pipe a synthetic edit suggesting only a typecheck.

```sh
echo '{"hook_event_name":"PostToolUse","tool_name":"Edit","tool_input":{"file_path":"app.ts"}}' | node hook.mjs
```

4. Check the reply.

```json [Output]
{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"Run pnpm typecheck before you finish."}}
```

Next: [Register](#register-the-hook) for settings, or [Events](#events-and-replies) for formats.

```text
Run only the local hook.mjs example in https://github.com/words-with-agents/hookreply#readme with the synthetic edit payload and show its JSON output without editing settings.
```

## Register the hook

`printHookConfig` only returns text to merge into `.claude/settings.json` or `hookConfigPaths[host]`.

```sh
node --input-type=module <<'JS'
import { printHookConfig } from "hookreply";
process.stdout.write(printHookConfig("claude", 'node "$CLAUDE_PROJECT_DIR/hook.mjs"'));
JS
```

The shell expands `$CLAUDE_PROJECT_DIR` from subdirectories. `hookreply` reads no environment variables.

`timeout` defaults to `60`s (`60000`ms Gemini). Only Codex uses nonempty `commandWindows`. Claude and Grok register `SessionStart`, `Stop` and `PostToolUse` (`Write|Edit|MultiEdit`). Grok also parses `search_replace`, `write_file` and `edit_file`.

## Events and replies

`event` is `session-start`, `post-edit`, `stop` or `other`. Resolve relative `files` against `cwd` when supplied. Skip detection with `{ host }` as `runHook`'s third argument.

Return `{ context }` where supported, or `{ block: { reason } }` on `stop` to continue. When `stopHookActive` marks a prior block, `runHook` sends `context` or `reason` as context.

| Host | Context | Stop block (`reason`) |
| --- | --- | --- |
| `claude`, `codex`, `grok` | `hookSpecificOutput.additionalContext`, or non-continuing `systemMessage` on stop | `decision: "block"` |
| `gemini` | Same | `decision: "deny"` |
| `cursor` | `additional_context` on `session-start` only (empty on `post-edit` and repeats) | `followup_message` |

## Errors and lower-level functions

`runHook` always exits `0`, writing parse or handler errors to `stderr` with empty `stdout`. Use `failOpen(message)` for your errors.

`parseHookEvent(text)` throws and `await readHookEvent(stream)` rejects on malformed or non-object JSON. `renderHookReply(event.host, event, options)` formats replies and skips `stopHookActive`.

The [tests](./test/hookreply.test.ts) use captured Claude and Codex events, and Cursor, Grok and Gemini doc fixtures.

## License

MIT
