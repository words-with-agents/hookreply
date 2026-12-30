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

const reply = await runHook(process.stdin, ({ host, name, event, files }) => {
  const canAddContext = host !== "cursor" || name === "postToolUse";
  if (canAddContext && event === "post-edit" && files.some((file) => file.endsWith(".ts") || file.endsWith(".tsx"))) {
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

Return nothing to keep the host's normal behavior. Return `{ block: { reason } }` to refuse a pending action, report a completed action or ask the agent to keep working. If you also return `context`, the block takes precedence. The host decides how the reason is used.

| Event | Block | Context |
| --- | --- | --- |
| Claude Code, Codex and Grok `PreToolUse` | `permissionDecision` | `additionalContext` |
| Claude Code and Codex `PermissionRequest` | `decision.behavior` | Unsupported |
| Claude Code `PreCompact` | `decision` | Compaction instructions on stdout |
| Codex `PreCompact` and `PostCompact` | Unsupported | Unsupported |
| Gemini CLI `AfterTool` | `decision` replaces the model's tool result with the reason | `additionalContext` |
| Cursor `beforeSubmitPrompt` | `continue` | `additional_context` |
| Cursor `preToolUse` | `permission` | `additional_context` |
| Cursor `postToolUse` | Unsupported | `additional_context` |
| Cursor completed `stop` | `followup_message` | Unsupported |
| Cursor `afterFileEdit`, `afterTabFileEdit` | Unsupported | Unsupported |

On a normalized `stop` event, `context` is a notice that lets the turn end. If a block already kept the agent working, `runHook` uses that notice or, on Cursor, puts the reason on stderr. Unsupported replies return a diagnostic. When calling `renderHookReply` directly, write `reply.stderr` to see it.

### Rewrite, ask and stop

Return `{ action: "rewrite", input }` on the pre-tool event to send updated arguments. Codex requires an allow decision with the rewrite. Gemini CLI merges the supplied fields into the original arguments. Cursor applies rewrites in the individual tool handlers.

Return `{ action: "ask", reason }` on `PreToolUse` to request approval in Claude Code or Grok. Return `{ action: "stop", reason }` on prompt submission in any host or at the end of a turn in Claude Code, Codex, Grok and Gemini CLI. Grok and Gemini CLI also accept it on their tool events when they own the tool runtime. Unsupported combinations return a diagnostic.

## Errors and lower-level functions

`runHook` returns `exitCode: 0`. Parse or handler errors populate `stderr` and leave `stdout` empty. Use `failOpen(message)` for your errors.

`parseHookEvent(text)` throws and `await readHookEvent(stream)` rejects on malformed or non-object JSON. `renderHookReply(event.host, event, options)` formats replies without checking `stopHookActive`.

The [tests](./test/hookreply.test.ts) use captured Claude/Codex events and Cursor/Grok/Gemini doc fixtures.

## License

MIT
