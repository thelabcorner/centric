import { javaSnippet, miniMessage, tellraw } from '../core/export.ts';
import { layout, type Line, type Mode } from '../core/layout.ts';
import { Metrics } from '../core/metrics.ts';
import { COLORS, parse } from '../core/parse.ts';
import { find } from '../core/placeholders.ts';
import { Glyphs, inflate } from './glyphs.ts';
import { draw } from './preview.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>('input');

const PRESETS: Record<string, string> = {
  Placeholders: '<gray>Welcome back, %player_name%<gray>!\n%vault_rank% <white>%player_name%\n<gradient:#5a00ff:#ff55ff>You have {coins} coins</gradient>',
  Welcome: '<dark_gray>[<green>+</green>] <gray>Alex <green>joined for the first time!\n\n<light_purple><bold>WELCOME TO THE SERVER</bold>\n<dark_gray><st>                                        </st>\n<aqua>Players: <light_purple>12<dark_gray>/<light_purple>50 <dark_gray>┃ <aqua>Paper <yellow>1.21.4\n<aqua>Server IP: <yellow>play.example.net\n<dark_gray><st>                                        </st>',
  Narrow: 'iiiiiiiiiiiiiiiiiiiiiiiiii\nWWWWWWWWWWWWWWWWWWWWWWWWWW\nlittle tilted letters fill it\nMINIMUM MOMENTUM',
  Bold: '<bold>✦ IMPORTANT NOTICE ✦</bold>\n<yellow><i>Change this in your configuration file</i>\n&lLegacy bold &rand plain',
  Effects: '<gradient:#5a00ff:#ff55ff>gradient across the whole line</gradient>\n<rainbow>rainbow text is measured too</rainbow>\n<u>underlined</u> · <st>struck</st> · <b>bold</b>',
  Pyramid: Array.from({ length: 9 }, (_, i) => '<gold>' + '|'.repeat(1 + i * 6)).join('\n'),
};

interface State {
  text: string;
  mode: Mode;
  target: number;
  width: number;
  viewer: number;
  format: 'tellraw' | 'mini' | 'java';
  values: Record<string, string>;
}
const state: State = { text: PRESETS.Welcome, mode: 'centric', target: 160, width: 320, viewer: 320, format: 'tellraw', values: { '%player_name%': 'Alex', '%vault_rank%': '&6&l[VIP]', '{coins}': '1,250' } };

