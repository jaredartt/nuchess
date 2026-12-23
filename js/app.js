import { LINES, GROUPS } from './book.js';
import { icon } from './icons.js';
import { trainer, pickLine } from './trainer.js';
import { settings, saveSettings, applyTheme, session, authenticate, logout, sync, lineState, dayStreak, onChange } from './store.js';
import * as store from './store.js';

const view = document.getElementById('view');
let cleanup;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mastered = (l) => lineState(l.id).streak >= 2;
const gem = (p, label) => `<span class="gem" style="--p:${p}"><b>${label}</b></span>`;
const pct = (ls) => Math.round((ls.filter((l) => lineState(l.id).clean > 0).length / ls.length) * 100);

function home() {
  const p = pct(LINES), s = dayStreak();
  view.innerHTML = `<div class="page">
    <div class="top"><h1>Learn</h1><span class="chip">${icon('flame')}${s ? `${s} day streak` : 'Start a streak'}</span></div>
    ${session() ? '' : '<p class="small muted" style="margin-top:6px"><a href="#/settings" style="color:var(--blue)">Sign in</a> to keep your progress on every device.</p>'}
    <h2>Openings</h2>
    <a class="card" href="#/scotch">${gem(p, p + '%')}<span class="grow"><b>Scotch Game</b><br><span class="muted small">1.e4 e5 2.Nf3 Nc6 3.d4 · ${LINES.length} lines</span></span></a>
    <h2>Endgames</h2>
    <div class="card soon">${gem(0, '')}<span class="grow"><b>Coming next</b><br><span class="muted small">King and pawn, rook endings</span></span></div>
  </div>`;
}

function scotch() {
  const due = LINES.filter((l) => lineState(l.id).runs && lineState(l.id).due <= Date.now()).length;
  view.innerHTML = `<div class="page">
    <div class="trainhead"><a class="back" href="#/" aria-label="Back">${icon('chevron-left')}</a><h1>Scotch Game</h1></div>
    <p class="muted">You play White and break the centre open on move 3. Learn each line, then drill them from memory.</p>
    <div class="row" style="margin-top:14px"><a class="btn primary" id="practice" href="#/scotch">${icon('player-play')}Practice${due ? ` · ${due} due` : ''}</a>
      <a class="btn" href="#/train/learn/${(LINES.find((l) => !lineState(l.id).runs) || LINES[0]).id}">${icon('school')}Continue</a></div>
    ${GROUPS.map((g) => `<h2>${esc(g)}</h2>${LINES.filter((l) => l.group === g).map((l) => {
      const st = lineState(l.id);
      return `<a class="line" href="#/train/learn/${l.id}"><i class="node ${mastered(l) ? 'done' : st.runs ? 'seen' : ''}"></i>
        <span class="grow"><span class="name">${esc(l.name)}</span><span class="moves">${esc(l.preview)}</span></span>
        ${st.runs && st.due <= Date.now() ? '<span class="due">Review</span>' : ''}</a>`;
    }).join('')}`).join('')}
    <p class="small muted" style="margin-top:22px">Diamonds: hollow = new, blue outline = seen, solid = two clean runs in a row.</p>
  </div>`;
  view.querySelector('#practice').onclick = (e) => { e.preventDefault(); location.hash = `#/train/practice/${pickLine().id}`; };
}

function settingsPage() {
  const s = session();
  view.innerHTML = `<div class="page">
    <h1>Settings</h1>
    <h2>Theme</h2>
    <div class="seg">${['system', 'light', 'dark'].map((t) => `<button data-theme-opt="${t}" class="${settings.theme === t ? 'on' : ''}">${icon({ system: 'device-mobile', light: 'sun', dark: 'moon' }[t])}${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <h2>Board</h2>
    <div class="setting"><span class="lbl">${icon('volume')}Sounds</span><button class="switch ${settings.sound ? 'on' : ''}" data-flag="sound" role="switch" aria-checked="${settings.sound}" aria-label="Sounds"></button></div>
    <div class="setting"><span class="lbl">${icon('arrow-up-right')}Guide arrows in Learn</span><button class="switch ${settings.arrows ? 'on' : ''}" data-flag="arrows" role="switch" aria-checked="${settings.arrows}" aria-label="Guide arrows"></button></div>
    <h2>Account</h2>
    ${s ? `<p>${esc(s.email)}</p><p class="small muted" id="sync">${store.syncState === 'offline' ? 'Offline: saved on this device, will sync later.' : 'Progress is saved to your account.'}</p>
      <button class="btn" id="out" style="margin-top:12px">${icon('logout')}Sign out</button>`
    : `<form id="auth" novalidate>
        <input name="email" type="email" autocomplete="username" placeholder="Email" aria-label="Email" required>
        <input name="password" type="password" autocomplete="current-password" placeholder="Password (8+ characters)" aria-label="Password" required minlength="8">
        <div class="err" role="alert"></div>
        <div class="row"><button class="btn" type="submit" value="signup">${icon('user-plus')}Create account</button><button class="btn primary" type="submit" value="login">${icon('login-2')}Sign in</button></div>
      </form>`}
    <p class="small muted" style="margin-top:28px">Engine: <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a> · Board: <a href="https://github.com/lichess-org/chessground">chessground</a> · Rules: <a href="https://github.com/jhlywa/chess.js">chess.js</a> · Move sources: <a href="https://github.com/jaredartt/nuchess/blob/main/SOURCES.md">SOURCES.md</a></p>
  </div>`;
  view.querySelectorAll('[data-theme-opt]').forEach((b) => (b.onclick = () => {
    saveSettings({ theme: b.dataset.themeOpt });
    view.querySelectorAll('[data-theme-opt]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  view.querySelectorAll('[data-flag]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.flag;
    saveSettings({ [k]: !settings[k] });
    b.classList.toggle('on', settings[k]);
    b.setAttribute('aria-checked', settings[k]);
  }));
  view.querySelector('#out')?.addEventListener('click', async () => { await logout(); settingsPage(); });
  const form = view.querySelector('#auth');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const mode = e.submitter?.value || 'login';
    const { email, password } = Object.fromEntries(new FormData(form));
    const err = form.querySelector('.err');
    if (!/^\S+@\S+\.\S+$/.test(email)) return (err.textContent = 'Enter a valid email.');
    if (password.length < 8) return (err.textContent = 'Use at least 8 characters.');
    err.textContent = '';
    form.querySelectorAll('button').forEach((b) => (b.disabled = true));
    try {
      await authenticate(mode, email, password);
      settingsPage();
    } catch (ex) {
      err.textContent = ex.message === 'Failed to fetch' ? 'Could not reach the server.' : ex.message;
      form.querySelectorAll('button').forEach((b) => (b.disabled = false));
    }
  });
}

function route() {
  cleanup?.();
  cleanup = null;
  const [, page = '', mode, id] = location.hash.split('/');
  view.innerHTML = '';
  scrollTo(0, 0);
  if (page === 'train' && LINES.some((l) => l.id === id)) cleanup = trainer(view, { mode: mode === 'practice' ? 'practice' : 'learn', lineId: id });
  else if (page === 'explore') cleanup = trainer(view, { mode: 'analyse' });
  else if (page === 'scotch') scotch();
  else if (page === 'settings') settingsPage();
  else home();
  const tab = page === 'settings' || page === 'explore' ? page : 'home';
  document.querySelectorAll('#nav [data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
}

applyTheme();
addEventListener('hashchange', route);
onChange(() => { const p = location.hash.split('/')[1]; if (!p) home(); });
route();
sync();
addEventListener('online', sync);
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
