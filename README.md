# hookreply

hookreply lets a CLI answer coding-agent hooks. It reads the event a host sends on stdin into one shape, renders your reply in the format that host expects, and prints the config that registers your command. Linters, test runners and formatters can then run after an agent's edit or before it stops, on Claude Code, Codex, Cursor, Grok and Gemini CLI, without a branch per host.

It was extracted from the hook command of [vite-doctor](https://github.com/words-with-agents/vite-doctor). It has no dependencies and requires Node 22.12 or later. It is at 0.x, so minor versions can break the API.

## Install

```sh
pnpm add hookreply
```

## Use

A command that runs your linter after every edit and keeps the agent working when it fails:

```ts
#!/usr/bin/env node
import { runHook } from "hookreply";
import { execFileSync } from "node:child_process";
import { testsPass } from "./tests.ts"; // your own check

const reply = await runHook(process.stdin, (event) => {
  if (event.event === "post-edit") {
    try {
      execFileSync("eslint", event.files, { cwd: event.cwd, encoding: "utf8" });
    } catch (error) {
      return { context: `eslint found problems:\n${(error as { stdout?: string }).stdout}` };
    }
  }
  if (event.event === "stop" && !(await testsPass())) return { block: { reason: "The tests fail. Fix them first." } };
});

if (reply.stdout) process.stdout.write(reply.stdout);
if (reply.stderr) process.stderr.write(reply.stderr);
process.exitCode = reply.exitCode;
```

Register it with `printHookConfig`, and write the output where `hookConfigPaths[host]` says:

```ts
import { hookConfigPaths, printHookConfig } from "hookreply";

printHookConfig("claude", "acme hook"); // .claude/settings.json
```

The pieces are also exported on their own:

```ts
import { readHookEvent, renderHookReply, failOpen } from "hookreply";

const event = await readHookEvent(process.stdin); // { host, event, name, sessionId, cwd, files, stopHookActive, raw }
const reply = renderHookReply(event.host, event, { context: "1 problem" }); // { stdout, exitCode }
```

For JSON text already in memory, use `parseHookEvent(text, options)` to get the same event synchronously. Both readers throw on malformed input.

`event.event` is `session-start`, `post-edit`, `stop` or `other`. `files` are named as the host named them, so resolve relative ones against `cwd`. `readHookEvent` detects the host from the payload; pass `{ host }` to skip that.

### Replies

`context` is text for the agent that does not block it. `block: { reason }` keeps the agent working with `reason` as its next instruction, and only `stop` events honour it on every host.

| Host   | `context`                                                    | `block` on stop                |
| ------ | ------------------------------------------------------------ | ------------------------------ |
| Claude Code, Codex, Grok | `hookSpecificOutput.additionalContext` (a `systemMessage` on stop) | `{"decision":"block","reason"}` |
| Gemini CLI | `hookSpecificOutput.additionalContext` (a `systemMessage` on stop) | `{"decision":"deny","reason"}` |
| Cursor | `additional_context` on session start, nothing elsewhere     | `{"followup_message"}`         |

### Fail open

A hook command's bug must not stop the agent. Claude Code treats exit 2 on `Stop` as a block, so hookreply never renders an exit code other than 0: the decision travels as JSON on stdout. `runHook` answers input that is not a hook event, or a handler that throws, with empty stdout, exit 0 and a note on stderr (`failOpen(message)` does the same for your own usage errors). It also turns a `block` into a warning when the host reports that a block already kept the agent working this turn (`stopHookActive`), so a check that cannot pass cannot loop.

## Hosts

| Host                              | Events                                         | Status                                                                                  |
| --------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| Claude Code (`claude`)            | SessionStart, PostToolUse (Write, Edit, MultiEdit), Stop | Captured from Claude Code 2.1.336 (`claude -p`)                              |
| Codex (`codex`)                   | SessionStart, PostToolUse (`apply_patch`), Stop | Captured from Codex CLI 0.173.0 (`codex exec`)                                          |
| Cursor (`cursor-agent`)           | sessionStart, afterFileEdit, stop              | Docs-derived: `cursor-agent` 2026.11.22 needs a login that was not available            |
| Grok (`grok`)                     | SessionStart, PostToolUse (`search_replace`, `write_file`, `edit_file`), Stop | Docs-derived from Grok's user guide: the hook ran no session because the account's usage balance was exhausted (HTTP 402) |
| Gemini CLI (`gemini`)             | SessionStart, AfterTool (`write_file`, `replace`), AfterAgent | Docs-derived: not installed here                                          |

Captured means a golden test in `test/hookreply.test.ts` holds a payload the real CLI sent to a hook that saved stdin. Docs-derived means the payload and reply shapes come from the host's documentation, and the tests pin your reading of it, not the host's behaviour. If a docs-derived host sends something else, please open an issue with the payload.

Notes on specific hosts:

- Cursor has no output channel after `afterFileEdit`, so a `context` there renders as empty stdout. A `stop` whose `status` is not `completed` is an `other` event, so an aborted turn is never answered with a follow-up message. `stopHookActive` is true when `loop_count` is above 0.
- Grok's file tool names are not all documented; unknown tools read as `other` rather than guessing a file.
- Gemini CLI counts hook timeouts in milliseconds, so `printHookConfig` converts the seconds you pass.

## License

MIT