const encode = (s: State) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function restore() {
  try {
    const raw = atob(location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    const saved = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    if (typeof saved.text === 'string') state.text = saved.text.slice(0, 4000);
    for (const key of ['target', 'width', 'viewer'] as const) if (Number.isFinite(saved[key])) state[key] = Math.max(40, Math.min(320, saved[key]));
    if (saved.values && typeof saved.values === 'object')
      for (const [k, v] of Object.entries(saved.values).slice(0, 40)) if (typeof v === 'string') state.values[k] = v.slice(0, 200);
    if (['centric', 'classic', 'none'].includes(saved.mode)) state.mode = saved.mode;
    if (['tellraw', 'mini', 'java'].includes(saved.format)) state.format = saved.format;
  } catch {
    /* no or unreadable hash: keep the defaults */
  }
}

let toastTimer = 0;
function toast(message: string) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => $('toast').classList.remove('show'), 1600);
}
const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast(`${what} copied`),
    () => toast('Copying was blocked; select the text instead'),
  );

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function start() {
  const [widths, data] = await Promise.all([
    fetch('data/widths.bin').then(async (r) => inflate(new Uint8Array(await r.arrayBuffer()), 'gzip')),
    fetch('data/glyphs.json').then((r) => r.json()),
  ]);
  const metrics = new Metrics(widths);
  const glyphs = new Glyphs(data);
  let lines: Line[] = [];

  let shown = '';
  let placeholders: string[] = [];
  /** One input per placeholder in the message; rebuilt only when the set changes, so typing keeps focus. */
  function placeholderInputs() {
    placeholders = find(parse(state.text));
    const key = JSON.stringify(placeholders);
    if (key === shown) return;
    shown = key;
    $('values').hidden = !placeholders.length;
    $('value-rows').replaceChildren(
      ...placeholders.map((name) => {
        const row = document.createElement('label');
        const field = Object.assign(document.createElement('input'), { type: 'text', value: state.values[name] ?? '', placeholder: 'unresolved', spellcheck: false });
        field.addEventListener('input', () => {
          if (field.value) state.values[name] = field.value;
          else delete state.values[name];
          render();
        });
        row.append(Object.assign(document.createElement('code'), { textContent: name }), field);
        return row;
      }),
    );
  }

  function render() {
    placeholderInputs();
    lines = layout(state.text, metrics, { target: state.target, chatWidth: state.width, mode: state.mode, values: state.values });
    draw($<HTMLCanvasElement>('chat'), $('stage').clientWidth, lines, metrics, glyphs, {
      target: state.target,
      viewer: state.viewer,
      guides: $<HTMLInputElement>('guides').checked,
      pads: $<HTMLInputElement>('pads').checked,
    });
    for (const id of ['target', 'width', 'viewer'] as const) {
      $<HTMLInputElement>(id).value = String(state[id]);
      $(`${id}-out`).textContent = `${state[id]}px`;
    }
    for (const [group, key] of [['mode', state.mode], ['format', state.format]] as const)
      $(group).querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
        const on = b.dataset[group] === key;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
    table();
    exportView();
    history.replaceState(null, '', '#' + encode(state));
  }

  function table() {
    let worst = 0;
    $('lines').innerHTML = lines
      .map((l) => {
        const plain = l.chars.map((c) => c.ch).join('').trim();
        const text = plain ? escapeHtml(plain) : l.chars.length ? '<em>rule</em>' : '<em>blank</em>';
        if (l.offset === null) return `<tr><td>${text}</td><td class="num">0</td><td class="num">0</td><td></td><td></td></tr>`;
        worst = Math.max(worst, Math.abs(l.offset));
        const grade = Math.abs(l.offset) <= 0.5 ? 'good' : 'bad';
        const size = Math.min(50, (Math.abs(l.offset) / 16) * 50);
        const built = state.mode === 'none' ? '—' : `${l.spaces} space${l.spaces === 1 ? '' : 's'}${l.pixels ? ` + ${l.pixels} joiner${l.pixels === 1 ? '' : 's'}` : ''}`;
        const wraps = l.padding + l.width > state.viewer ? ' <span class="bad">wraps</span>' : '';
        return `<tr><td>${text}</td><td class="num">${l.width}</td><td class="num">${l.padding}</td><td>${built}${wraps}</td>
          <td><span class="meter"><i class="${grade}" style="left:${l.offset < 0 ? 50 - size : 50}%;width:${size}%"></i></span><span class="${grade}">${l.offset > 0 ? '+' : ''}${l.offset}px</span></td></tr>`;
      })
      .join('');
    $('summary').textContent = `Worst line: ${worst}px off a ${state.target}px target`;
  }

  function exportView() {
    const value = state.format === 'tellraw' ? tellraw(lines) : state.format === 'mini' ? miniMessage(lines) : javaSnippet(state.text.replace(/\n/g, '<newline>'), state.target, state.width, placeholders);
    $('export').textContent = value;
    $('export-note').textContent =
      state.format === 'tellraw'
        ? value.length > 256 ? `${value.length} characters: too long for the chat box. Paste it into a command block or the server console.` : 'Paste into chat or the server console.'
        : state.format === 'mini'
          ? 'The string contains invisible U+200C characters. Copy it with the button so none are lost.'
          : 'Add the library: see the README on GitHub. Pass MiniMessage, not legacy codes, to deserialize().';
  }

  // Controls
  input.value = state.text;
  input.addEventListener('input', () => ((state.text = input.value), render()));
  for (const id of ['target', 'width', 'viewer'] as const) $<HTMLInputElement>(id).addEventListener('input', (e) => ((state[id] = +(e.target as HTMLInputElement).value), render()));
  for (const id of ['guides', 'pads']) $(id).addEventListener('change', render);
  for (const group of ['mode', 'format'] as const) {
    const buttons = [...$(group).querySelectorAll<HTMLButtonElement>('button')];
    const select = (b: HTMLButtonElement) => ((state[group] = b.dataset[group] as never), render());
    buttons.forEach((b, i) => {
      b.addEventListener('click', () => select(b));
      b.addEventListener('keydown', (e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        const next = buttons[(i + step + buttons.length) % buttons.length];
        select(next);
        next.focus();
      });
    });
  }
  for (const [name, text] of Object.entries(PRESETS)) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    b.addEventListener('click', () => ((state.text = input.value = text), render()));
    $('presets').append(b);
  }
  const wrapSelection = (open: string, close: string) => {
    const { selectionStart: a, selectionEnd: b, value } = input;
    input.setRangeText(open + value.slice(a, b) + close, a, b, 'end');
    input.focus();
    if (a === b) input.setSelectionRange(a + open.length, a + open.length);
    state.text = input.value;
    render();
  };
  for (const [label, tag] of [['Bold', 'b'], ['Italic', 'i'], ['Underline', 'u'], ['Strike', 'st']]) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
    b.addEventListener('click', () => wrapSelection(`<${tag}>`, `</${tag}>`));
    $('toolbar').append(b);
  }
  for (const [name, hex] of Object.entries(COLORS)) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'swatch', title: name });
    b.setAttribute('aria-label', name);
    b.style.background = hex;
    b.addEventListener('click', () => wrapSelection(`<${name}>`, `</${name}>`));
    $('toolbar').append(b);
  }
  $('copy').addEventListener('click', () => copy($('export').textContent!, 'Export'));
  $('share').addEventListener('click', () => copy(location.href, 'Link'));
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') copy($('export').textContent!, 'Export');
  });
  for (const command of [
    '/tellraw @s ["|",{"text":"\\u200c\\u200c\\u200c\\u200c","bold":true},"|"]',
    '/tellraw @s ["|",{"text":" ","bold":false},"|"]',
  ]) {
    const row = document.createElement('div');
    const code = Object.assign(document.createElement('code'), { textContent: command });
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copy' });
    b.addEventListener('click', () => copy(command, 'Command'));
    row.append(code, b);
    $('calibrate').append(row);
  }
  new ResizeObserver(render).observe($('stage'));
  window.addEventListener('hashchange', () => (restore(), (input.value = state.text), (shown = ''), render()));
  render();

  async function textures(wholeJar: boolean) {
    $('full-jar').hidden = true;
    $('status').textContent = wholeJar ? 'Downloading the client jar…' : 'Fetching font textures from Mojang…';
    try {
      await glyphs.load(wholeJar);
      $('status').textContent = `Minecraft ${data.version} default font`;
    } catch (error) {
      $('status').textContent = `Font textures are unavailable (${(error as Error).message}). Widths and layout are still exact.`;
      $('full-jar').hidden = false;
    }
    render();
  }
  $('full-jar').addEventListener('click', () => textures(true));
  await textures(false);
}

restore();
start().catch((error) => {
  $('status').textContent = `The playground could not start: ${error.message}`;
});
