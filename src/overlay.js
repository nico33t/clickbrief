// The layer drawn over the preview. Everything lives in one shadow root, so neither side can restyle the other.
import { ICONS } from './icons.js';

const me = document.querySelector('script[src$="/__clickbrief/overlay.js"]');

function start() {
  const IT = (me?.dataset.lang || navigator.language).startsWith('it');
  const T = IT ? {
    look: 'Guarda', comment: 'Commenta', list: 'Commenti', copy: 'Copia il prompt', hide: 'Nascondi', show: 'Mostra Clickbrief', move: 'Sposta la barra', hint: 'Tocca un oggetto. Toccane altri per unirli allo stesso commento.', more: 'Puoi toccare altri oggetti per aggiungerli.',
    place: 'Che cosa vorresti cambiare?', save: 'Aggiungi', cancel: 'Annulla', wider: 'Allarga al contenitore', drop: 'Togli', copied: 'Prompt copiato.', nothing: 'Nessun commento aperto da copiare.', saved: (n) => `Commento ${n} salvato.`, removed: (n) => `Commento ${n} tolto.`, undo: 'Ripristina', write: 'Scrivi che cosa vuoi cambiare.', offline: 'Clickbrief non risponde. Controlla che sia ancora avviato nel terminale.',
    empty: 'Ancora nessun commento', emptyHint: 'Scegli «Commenta» e tocca la prima cosa da cambiare.', here: 'In questa pagina', other: 'Altre pagine', done: 'Segna come fatto', reopen: 'Riapri', remove: 'Togli', edit: 'Modifica il testo', close: 'Chiudi', download: 'Scarica', lost: 'Oggetto non visibile ora', objects: (n) => (n === 1 ? '1 oggetto' : `${n} oggetti`), working: (a) => `${a} ci sta lavorando`, asked: 'Ti chiede', answered: 'Fatto', held: 'Scritto da un altro dispositivo: l’agente non lo riceve finché non lo invii.', heldThere: 'Aspetta l’ok dal computer.', send: 'Invia all’agente', reply: 'Rispondi', again: 'Che cosa manca ancora?', answerHere: 'Scrivi la risposta', sent: (n, a) => `Commento ${n} inviato a ${a}.`, on: (a) => `${a} è in ascolto: riceve i commenti appena li salvi`, listening: 'In ascolto', busy: 'Al lavoro', finished: (n, t) => `${n} fatto: ${t}`, asks: (n, t) => `${n}: ${t}`, reload: 'Aggiorna', open: 'Apri', copyShort: 'Copia il prompt',
    kinds: { change: 'Modifica', problem: 'Problema', question: 'Domanda', keep: 'Da tenere' },
  } : {
    look: 'Look', comment: 'Comment', list: 'Comments', copy: 'Copy prompt', hide: 'Hide', show: 'Show Clickbrief', move: 'Move the bar', hint: 'Tap an object. Tap more to join them in one comment.', more: 'Tap other objects to add them.',
    place: 'What would you like to change?', save: 'Add', cancel: 'Cancel', wider: 'Widen to container', drop: 'Remove', copied: 'Prompt copied.', nothing: 'No open comments to copy.', saved: (n) => `Comment ${n} saved.`, removed: (n) => `Comment ${n} removed.`, undo: 'Undo', write: 'Write what you would like to change.', offline: 'Clickbrief does not answer. Check that it is still running in the terminal.',
    empty: 'No comments yet', emptyHint: 'Choose “Comment” and tap the first thing to change.', here: 'On this page', other: 'Other pages', done: 'Mark as done', reopen: 'Reopen', remove: 'Remove', edit: 'Edit text', close: 'Close', download: 'Download', lost: 'Object not visible right now', objects: (n) => (n === 1 ? '1 object' : `${n} objects`), working: (a) => `${a} is working on it`, asked: 'Asks you', answered: 'Done', held: 'Written on another device: the agent does not get it until you send it.', heldThere: 'Waiting for the go-ahead on the computer.', send: 'Send to the agent', reply: 'Answer', again: 'What is still missing?', answerHere: 'Write your answer', sent: (n, a) => `Comment ${n} sent to ${a}.`, on: (a) => `${a} is listening: it gets comments as soon as you save them`, listening: 'Listening', busy: 'Working', finished: (n, t) => `${n} done: ${t}`, asks: (n, t) => `${n}: ${t}`, reload: 'Reload', open: 'Open', copyShort: 'Copy prompt',
    kinds: { change: 'Change', problem: 'Problem', question: 'Question', keep: 'Keep' },
  };

  // ---------------------------------------------------------------- small helpers
  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (v === undefined || v === false || v === null) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v); }
    el.append(...kids.flat().filter((x) => x !== undefined && x !== null && x !== false)); return el;
  };
  const icon = (name) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">${ICONS[name]}</svg>`; return t.content.firstChild; };
  const iconButton = (name, label, onclick, extra = {}) => h('button', { type: 'button', class: 'icon', 'aria-label': label, title: label, onclick, ...extra }, icon(name));
  const call = async (method, path, body) => {
    let r; try { r = await fetch(`/__clickbrief/${path}`, { method, headers: { 'x-clickbrief': '1', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); } catch { throw new Error(T.offline); }
    if (!r.ok) throw new Error(r.status >= 500 ? T.offline : (await r.json().catch(() => ({}))).error ?? T.offline); return r.json();
  };
  const here = () => location.pathname + location.search + location.hash;
  const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { say(e.message, { bad: true }); } };

  // ---------------------------------------------------------------- describing an object
  const esc = CSS.escape; const count = (root, s) => { try { return root.querySelectorAll(s).length; } catch { return 0; } };
  // Names made by build tools or at random change at every build: useless to find the object again.
  const steady = (n) => n.length > 1 && n.length < 40 && !/\d{3,}|^[:«_]|__|^(?:css|sc|jsx|svelte|radix|headlessui|emotion|mui)-|[:[\]/!@%()]/i.test(n) && !/(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]{6,}$/i.test(n.split('-').at(-1));
  const STATES = /^(?:is-|has-)?(?:active|open|opened|hover|focus|focused|selected|current|visible|show|hidden|disabled|loading)$/;
  function selectorIn(root, el) {
    const parts = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const tag = esc(e.localName); let part = tag;
      const test = ['data-testid', 'data-test', 'data-cy'].find((a) => e.getAttribute(a));
      if (e.id && steady(e.id) && count(root, `#${esc(e.id)}`) === 1) part = `#${esc(e.id)}`;
      else if (test) part = `[${test}="${e.getAttribute(test).replace(/["\\]/g, '\\$&')}"]`;
      else {
        part += [...e.classList].filter((c) => steady(c) && !STATES.test(c)).slice(0, 2).map((c) => `.${esc(c)}`).join('');
        const twins = e.parentElement ? [...e.parentElement.children].filter((x) => x.matches(part)) : [];
        if (twins.length > 1) part = `${part}:nth-of-type(${[...e.parentElement.children].filter((x) => x.localName === e.localName).indexOf(e) + 1})`;
      }
      parts.unshift(part); const s = parts.join(' > '); if (count(root, s) === 1 && (parts.length > 1 || part !== tag)) return s; // a bare tag name breaks as soon as a second one appears
      if (e === document.body) break;
    }
    return parts.join(' > ');
  }
  /** Open shadow roots are written as "outer >>> inner". */
  const selectorOf = (el) => { const root = el.getRootNode(); const inner = selectorIn(root, el); return root instanceof ShadowRoot ? `${selectorOf(root.host)} >>> ${inner}` : inner; };
  const find = (selector) => { let root = document; let el = null; for (const s of selector.split(' >>> ')) { if (!root) return null; try { el = root.querySelector(s); } catch { return null; } root = el?.shadowRoot; } return el; };

  function origin(el) {
    const names = []; let source = el.closest('[data-source]')?.getAttribute('data-source') ?? '';
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    for (let f = key && el[key], i = 0; f && i < 60 && names.length < 3; f = f.return, i++) {
      if (!source && f._debugSource) source = `${f._debugSource.fileName}:${f._debugSource.lineNumber}`;
      const t = f.type; const n = typeof t === 'function' ? t.displayName || t.name : t?.displayName || t?.render?.name; if (n && n.length > 2 && !names.includes(n)) names.push(n);
    }
    for (let e = el; e && !names.length; e = e.parentElement) {
      const vue = e.__vueParentComponent?.type; if (vue) { source ||= vue.__file ?? ''; const n = vue.name || vue.__name; if (n) names.push(n); break; }
      const svelte = e.__svelte_meta?.loc; if (svelte) { source ||= `${svelte.file}:${svelte.line}`; break; }
    }
    return { source, components: names };
  }
  const field = (el) => el.matches('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  function labelOf(el) {
    // What people typed into a field is never read: only its label.
    const given = el.getAttribute('aria-label') || el.labels?.[0]?.innerText || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder') || '';
    return { name: given.trim().slice(0, 120), text: field(el) ? '' : (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) };
  }
  function describe(el) {
    const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
    const style = [`font ${c.fontSize}/${c.lineHeight} ${c.fontWeight} ${c.fontFamily.split(',')[0].replace(/["']/g, '')}`, `color ${c.color}`, c.backgroundColor !== 'rgba(0, 0, 0, 0)' && `background ${c.backgroundColor}`, c.padding !== '0px' && `padding ${c.padding}`, c.borderRadius !== '0px' && `radius ${c.borderRadius}`].filter(Boolean).join('; ');
    return { selector: selectorOf(el), tag: el.localName, ...labelOf(el), ...origin(el), style, width: r.width, height: r.height };
  }
  const short = (o) => (o.text || o.name || o.tag).slice(0, 34);

  // ---------------------------------------------------------------- state and layer
  let comments = []; let agent = null; let owner = true; let choosing = false; let chosen = []; let hovered = null; let composer = null; let listOpen = false; let known = new Map();
  const host = document.createElement('clickbrief-layer'); host.setAttribute('popover', 'manual'); const root = host.attachShadow({ mode: 'open' });
  root.append(h('style', {}, STYLE));
  const boxes = h('div', { class: 'boxes' }); const pins = h('div', { class: 'pins' }); const panel = h('aside', { class: 'panel', 'aria-label': T.list, hidden: true }); const toast = h('div', { class: 'toast', role: 'status' });
  const hoverBox = h('div', { class: 'box hover' }, h('span')); boxes.append(hoverBox);
  const total = h('b', { class: 'count' });
  const modes = [['look', 'pointer', false], ['comment', 'comment', true]].map(([k, ic, v]) => h('button', { type: 'button', 'aria-pressed': String(!v), onclick: () => choose(v) }, icon(ic), h('span', {}, T[k])));
  const listButton = h('button', { type: 'button', class: 'plain', 'aria-expanded': 'false', 'aria-label': T.list, title: T.list, onclick: () => toggleList() }, icon('list'), total);
  const grip = h('span', { class: 'grip', title: T.move, 'aria-hidden': 'true' }, icon('grip'));
  const live = h('button', { type: 'button', class: 'live', hidden: true, onclick: () => toggleList() }, h('i'), h('span'));
  const copy = h('button', { type: 'button', class: 'go', 'aria-label': T.copy, title: T.copy, onclick: guard(copyPrompt) }, icon('copy'), h('span', {}, T.copy));
  const bar = h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Clickbrief' }, grip, h('div', { class: 'modes' }, modes), listButton, live, copy, iconButton('hide', `${T.hide} (Alt+H)`, () => hide(true)));
  const dot = h('button', { type: 'button', class: 'dot', hidden: true, 'aria-label': T.show, title: `${T.show} (Alt+H)`, onclick: () => hide(false) }, icon('comment'));
  root.append(boxes, pins, panel, bar, dot, toast);

  // The page must not react to what happens in this layer (menus closing, shortcuts, focus traps).
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'keydown', 'keyup', 'keypress', 'input', 'change', 'focusin', 'focusout', 'paste', 'copy', 'contextmenu', 'wheel']) host.addEventListener(type, (e) => e.stopPropagation());

  /** Always on top, even over a modal dialog, which makes everything outside itself unreachable. */
  function settle() {
    const top = [...document.querySelectorAll('dialog:modal')].at(-1) ?? document.documentElement;
    if (host.parentNode !== top) { const draft = composer?.field.value; top.append(host); host.showPopover(); if (draft !== undefined) composer.field.focus({ preventScroll: true }); }
    else if (!host.matches(':popover-open')) host.showPopover();
  }
  document.addEventListener('toggle', (e) => { if (e.target !== host && e.newState === 'open' && !composer && host.isConnected) { host.hidePopover(); host.showPopover(); } }, true);

  let toastTimer; function say(words, { bad = false, long = false, action } = {}) { clearTimeout(toastTimer); toast.replaceChildren(h('span', {}, words), ...(action ? [h('button', { type: 'button', onclick: () => { toast.classList.remove('on'); action.run(); } }, action.label)] : [])); toast.className = `toast on ${bad ? 'bad' : ''}`; toastTimer = setTimeout(() => toast.classList.remove('on'), action ? 20000 : bad || long ? 8000 : 3000); }
  function hide(v) { if (v) { choose(false); toggleList(false); } bar.hidden = pins.hidden = v; dot.hidden = !v; try { sessionStorage.setItem('clickbrief-hidden', v ? '1' : ''); } catch { /* only for this page then */ } }
  function choose(v) { choosing = v; if (!v) { closeComposer(); hovered = null; } modes.forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(i) === v))); document.documentElement.toggleAttribute('data-clickbrief-choosing', v); if (v) { toggleList(false); if (!comments.length) say(T.hint); } }
  function toggleList(v = !listOpen) { listOpen = v; panel.hidden = !v; listButton.setAttribute('aria-expanded', String(v)); if (v) { closeComposer(); drawList(); panel.querySelector('button')?.focus({ preventScroll: true }); } }

  // ---------------------------------------------------------------- choosing objects
  const inLayer = (e) => e.composedPath().includes(host);
  const under = (x, y) => { let el = document.elementFromPoint(x, y); while (el?.shadowRoot && el !== host) { const deeper = el.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === el) break; el = deeper; } return el === host || el === document.documentElement ? null : el?.closest?.('svg') ?? el; };
  let down = null;
  addEventListener('pointermove', (e) => { if (choosing && e.pointerType === 'mouse') hovered = inLayer(e) ? null : under(e.clientX, e.clientY); }, true);
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'touchstart', 'touchend']) {
    addEventListener(type, (e) => {
      if (!choosing || inLayer(e)) return;
      e.stopImmediatePropagation(); if (e.cancelable && !type.startsWith('touch') && !type.startsWith('pointer')) e.preventDefault();
      if (type === 'pointerdown') down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      if (type === 'pointercancel') down = null; // the finger was scrolling
      if (type === 'pointerup' && down) { const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 9; down = null; const el = still && under(e.clientX, e.clientY); if (el) pick(el); }
    }, { capture: true, passive: false });
  }
  addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && ['KeyC', 'KeyH'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'KeyH') hide(dot.hidden); else { if (bar.hidden) hide(false); choose(!choosing); } return; }
    if (e.key !== 'Escape' || !(choosing || listOpen)) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (composer) closeComposer(); else if (listOpen) toggleList(false); else choose(false);
  }, true);

  function pick(el) {
    const at = chosen.findIndex((c) => c.el === el); if (at >= 0) chosen.splice(at, 1); else if (chosen.length < 30) chosen.push({ el, about: describe(el) });
    if (!chosen.length) return closeComposer(); if (!composer) openComposer(); drawChosen(); composer.field.focus({ preventScroll: true });
  }
  function openComposer() {
    let kind = 'change'; const fieldEl = h('textarea', { rows: 3, placeholder: T.place, 'aria-label': T.place, maxlength: 4000, onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } } });
    const kinds = Object.entries(T.kinds).map(([k, name]) => h('button', { type: 'button', class: `kind ${k}`, 'aria-pressed': String(k === kind), onclick: (e) => { kind = k; kinds.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); fieldEl.focus(); } }, name));
    const chips = h('div', { class: 'chips' });
    const form = h('form', { class: 'composer', 'aria-label': T.comment, onsubmit: guard(async (e) => {
      e.preventDefault(); if (!fieldEl.value.trim()) { fieldEl.focus(); say(T.write, { bad: true }); return; }
      const button = form.querySelector('.save'); button.disabled = true;
      try {
        const c = await call('POST', 'comments', { text: fieldEl.value, kind, page: { path: here(), title: document.title }, objects: chosen.map((x) => x.about), window: { width: innerWidth, height: innerHeight, dark: darkPage() } });
        known.set(c.n, chosen.map((x) => x.el)); closeComposer(); comments.push(c); draw(); say(agent && owner ? T.sent(c.n, agent) : T.saved(c.n));
      } finally { button.disabled = false; }
    }) }, chips, fieldEl, h('div', { class: 'kinds', role: 'group' }, kinds), h('div', { class: 'ends' }, h('small', {}, T.more), h('button', { type: 'button', class: 'quiet', onclick: () => closeComposer() }, T.cancel), h('button', { type: 'submit', class: 'save' }, T.save)));
    composer = { form, field: fieldEl, chips }; toast.classList.remove('on'); root.append(form); dragging(chips, form, () => { if (composer) { composer.moved = true; fieldEl.focus({ preventScroll: true }); } }); fieldEl.focus({ preventScroll: true });
  }
  function closeComposer() { composer?.form.remove(); composer = null; chosen = []; drawChosen(); }
  function drawChosen() {
    boxes.querySelectorAll('.chosen').forEach((b) => b.remove()); for (const c of chosen) { c.box = h('div', { class: 'box chosen' }); boxes.append(c.box); }
    composer?.chips.replaceChildren(...chosen.map((c) => h('span', { class: 'chip' }, h('i', {}, c.about.tag), h('span', {}, short(c.about)),
      c.el.parentElement && c.el.parentElement !== document.body && iconButton('wider', T.wider, () => { const up = c.el.parentElement; if (chosen.some((x) => x.el === up)) return; c.el = up; c.about = describe(up); drawChosen(); composer.field.focus(); }), iconButton('close', T.drop, () => pick(c.el)))));
    composer && placeComposer();
  }
  /** Judged from what is really painted in the middle of the window: a dark frame around a light page is a light page. */
  const darkPage = () => { for (let el = under(innerWidth / 2, innerHeight / 2) ?? document.body; el; el = el.parentElement) { const m = getComputedStyle(el).backgroundColor.match(/^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?/)?.slice(1).map((v) => (v === undefined ? 1 : Number(v))); if (m && m[3] > 0.5) return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000 < 110; } return getComputedStyle(document.documentElement).colorScheme.startsWith('dark'); };
  /** Beside the objects when there is room, never over them if it can be avoided. */
  function placeComposer() {
    if (composer.moved) return; const f = composer.form; const v = visualViewport ?? { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0 }; const w = f.offsetWidth; const t = f.offsetHeight; const gap = 12;
    if (innerWidth < 560) { f.style.cssText = `left:8px;right:8px;width:auto;top:${Math.max(8, v.offsetTop + v.height - t - 8)}px`; return; }
    const r = chosen.map((c) => c.el.getBoundingClientRect()).reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }));
    const fit = (x, max) => Math.min(Math.max(gap, x), Math.max(gap, max - gap)); const maxX = innerWidth - w; const maxY = v.offsetTop + v.height - t;
    const [x, y] = r.bottom + gap + t < v.offsetTop + v.height ? [r.left, r.bottom + gap] : r.top - gap - t > 0 ? [r.left, r.top - gap - t] : r.right + gap + w < innerWidth ? [r.right + gap, r.top] : r.left - gap - w > 0 ? [r.left - gap - w, r.top] : [maxX, maxY];
    f.style.cssText = `left:${fit(x, maxX)}px;top:${fit(y, maxY)}px`;
  }

  // ---------------------------------------------------------------- pins and list
  function draw() {
    const open = comments.filter((c) => c.status !== 'done'); total.textContent = open.length || ''; total.hidden = !open.length;
    pins.replaceChildren(...open.filter((c) => c.page.path === here()).map((c) => { const p = h('button', { type: 'button', class: `pin ${c.kind} ${c.status}`, 'aria-label': `${c.n}. ${T.kinds[c.kind]}: ${c.text}`, title: c.text, onclick: () => { toggleList(true); focusItem(c.n); } }, String(c.n)); p.comment = c; return p; }));
    const busy = comments.some((c) => c.status === 'working'); live.hidden = !agent; live.classList.toggle('busy', busy); live.lastChild.textContent = busy ? T.busy : T.listening; live.title = agent ? (busy ? T.working(agent) : T.on(agent)) : ''; copy.classList.toggle('small', Boolean(agent));
    if (listOpen) drawList();
  }
  const focusItem = (n) => { const li = panel.querySelector(`[data-n="${n}"]`); li?.scrollIntoView({ block: 'nearest' }); li?.classList.add('flash'); setTimeout(() => li?.classList.remove('flash'), 900); };
  const change = (c, body) => call('PATCH', `comments/${c.n}`, body).then((n) => { Object.assign(c, n); if (n.status === 'removed') comments = comments.filter((x) => x !== c); draw(); });
  function item(c) {
    const words = h('p', { class: 'words' }, c.text); const away = c.page.path !== here();
    const editing = () => { const f = h('textarea', { rows: 3, value: c.text, 'aria-label': T.edit, onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) f.blur(); }, onblur: guard(async () => { const v = f.value.trim(); f.replaceWith(words); if (v && v !== c.text) await change(c, { text: v }); }) }); words.replaceWith(f); f.focus(); };
    /** An answer, or what is still missing: added under the comment, which then goes back to the agent. */
    const more = (hint) => { const f = h('textarea', { rows: 3, placeholder: hint, 'aria-label': hint, onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) f.blur(); if (e.key === 'Escape') { e.stopPropagation(); f.value = ''; f.blur(); } }, onblur: guard(async () => { const v = f.value.trim(); f.remove(); if (v) await change(c, { text: `${c.text}\n\n${v}` }); }) }); words.after(f); f.focus(); };
    const state = c.sent === false && c.status === 'open' ? h('div', { class: 'state held' }, owner ? T.held : T.heldThere, owner && agent && h('button', { type: 'button', class: 'save', onclick: guard(() => change(c, { status: 'open' })) }, T.send))
      : c.status === 'working' ? h('div', { class: 'state working' }, h('i'), T.working(c.by || 'Agent'))
      : c.note && ['asked', 'done'].includes(c.status) ? h('div', { class: `state ${c.status}` }, h('span', {}, h('b', {}, `${c.status === 'asked' ? T.asked : T.answered}: `), c.note.text), c.status === 'asked' && h('button', { type: 'button', class: 'save', onclick: () => more(T.answerHere) }, T.reply)) : null;
    return h('li', { 'data-n': c.n, class: c.status }, h('button', { type: 'button', class: `pin static ${c.kind}`, 'aria-label': `${c.n}`, onclick: () => go(c) }, String(c.n)), h('div', { class: 'what' }, h('small', {}, `${T.kinds[c.kind]} · ${short(c.objects[0])}${c.objects.length > 1 ? ` · ${T.objects(c.objects.length)}` : ''}`), words, away && h('small', { class: 'where' }, c.page.title || c.page.path), state),
      h('div', { class: 'acts' }, iconButton('tick', c.status === 'done' ? T.reopen : T.done, c.status === 'done' && c.note ? () => more(T.again) : guard(() => change(c, { status: c.status === 'done' ? 'open' : 'done' })), { 'aria-pressed': String(c.status === 'done') }), iconButton('comment', T.edit, editing), iconButton('trash', T.remove, guard(async () => { const before = c.status; await change(c, { status: 'removed' }); say(T.removed(c.n), { action: { label: T.undo, run: guard(async () => { await change(c, { status: before }); comments = [...comments, c].sort((a, b) => a.n - b.n); draw(); }) } }); }))));
  }
  function go(c) { if (c.page.path !== here()) { let to; try { to = new URL(c.page.path, location.origin); } catch { /* not a path */ } if (to?.origin !== location.origin) return say(T.lost); try { sessionStorage.setItem('clickbrief-go', c.n); } catch { /* opens the page only */ } location.assign(to); return; } const el = elementsOf(c).find((e) => e && seen(e)); if (!el) return say(T.lost); el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); const b = h('div', { class: 'box chosen' }); boxes.append(b); flashes.push({ el, box: b, until: performance.now() + 1800 }); }
  function drawList() {
    const mine = comments.filter((c) => c.page.path === here()); const rest = comments.filter((c) => c.page.path !== here()); const order = (l) => [...l].sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.n - b.n);
    const group = (name, l) => l.length && [h('h3', {}, name), h('ol', {}, order(l).map(item))];
    panel.replaceChildren(h('header', {}, h('h2', {}, T.list), iconButton('download', T.download, guard(downloadPrompt)), iconButton('close', T.close, () => toggleList(false))), ...(comments.length ? [group(T.here, mine), group(T.other, rest)].filter(Boolean).flat() : [h('div', { class: 'empty' }, h('b', {}, T.empty), h('p', {}, T.emptyHint), h('button', { type: 'button', class: 'save', onclick: () => choose(true) }, T.comment))]));
  }
  async function copyPrompt() {
    const { prompt } = await call('GET', 'prompt'); if (!comments.some((c) => c.status !== 'done')) return say(T.nothing);
    // The clipboard API needs HTTPS or localhost; on a tablet over the local network the old way still works.
    try { await navigator.clipboard.writeText(prompt); } catch { const t = h('textarea', { class: 'ghost', readonly: true, value: prompt }); root.append(t); t.focus(); t.setSelectionRange(0, prompt.length); const ok = document.execCommand('copy'); t.remove(); if (!ok) return downloadPrompt(); }
    say(T.copied);
  }
  async function downloadPrompt() { const { prompt } = await call('GET', 'prompt'); const url = URL.createObjectURL(new Blob([prompt], { type: 'text/markdown' })); const a = h('a', { href: url, download: 'clickbrief-prompt.md' }); root.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); }

  // ---------------------------------------------------------------- following the page
  const flashes = []; let looked = 0;
  const elementsOf = (c) => { let els = known.get(c.n) ?? []; if (els.length !== c.objects.length || els.some((e) => !e?.isConnected)) { if (performance.now() - (c.tried ?? -999) < 400) return els; c.tried = performance.now(); els = c.objects.map((o) => find(o.selector)); known.set(c.n, els); } return els; };
  const seen = (el) => { const modal = host.parentNode !== document.documentElement && host.parentNode; if (modal && !modal.contains(el)) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (el.checkVisibility?.({ visibilityProperty: true }) ?? true); };
  const wrap = (box, el) => { const r = el?.isConnected && seen(el) && el.getBoundingClientRect(); box.hidden = !r; if (r) { box.style.transform = `translate(${r.left - 3}px, ${r.top - 3}px)`; box.style.width = `${r.width + 6}px`; box.style.height = `${r.height + 6}px`; } return r; };
  let page = here();
  function follow() {
    if (!host.isConnected || host.parentNode?.localName === 'dialog' || document.querySelector('dialog:modal')) settle();
    if (page !== here()) { page = here(); closeComposer(); draw(); }
    if (wrap(hoverBox, choosing && !chosen.some((c) => c.el === hovered) ? hovered : null)) { const l = hoverBox.firstChild; const words = `${hovered.localName} ${(hovered.getAttribute('aria-label') || (field(hovered) ? '' : hovered.innerText ?? hovered.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 30)}`; if (l.textContent !== words) l.textContent = words; hoverBox.classList.toggle('high', hovered.getBoundingClientRect().top < 30); }
    for (const c of chosen) wrap(c.box, c.el);
    for (let i = flashes.length; i--;) { const f = flashes[i]; wrap(f.box, f.el); if (performance.now() > f.until) { f.box.remove(); flashes.splice(i, 1); } }
    const taken = [];
    for (const p of pins.children) {
      const el = elementsOf(p.comment).find((e) => e?.isConnected && seen(e)); const r = el?.getBoundingClientRect(); const on = r && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; p.hidden = !on; if (!on) continue;
      let x = Math.min(innerWidth - 30, Math.max(2, r.right - 14)); const y = Math.min(innerHeight - 30, Math.max(2, r.top - 14)); while (taken.some(([a, b]) => Math.abs(a - x) < 26 && Math.abs(b - y) < 26)) x -= 28; taken.push([x, y]); p.style.transform = `translate(${x}px, ${y}px)`;
    }
    if (performance.now() - looked > 3500) { looked = performance.now(); refresh().catch(() => {}); }
    requestAnimationFrame(follow);
  }
  /** Comments written on another device appear here too. */
  let fresh = [];
  async function refresh() {
    const s = await call('GET', 'state'); if (root.activeElement?.localName === 'textarea') return;
    const changed = s.agent !== agent || JSON.stringify(s.comments) !== JSON.stringify(comments.map(({ tried, ...c }) => c)); const before = new Map(comments.map((c) => [c.n, c.status]));
    ({ agent, owner } = s); if (changed) { comments = s.comments; draw(); }
    const turned = (status) => s.comments.filter((c) => c.status === status && c.note && before.has(c.n) && before.get(c.n) !== status);
    const [question] = turned('asked'); if (question) say(T.asks(question.n, question.note.text), { action: { label: T.open, run: () => { toggleList(true); focusItem(question.n); } } });
    fresh.push(...turned('done')); if (fresh.length && !s.comments.some((c) => c.status === 'working')) renew();
  }
  /** The work is finished: show it. Never over something the person is writing or a window they have open: then it is one tap away. */
  const typed = new Set(); document.addEventListener('input', (e) => { if (e.target !== host && e.target.nodeType === 1) typed.add(e.target); }, true); document.addEventListener('submit', () => typed.clear(), true);
  const inUse = () => composer || [...typed].some((e) => e.isConnected && (e.isContentEditable || e.value)) || document.querySelector('dialog:modal');
  function renew() {
    const words = fresh.map((c) => T.finished(c.n, c.note.text)).join(' '); fresh = [];
    const reload = () => { try { sessionStorage.setItem('clickbrief-news', words); } catch { /* the list says it too */ } location.reload(); };
    if (inUse()) say(words, { action: { label: T.reload, run: reload } }); else reload();
  }

  // ---------------------------------------------------------------- moving the bar
  const keepIn = (el, x, y) => { el.style.cssText = `left:${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x))}px;top:${Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y))}px;bottom:auto;translate:none`; };
  function dragging(handle, el, done) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return; e.preventDefault(); const r = el.getBoundingClientRect(); const dx = e.clientX - r.left; const dy = e.clientY - r.top; handle.setPointerCapture(e.pointerId);
      const move = (m) => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 3) { keepIn(el, m.clientX - dx, m.clientY - dy); done(); } }; const end = () => handle.removeEventListener('pointermove', move);
      handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', end, { once: true }); handle.addEventListener('pointercancel', end, { once: true });
    });
  }
  dragging(grip, bar, () => { try { sessionStorage.setItem('clickbrief-bar', JSON.stringify([bar.offsetLeft, bar.offsetTop])); } catch { /* not remembered */ } });
  addEventListener('resize', () => { if (bar.style.top) keepIn(bar, bar.offsetLeft, bar.offsetTop); if (composer) placeComposer(); });
  visualViewport?.addEventListener('resize', () => composer && placeComposer()); // the on-screen keyboard

  settle(); try { const at = JSON.parse(sessionStorage.getItem('clickbrief-bar') ?? 'null'); if (at) keepIn(bar, ...at); if (sessionStorage.getItem('clickbrief-hidden')) hide(true); } catch { /* default place */ }
  requestAnimationFrame(follow);
  guard(async () => { ({ comments, agent, owner } = await call('GET', 'state')); draw(); try { const news = sessionStorage.getItem('clickbrief-news'); sessionStorage.removeItem('clickbrief-news'); if (news) say(news, { long: true }); } catch { /* nothing to tell */ } let n; try { n = Number(sessionStorage.getItem('clickbrief-go')); sessionStorage.removeItem('clickbrief-go'); } catch { /* no target */ } const c = n && comments.find((x) => x.n === n); if (c) setTimeout(() => go(c), 700); })();
}

