<h1 align="center">Clickbrief</h1>

**Show the preview. Tap what should change. Leave with a prompt.**

You are at a client's with a running preview. They say "this bigger, that one I like, what does this mean?". Clickbrief puts a small bar over the preview: tap one or more objects, write the comment, and everything becomes one precise prompt for your coding agent, with the exact objects, page and window size.

<p align="center"><img src="docs/clickbrief.png" width="860" alt="Two objects selected on a preview, with the comment being written"></p>

*Italiano più sotto.*

## Start

You need Node.js 20 or later. Nothing is installed in your project and nothing in it changes.

```sh
npx github:nico33t/clickbrief http://localhost:3000
```

Open the address it prints. On the client's tablet or phone, on the same network:

```sh
npx github:nico33t/clickbrief http://localhost:3000 --lan
```

It also works with a preview that is already online: `npx github:nico33t/clickbrief https://preview.example.com`.

### As a Mac app

No terminal during the meeting: open Clickbrief, click the preview you want to show. It lists the ones running on your Mac, or takes an address. A switch shows a QR code for the client's tablet. The prompt is one button away.

For now you build it yourself, with Xcode installed (macOS 14 or later, Node.js 20 or later):

```sh
git clone https://github.com/nico33t/clickbrief && cd clickbrief
./macos/Scripts/build-app.sh
cp -R macos/build/Clickbrief.app /Applications/
```

Comments go to the project's `clickbrief` folder if it already has some for that address, otherwise to `~/Library/Application Support/Clickbrief`.

## In the meeting

1. **Look**: the preview works as usual. Hide the bar if you only want to show it.
2. **Comment**: tap an object, tap others to add them to the same comment, write. Mark it as *Change*, *Problem*, *Question* or *Keep*. Use the widen button when you caught a word and wanted the whole card.
3. A numbered pin stays on the object. The list lets you correct, complete or remove comments, also from a second device.
4. **Copy prompt**, and paste it into Claude Code, Cursor, Codex or whatever you use. Or tell the agent to read `clickbrief/prompt.md`: it is always up to date.

Shortcuts: `Alt+C` comment, `Alt+H` hide, `Cmd/Ctrl+Enter` save, `Esc` back.

## What the prompt looks like

```md
### 2. Change

> Show what time they come out of the oven instead.

Objects (window 1200 × 700):

- `div.order:nth-of-type(1) > span.state` (span, «Baking», 67 × 28 px)
  - current style: `font 13.5px/20.25px 600 ui-sans-serif; color rgb(29, 36, 32); …`
- `div.order:nth-of-type(3) > span.state` (span, «Baking», 67 × 28 px)
```

When the preview is a development build, component names (React, Vue) and source files (Vue, Svelte, React up to 18) are added if the framework exposes them.

## Options

| Option | Meaning |
| --- | --- |
| `--port <n>` | port to open, 4600 by default; `auto` takes the first free one |
| `--json` | for other programs: one line of JSON when ready, stops when the input closes |
| `--lan` | reachable from other devices on the network, only through a secret link |
| `--out <dir>` | where comments and prompt are kept, `./clickbrief` by default |
| `--lang en\|it` | language of the bar and the prompt, by default the computer's |

## How it works, and what to know

Clickbrief is a local proxy: pages pass through it, and each one gets a single script tag. No account, no server of ours, no tracking, no dependencies.

- Comments stay on your computer, in a folder that git ignores. What people type into the preview's fields is never read; the visible text of chosen objects is.
- While it runs, the preview's Content-Security-Policy is removed from the pages you see through it, because it would block the bar. Use it for previews, not as a way to publish a site.
- With `--lan`, whoever has the link can use the preview and read the comments, over plain HTTP. Use a network you trust. The link changes at every start.
- The preview's service worker is switched off too, so offline use and push messages cannot be tried through Clickbrief.
- Sites that require sign-in on another domain, or call their own absolute address, may not work fully through the proxy. Content inside frames cannot be picked.
- No screenshots yet: the prompt describes objects in words, selectors and styles.

Already writing code yourself and want an agent to listen live? [agent-comments](https://github.com/RatulMaharaj/agent-comments) takes that approach.

## Italiano

Sei dal cliente con l'anteprima aperta. Clickbrief ci mette sopra una piccola barra: tocchi uno o più oggetti, scrivi il commento, e tutto diventa un unico prompt preciso per il tuo agente di programmazione, con oggetti, pagina e misura della finestra.

```sh
npx github:nico33t/clickbrief http://localhost:3000 --lang it
npx github:nico33t/clickbrief http://localhost:3000 --lang it --lan   # anche da tablet e telefono
```

Su Mac c'è anche l'app, da compilare con `./macos/Scripts/build-app.sh`: la apri, clicchi l'anteprima accesa e sei pronto. Un interruttore mostra il codice QR per il tablet.

1. **Guarda**: l'anteprima funziona come sempre.
2. **Commenta**: tocca gli oggetti, scrivi, scegli *Modifica*, *Problema*, *Domanda* o *Da tenere*.
3. **Copia il prompt** e incollalo nell'agente, oppure fagli leggere `clickbrief/prompt.md`.

I commenti restano sul tuo computer. Con `--lan` chi ha il link può usare l'anteprima e leggere i commenti: usalo su una rete di cui ti fidi.

## Development

```sh
npm test
npm run demo   # a made-up product on http://localhost:4700
(cd macos && swift test)
```

## Licence

MIT, Nicola Tomassini. Icons: Hugeicons free set, MIT ([THIRD_PARTY.md](THIRD_PARTY.md)).
