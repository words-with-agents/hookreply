# hookreply documentation

A hook author wants a reply they can inspect without running an agent. That week they register it and adapt the same handler to other hosts.

Site total: at most 292 words of prose and tables

| Page | Kind | Title | Budget | Table words | Holds |
| --- | --- | --- | ---: | ---: | --- |
| `README.md` | entry | hookreply | 259 | 31 | Use “Test a hook” as the first working example. Follow it with the tasks and reference below. |

## Sections in reading order

The budget counts prose. The table column estimates the words in tables. Code and its output count separately. Start with one working example, show the result and link to the next tasks. Keep the requirements for each task beside its first step.

| Section | Kind | Prose | Tables | Holds |
| --- | --- | ---: | ---: | --- |
| hookreply | entry | 42 | 0 | Hook, host, JSON in and reply out, Node 22.12+, no dependencies, minor release risk. |
| Test a hook | quick start | 47 | 0 | Define the handler and event. Link to registration and replies. |
| Register the hook | guide | 56 | 0 | Generate settings, paths, timeout units and Codex Windows option. Keep parser support distinct from the generated matcher. |
| Events and replies | reference | 50 | 31 | Event names, paths, host override, context and blocking. Three host rows. Cursor accepts context only on start. Gemini denies on stop. |
| Errors and lower-level functions | reference | 62 | 0 | Empty stdout, stderr, exit 0, `failOpen`, throwing parsers and renderer. Retain the tests link and fixture provenance. |
| License | reference | 2 | 0 | MIT. |

Leave detection internals, type declarations and repetitive parser errors out. Keep host limitations with the relevant event and reply.