const STYLE = `
:host { all: initial; position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: none; overflow: visible; pointer-events: none; color-scheme: light;
  --ink: #17181c; --ink-2: #5a5e68; --paper: #ffffff; --wash: #f2f3f5; --line: #e2e4e9; --mark: #cf3a1b; --on-mark: #ffffff; --ease: cubic-bezier(.22, 1, .36, 1);
  font: 500 15px/1.4 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: var(--ink); -webkit-font-smoothing: antialiased; }
*, ::before, ::after { box-sizing: border-box; } [hidden] { display: none !important; }
button, textarea { font: inherit; color: inherit; } button { cursor: pointer; border: 0; background: none; padding: 0; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
svg { width: 20px; height: 20px; stroke-width: 1.7; flex: none; display: block; } h2, h3, p, ol { margin: 0; padding: 0; }
:focus-visible { outline: 2px solid var(--mark); outline-offset: 2px; } button:active { transform: scale(.96); }
.bar, .dot, .panel, .composer, .toast, .pin { pointer-events: auto; }
.bar { position: absolute; left: 50%; bottom: max(16px, env(safe-area-inset-bottom)); translate: -50% 0; display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 18px; background: var(--ink); color: #f4f4f6; box-shadow: 0 0 0 1px rgb(255 255 255 / .14), 0 10px 34px -6px rgb(0 0 0 / .45); white-space: nowrap; max-width: calc(100vw - 16px); }
.bar button { height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 0 13px; font-weight: 600; transition: background-color .15s, color .15s, transform .12s var(--ease); } .bar button:hover { background: rgb(255 255 255 / .1); }
.bar .icon { width: 42px; padding: 0; } .bar :focus-visible { outline-color: #fff; } .grip { cursor: grab; touch-action: none; width: 22px; height: 42px; display: grid; place-items: center; color: #9a9da6; } .grip:active { cursor: grabbing; } .grip svg { width: 17px; }
.modes { display: flex; padding: 0; gap: 2px; } .modes button[aria-pressed="true"] { background: rgb(255 255 255 / .16); } .modes button:last-child[aria-pressed="true"] { background: var(--mark); color: var(--on-mark); }
.count { min-width: 21px; height: 21px; padding: 0 6px; border-radius: 99px; background: #fff; color: var(--ink); font-size: 12.5px; line-height: 21px; font-weight: 700; font-variant-numeric: tabular-nums; } .bar .go { background: #fff; color: var(--ink); margin-left: 4px; } .bar .go:hover { background: #e7e8ec; }
.bar .live i, .state i { width: 9px; height: 9px; border-radius: 50%; background: #34c26e; flex: none; } .bar .live.busy i, .state i { background: #f5b83d; animation: beat 1.3s ease-in-out infinite; } .bar .go.small { width: 42px; padding: 0; background: none; color: inherit; margin: 0; } .bar .go.small span { display: none; } .bar .go.small:hover { background: rgb(255 255 255 / .1); }
@keyframes beat { 50% { opacity: .35; transform: scale(.8); } } @media (prefers-reduced-motion: reduce) { .live.busy i, .state i, .pin.working { animation: none !important; } }
.state { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 6px; padding: 8px 11px; border-radius: 12px; background: var(--wash); font-size: 14px; overflow-wrap: anywhere; } .state.done { background: #e6f5eb; color: #14532c; } .state.asked { background: #fdf1d6; color: #5e4100; } .state .save { margin-left: auto; min-height: 34px; } .pin.working:not(.static) { animation: wait 1.8s ease-in-out infinite; } @keyframes wait { 50% { opacity: .45; } }
.dot { position: absolute; right: 14px; bottom: max(14px, env(safe-area-inset-bottom)); width: 44px; height: 44px; border-radius: 50%; background: var(--ink); color: #fff; display: grid; place-items: center; opacity: .5; transition: opacity .15s; } .dot:is(:hover, :focus-visible) { opacity: 1; }
.box { position: absolute; left: 0; top: 0; border-radius: 7px; border: 2px solid var(--mark); box-shadow: 0 0 0 1px rgb(255 255 255 / .85), inset 0 0 0 1px rgb(255 255 255 / .6); } .box.hover { border-style: dashed; border-width: 1.5px; } .box.chosen { background: rgb(207 58 27 / .09); }
.box span { position: absolute; left: -2px; bottom: calc(100% + 4px); max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 8px; border-radius: 6px; background: var(--mark); color: var(--on-mark); font-size: 12px; font-weight: 600; } .box.high span { bottom: auto; top: calc(100% + 4px); }
/* The pin: a drop whose tip touches the object. */
.pin { position: absolute; left: 0; top: 0; width: 28px; height: 28px; border-radius: 50% 50% 50% 5px; background: var(--mark); color: var(--on-mark); font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; display: grid; place-items: center; box-shadow: 0 0 0 2px #fff, 0 3px 10px rgb(0 0 0 / .3); } .pin:active { transform: none; }
.pin.question { background: #2458b8; } .pin.keep { background: #1c7444; } .pin.problem { background: #17181c; } .pin.static { position: static; flex: none; box-shadow: none; }
.composer { position: absolute; width: 372px; max-height: calc(100vh - 16px); overflow: auto; padding: 12px; border-radius: 18px; background: var(--paper); box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 18px 50px -10px rgb(0 0 0 / .38); display: grid; gap: 10px; animation: in .2s var(--ease); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; cursor: grab; touch-action: none; } .chips:active { cursor: grabbing; } .chip { display: flex; align-items: center; gap: 6px; max-width: 100%; height: 34px; padding-left: 10px; border-radius: 10px; background: var(--wash); font-size: 13px; } .chip > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chip i { font-style: normal; color: var(--ink-2); } .chip .icon { width: 30px; height: 34px; display: grid; place-items: center; color: var(--ink-2); flex: none; } .chip .icon + .icon { margin-left: -8px; } .chip .icon:hover { color: var(--ink); } .chip svg { width: 15px; height: 15px; stroke-width: 2; }
textarea { width: 100%; resize: vertical; min-height: 84px; padding: 11px 12px; border-radius: 12px; border: 1px solid #8b8f99; background: var(--paper); font-size: 16px; line-height: 1.45; outline-offset: 0; } textarea::placeholder { color: var(--ink-2); } .ghost { position: fixed; opacity: 0; pointer-events: none; }
.kinds { display: flex; gap: 5px; flex-wrap: wrap; } .kind { height: 34px; padding: 0 10px; border-radius: 10px; box-shadow: inset 0 0 0 1px var(--line); font-size: 13px; font-weight: 600; color: var(--ink-2); } .kind[aria-pressed="true"] { background: var(--mark); color: #fff; box-shadow: none; } .kind.question[aria-pressed="true"] { background: #2458b8; } .kind.keep[aria-pressed="true"] { background: #1c7444; } .kind.problem[aria-pressed="true"] { background: var(--ink); }
.ends { display: flex; align-items: center; gap: 6px; } .ends small { flex: 1; color: var(--ink-2); font-size: 12.5px; line-height: 1.3; } .quiet, .save { height: 40px; padding: 0 14px; border-radius: 12px; font-weight: 620; } .quiet:hover { background: var(--wash); } .save { background: var(--ink); color: #fff; } .save:hover { background: #33353c; } .save:disabled { opacity: .5; }
.panel { position: absolute; right: 12px; top: 12px; bottom: 84px; width: min(390px, calc(100vw - 24px)); height: fit-content; max-height: calc(100vh - 96px); overflow: auto; overscroll-behavior: contain; border-radius: 20px; background: var(--paper); box-shadow: 0 0 0 1px rgb(0 0 0 / .08), 0 20px 60px -12px rgb(0 0 0 / .4); padding: 0 8px 10px; animation: in .22s var(--ease); }
.panel header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 2px; padding: 12px 2px 8px 10px; background: var(--paper); } h2 { flex: 1; font-size: 17px; font-weight: 680; letter-spacing: -.01em; } .panel .icon { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; color: var(--ink-2); } .panel .icon:hover { background: var(--wash); color: var(--ink); } h3 { font-size: 13px; font-weight: 600; color: var(--ink-2); padding: 10px 10px 4px; }
ol { list-style: none; } li { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 2px 11px; padding: 10px; border-radius: 14px; transition: background-color .3s; } li.flash { background: #fbe9e4; } .what { display: grid; gap: 2px; } .what small { color: var(--ink-2); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .words { overflow-wrap: anywhere; white-space: pre-wrap; } .acts { grid-column: 2; display: flex; margin-left: -9px; } .acts svg { width: 17px; height: 17px; } .acts .icon { height: 34px; width: 36px; } .acts [aria-pressed="true"] { color: #1c7444; } li.done .words { color: var(--ink-2); text-decoration: line-through; } li.done .pin { opacity: .45; }
.empty { display: grid; justify-items: start; gap: 6px; padding: 8px 10px 12px; } .empty p { color: var(--ink-2); margin-bottom: 8px; }
.toast { position: absolute; left: 50%; bottom: 84px; translate: -50% 8px; max-width: calc(100vw - 24px); display: flex; align-items: center; gap: 12px; padding: 11px 16px; border-radius: 13px; background: var(--ink); color: #fff; font-weight: 560; box-shadow: 0 0 0 1px rgb(255 255 255 / .14), 0 10px 30px -8px rgb(0 0 0 / .5); opacity: 0; visibility: hidden; transition: opacity .18s, translate .18s var(--ease), visibility .18s; } .toast.on { opacity: 1; visibility: visible; translate: -50% 0; } .toast.bad { background: #a1260c; } .toast button { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; padding: 6px 2px; }
@keyframes in { from { opacity: 0; transform: translateY(8px) scale(.985); } }
@media (max-width: 620px) { .bar .go span, .modes span { display: none; } .bar .go, .modes button { width: 44px; padding: 0; } .modes button[aria-pressed="true"] span { display: inline; } .modes button[aria-pressed="true"] { width: auto; padding: 0 13px; } }
@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition-duration: .01ms !important; } }
@media print { :host { display: none; } }
`;

if (window.top === window && !window.__clickbrief) { window.__clickbrief = true; start(); }
