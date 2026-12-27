# ctxbite

**Who ate my context?** Drop a Codex or Claude Code session into one offline HTML file. See which commands returned the most text, which outputs came back twice, and what a smaller output limit would change.

[简体中文](README.zh-CN.md) · [Quick start](#quick-start) · [What the numbers mean](#what-the-numbers-mean) · [MIT](LICENSE)

**[Try the live demo](https://stevenshen-code.github.io/ctxbite/)** · [Download the offline app](https://github.com/StevenShen-code/ctxbite/releases/download/v1.0.0/ctxbite.html) · [Release notes](https://github.com/StevenShen-code/ctxbite/releases/tag/v1.0.0)

[![Synthetic Codex example. Tool results account for 81% of tracked text. A git diff returned 48 KiB.](assets/demo.svg)](https://stevenshen-code.github.io/ctxbite/)

## Quick start

**Browser** — [Open the demo](https://stevenshen-code.github.io/ctxbite/) and move the cap from 8 to 16 KiB. In the built-in example the reduction changes from 80 to 48 KiB. Choose **Exact repeats** to spot a duplicate file read. No log is needed to try it.

For private logs, [download the standalone HTML](https://github.com/StevenShen-code/ctxbite/releases/download/v1.0.0/ctxbite.html), open it offline and drop one UTF-8 `.jsonl` file. Expand a row for a short local excerpt. Both versions process the file locally.

**Terminal** — From a copy of this repository, with Node.js 20 or later, run any of these commands. No dependency installation is needed.

```sh
node bin/ctxbite.cjs --demo
node bin/ctxbite.cjs --latest codex
node bin/ctxbite.cjs --latest claude --cap 16
node bin/ctxbite.cjs session.jsonl --svg > report.svg
node bin/ctxbite.cjs session.jsonl --json --fail-over 64
```

| Client | Typical location | Override for `--latest` |
| --- | --- | --- |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` | `CODEX_HOME` |
| Claude Code | `~/.claude/projects/<project>/<session>.jsonl` | `CLAUDE_CONFIG_DIR` |

Windows users can replace `~` with `%USERPROFILE%` in File Explorer. The browser only reads the file you select. The CLI looks for the newest modified `.jsonl` across the chosen client's session directory **only** with `--latest`. It skips symlinks and `subagents` directories. Pass a file explicitly for a specific project or use `-` for stdin.

## Turn one finding into a smaller request

In the example, **L10** is a 48 KiB `git diff`. Start with `git diff --stat`, then inspect the relevant path. **L15** repeats the 12 KiB result from L8. Check whether the file changed before reading it again.

An 8 KiB ceiling would remove **80 KiB** from five results in this example. Drag the slider to compare limits. Check the affected rows before adopting a cap. A truncated error message can hide the root cause.

| CLI option | Behavior |
| --- | --- |
| `--cap N` | Simulate a limit of N KiB per result. Default 8. No log changes. |
| `--fail-over N` | Exit 2 when a recorded result exceeds N KiB. Equality passes. |
| `--json` | Emit a structured report with ranked result sizes and original line numbers. |
| `--svg` | Write a 1200 × 630 share card to stdout. |
| `--demo` | Try the built-in synthetic session without opening your own logs. |

Thresholds are whole KiB from 1 to 8192. Exit 1 signals bad input, a file error, or an incomplete threshold check. Normal reports flag malformed and oversized lines. Use UTF-8 redirection in your shell for exported files.

## What the numbers mean

- **Tracked text** is the UTF-8 byte count of recognized messages, tool arguments and returned text across a single log. The denominator includes history before compaction. Images, hidden reasoning, event envelopes and unsupported records are excluded. A tool's own textual headers can remain in its result. A large log can represent several branches or context windows.
- **Tool results** are matched to calls by ID. Shell commands use a fixed list of names. Unknown calls use generic labels. Missing calls still contribute to the totals.
- **Repeats** use the SHA-256 digest of the extracted text. Headers, whitespace and line endings matter. The first copy is kept as a reference. Browsers without Web Crypto disable this metric.
- **Simulated reduction** sums `max(0, resultBytes − capBytes)` over recorded results. Repeat counts are separate and can overlap this reduction.
- **Reported tokens** come from the last Codex cumulative usage snapshot, or the last usage record for each Claude assistant message ID summed across the file. Input includes cached tokens. These optional fields can be incomplete. Byte shares cannot recover a live context window, a per-command token bill or financial savings.

### Privacy and limits

The standalone page has no external assets or network calls. The parser reads chunks and skips individual lines over 8 MiB. Browser previews retain up to 480 characters per field within a shared budget of approximately two million characters. Use the original line numbers for longer excerpts. Click **Reset to demo** to discard the report from the page.

Raw logs can contain credentials, proprietary code and personal information. **Never attach a real session to an issue.** Use a small fabricated example. JSON, SVG and copied summaries exclude filenames, command arguments and excerpts, but may reveal tool categories, line numbers, volumes or usage. Review before sharing.

## Development

```sh
npm run build
npm test
```

The parser in [src/core.js](src/core.js) is shared by the browser and CLI. Edit `src/`, rebuild, and commit the generated HTML and demo card. Tests exercise parsing, usage accounting, report privacy and CLI exit codes. Contributions with small synthetic fixtures for new log shapes are welcome.

If ctxbite found a noisy tool in your workflow, a GitHub star helps other developers find it.
