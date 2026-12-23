// Settings, progress and account sync. Works offline; syncs when signed in.
export const API = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:8787'
  : 'https://nuchess-api.artistacademy.workers.dev';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const settings = { theme: 'system', sound: true, arrows: true, ...read('nu.settings', {}) };
export const session = () => read('nu.session', null);
export let progress = { lines: {}, streak: { day: '', n: 0 }, ...read('nu.progress', {}) };

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((f) => f());

export function saveSettings(patch) {
  Object.assign(settings, patch);
  write('nu.settings', settings);
  applyTheme();
}
export function applyTheme() {
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#121317' : '#f6f6f4';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

export const lineState = (id) => progress.lines[id] || { runs: 0, clean: 0, streak: 0, due: 0, t: 0 };
const DAYS = [0, 1, 3, 7, 16, 35];
const today = (offset = 0) => new Date(Date.now() - offset * 864e5).toLocaleDateString('en-CA');

/** Record a finished line. `clean` = no mistakes and no hints. */
export function recordRun(id, clean) {
  const s = { ...lineState(id) };
  s.runs++;
  if (clean) { s.clean++; s.streak++; } else s.streak = 0;
  s.due = Date.now() + DAYS[Math.min(s.streak, DAYS.length - 1)] * 864e5;
  s.t = Date.now();
  progress.lines[id] = s;
  const st = progress.streak;
  if (st.day !== today()) progress.streak = { day: today(), n: st.day === today(1) ? st.n + 1 : 1 };
  persist();
}
export const dayStreak = () => ([today(), today(1)].includes(progress.streak.day) ? progress.streak.n : 0);

function merge(a, b) {
  const lines = { ...a.lines };
  for (const [k, v] of Object.entries(b?.lines || {})) if (!lines[k] || v.t > lines[k].t) lines[k] = v;
  const s = [a.streak, b?.streak].filter(Boolean).sort((x, y) => y.day.localeCompare(x.day) || y.n - x.n)[0];
  return { lines, streak: s };
}

export let syncState = 'local';
let timer;
function persist() {
  write('nu.progress', progress);
  emit();
  clearTimeout(timer);
  timer = setTimeout(sync, 800);
}

async function call(path, opts = {}) {
  const s = session();
  const res = await fetch(API + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(s && { Authorization: `Bearer ${s.token}` }) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && s && path === '/progress') { localStorage.removeItem('nu.session'); emit(); }
    throw new Error(body.error || 'Could not reach the server.');
  }
  return body;
}

export async function sync() {
  if (!session()) { syncState = 'local'; return; }
  try {
    const { data } = await call('/progress');
    progress = merge(progress, data);
    write('nu.progress', progress);
    await call('/progress', { method: 'PUT', body: JSON.stringify({ data: progress }) });
    syncState = 'synced';
  } catch { syncState = 'offline'; }
  emit();
}

async function derive(email, password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: enc.encode('nuchess:' + email) }, base, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function authenticate(mode, email, password) {
  email = email.trim().toLowerCase();
  const key = await derive(email, password);
  const out = await call('/' + mode, { method: 'POST', body: JSON.stringify({ email, key }) });
  // Never mix one person's progress into another's account on a shared device.
  const owner = read('nu.owner', null);
  if (owner && owner !== out.email) progress = { lines: {}, streak: { day: '', n: 0 } };
  write('nu.owner', out.email);
  write('nu.session', out);
  await sync();
}

export async function logout() {
  await sync();
  await call('/logout', { method: 'POST' }).catch(() => {});
  localStorage.removeItem('nu.session');
  syncState = 'local';
  emit();
}
