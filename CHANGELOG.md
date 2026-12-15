# Changelog

## 0.3.1 | 2026-12-15

Security, for the connection with agents.

- Only an agent on this computer can take comments and answer them: it needs a token that the previewed page cannot read.
- The agent checks that Clickbrief itself answers before showing it the key or believing a comment.
- A comment changed from another device always waits for a new go-ahead, also when it was already done.

## 0.3.0 | 2026-12-15

Comments reach the coding agent by themselves.

- MCP server, `clickbrief mcp`: the agent gets each comment a few seconds after it is saved, works on it, and its answer appears on the page. No prompt to copy.
- Mac app: one button connects Claude Code. From its menu you can disconnect it, or copy the settings for other agents.
- For agents without MCP: `clickbrief wait`, `reply` and `list`.
- The bar shows when an agent is listening or working. Each comment shows its state, what was changed, or a question to answer.
- When the work is finished the page reloads by itself, unless something is being written or a dialog is open: then a button does it.
- Comments written on another device wait until the person at the computer sends them to the agent.

## 0.2.1 | 2026-12-15

- Fixed: in Safari the bar was missing on previews that install a service worker, because Safari asks for those pages in a different way.
- The preview's service worker is switched off while Clickbrief is in front of it. Before, it could stay active and answer for the next preview opened on the same port.

## 0.2.0 | 2026-12-15

- New Mac app, in `macos/`: it finds the previews running on the Mac, opens the chosen one with the comment bar, shows the comments as they arrive and copies the prompt. A switch makes it reachable from a tablet, with a QR code.
- The command line has `--port auto` and `--json`, for programs that start Clickbrief.
- With `--lan`, home and office addresses are listed before VPN ones.

## 0.1.1 | 2026-12-15

Security. Use this version instead of 0.1.0.

- A crafted link such as `http://localhost:4600//other.site/` could make the proxy load another site as if it were the preview, and send it the preview's cookies. Requests now always stay on the preview.
- A comment sent to the server by hand could carry a `javascript:` or external address as its page. Only paths of the preview are accepted, and the bar checks again before opening one.
- Unusual line breaks could take text out of its quote in the prompt. Every line of a comment is now quoted, and object names stay on one line.

## 0.1.0 | 2026-12-15

First version.

- Local proxy that puts a comment bar over any running preview, with nothing to install in the project.
- One comment on one or more objects, by mouse or touch, also inside modal dialogs.
- Change, problem, question, keep. Numbered pins, list, edit, done, remove with undo.
- One prompt with selector, text, size, style and, when available, component and source file; copied, downloaded or read from `clickbrief/prompt.md`.
- Tablets and phones on the same network through a secret link.
- English and Italian.
