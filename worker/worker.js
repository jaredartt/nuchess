// Nuchess API: email accounts + progress, on Cloudflare Workers + D1.
// The browser stretches the password (PBKDF2, 310k rounds) before sending it;
// the server only ever stores a salted SHA-256 of that derived key.
const ORIGINS = [/^https:\/\/jaredartt\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const MAX_USERS = 10;
const SESSION_DAYS = 180;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)));

async function limited(db, key) {
  const now = Date.now();
  const row = await db.prepare(
    'INSERT INTO attempts (key, n, reset) VALUES (?1, 1, ?2) ' +
    'ON CONFLICT(key) DO UPDATE SET n = CASE WHEN reset < ?3 THEN 1 ELSE n + 1 END, ' +
    'reset = CASE WHEN reset < ?3 THEN ?2 ELSE reset END RETURNING n').bind(key, now + 15 * 60e3, now).first();
  return row.n > 20;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = ORIGINS.some((r) => r.test(origin)) ? {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin',
    } : {};
    const send = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const path = new URL(req.url).pathname;
    const db = env.DB;
    try {
      if (path === '/health') return send({ ok: true });

      if (req.method === 'POST' && (path === '/signup' || path === '/login')) {
        const { email: raw, key } = await req.json();
        const email = String(raw || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return send({ error: 'Enter a valid email.' }, 400);
        if (!/^[0-9a-f]{64}$/.test(key || '')) return send({ error: 'Bad request.' }, 400);
        if (await limited(db, req.headers.get('CF-Connecting-IP') + '|' + email)) return send({ error: 'Too many tries. Wait 15 minutes.' }, 429);
        let user = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
        if (path === '/signup') {
          if (user) return send({ error: 'That email already has an account. Sign in instead.' }, 409);
          const { n } = await db.prepare('SELECT COUNT(*) AS n FROM users').first();
          if (n >= MAX_USERS) return send({ error: 'Sign-ups are closed.' }, 403);
          const salt = rand();
          user = await db.prepare('INSERT INTO users (email, salt, hash, created) VALUES (?, ?, ?, ?) RETURNING *')
            .bind(email, salt, await sha(salt + key), Date.now()).first();
        } else if (!user || (await sha(user.salt + key)) !== user.hash) {
          return send({ error: 'Wrong email or password.' }, 401);
        }
        const token = rand();
        await db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)')
          .bind(await sha(token), user.id, Date.now() + SESSION_DAYS * 864e5).run();
        return send({ token, email });
      }

      const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
      const session = token && await db.prepare('SELECT user_id FROM sessions WHERE token = ? AND expires > ?')
        .bind(await sha(token), Date.now()).first();
      if (!session) return send({ error: 'Signed out.' }, 401);

      if (path === '/logout' && req.method === 'POST') {
        await db.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(token)).run();
        return send({ ok: true });
      }
      if (path === '/progress' && req.method === 'GET') {
        const row = await db.prepare('SELECT data FROM progress WHERE user_id = ?').bind(session.user_id).first();
        return send({ data: row ? JSON.parse(row.data) : null });
      }
      if (path === '/progress' && req.method === 'PUT') {
        const text = await req.text();
        if (text.length > 200_000) return send({ error: 'Too large.' }, 413);
        const { data } = JSON.parse(text);
        await db.prepare('INSERT INTO progress (user_id, data, updated) VALUES (?1, ?2, ?3) ' +
          'ON CONFLICT(user_id) DO UPDATE SET data = ?2, updated = ?3')
          .bind(session.user_id, JSON.stringify(data ?? {}), Date.now()).run();
        return send({ ok: true });
      }
      return send({ error: 'Not found.' }, 404);
    } catch (e) {
      console.error(e.stack || e);
      return send({ error: 'Server error.' }, 500);
    }
  },
};
