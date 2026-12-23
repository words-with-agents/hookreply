# hookreply

Write one hook for Claude Code, Codex, Cursor, Grok and Gemini CLI.

- A hook reads host JSON on stdin and replies.
- Your host registers and runs it.

Requires Node.js 22.12+ with no runtime dependencies. Pre-1.0 minor releases can break the API.

## Test a hook

Start with `{}` in `package.json`.

1. Install.

```sh
npm install hookreply
```

2. Save this event handler as project-root `hook.mjs`.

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

3. Simulate a Claude edit.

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

`printHookConfig` only returns text to merge into `.claude/settings.json` or `hookConfigPaths[host]`. Hosts use the `skills` CLI ids: `claude-code`, `codex`, `cursor`, `grok` and `gemini-cli`.

```sh
node --input-type=module <<'JS'
import { printHookConfig } from "hookreply";
process.stdout.write(printHookConfig("claude-code", 'node "$CLAUDE_PROJECT_DIR/hook.mjs"'));
JS
```

Claude must set `$CLAUDE_PROJECT_DIR` for subdirectories. POSIX shells expand it. `hookreply` reads no environment variables.

Pass `{ timeout, commandWindows }` third (`timeout` in seconds, default `60`, Gemini emits `60000` ms). Only Codex uses nonempty `commandWindows`. Claude/Grok register `SessionStart`, `Stop`, `PostToolUse` (`Write|Edit|MultiEdit`). For `hook_event_name: "PostToolUse"`, `hookreply` also parses Grok `toolName` `search_replace`, `write_file`, `edit_file` with `toolInput` paths.

## Events and replies

`event` is `session-start`, `post-edit`, `stop` or `other`. Resolve relative `files` against `cwd` when supplied. Skip detection with `{ host }` as `runHook`'s third argument. `claude` and `gemini` work as aliases wherever a host is passed, and a host with no hooks throws.

Return `{ context }` where supported, or `{ block: { reason } }` on `stop` to continue. On `stop` with `stopHookActive`, `runHook` drops `block` (no loop) and uses `context` or `reason`.

| Host | Context | Stop block (`reason`) |
| --- | --- | --- |
| `claude-code`, `codex`, `grok` | `hookSpecificOutput.additionalContext`, or non-continuing `systemMessage` on stop | `decision: "block"` |
| `gemini-cli` | Same | `decision: "deny"` |
| `cursor` | `additional_context` on `session-start` only (empty on `post-edit`, `stop`) | `followup_message` |

## Errors and lower-level functions

`runHook` returns `exitCode: 0`. Parse or handler errors populate `stderr` and leave `stdout` empty. Use `failOpen(message)` for your errors.

`parseHookEvent(text)` throws and `await readHookEvent(stream)` rejects on malformed or non-object JSON. `renderHookReply(event.host, event, options)` formats replies without checking `stopHookActive`.

The [tests](./test/hookreply.test.ts) use captured Claude/Codex events and Cursor/Grok/Gemini doc fixtures.

## License

MIT
