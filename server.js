const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const root = path.resolve(process.cwd());
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, 'trust-surfer.db');

const db = new DatabaseSync(dbPath, { timeout: 5000 });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    avatar_data TEXT NOT NULL DEFAULT '',
    gold INTEGER NOT NULL DEFAULT 50,
    last_gold_tick_ms INTEGER NOT NULL,
    total_runs INTEGER NOT NULL DEFAULT 0,
    best_score INTEGER NOT NULL DEFAULT 0,
    best_time_ms INTEGER NOT NULL DEFAULT 0,
    best_no_coin_ms INTEGER NOT NULL DEFAULT 0,
    selected_char TEXT NOT NULL DEFAULT 'cyber',
    selected_trail TEXT NOT NULL DEFAULT 'none',
    owned_chars_json TEXT NOT NULL DEFAULT '["cyber"]',
    owned_items_json TEXT NOT NULL DEFAULT '["skin_cyber_classic"]',
    settings_json TEXT NOT NULL DEFAULT '{"sound":true,"highQuality":true}',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen_ms INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const CATALOG = {
  characters: {
    cyber: { id: 'cyber', name: 'Cyber Surfer', price: 0, kind: 'character' },
    volt: { id: 'volt', name: 'Volt Block', price: 120, kind: 'character' },
    phantom: { id: 'phantom', name: 'Phantom Vox', price: 240, kind: 'character' },
    blaze: { id: 'blaze', name: 'Blaze Striker', price: 380, kind: 'character' }
  },
  cosmetics: {
    skin_cyber_classic: { id: 'skin_cyber_classic', name: 'Pack Basique', price: 0, kind: 'cosmetic', slot: 'trail', value: 'none' },
    trail_cyan: { id: 'trail_cyan', name: 'Sillage Cyan', price: 90, kind: 'cosmetic', slot: 'trail', value: 'cyan' },
    trail_gold: { id: 'trail_gold', name: 'Sillage Or', price: 160, kind: 'cosmetic', slot: 'trail', value: 'gold' },
    trail_crimson: { id: 'trail_crimson', name: 'Sillage Rubis', price: 220, kind: 'cosmetic', slot: 'trail', value: 'crimson' }
  }
};

const GOLD_INTERVAL_MS = 30000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
const activeTabLease = new Map(); // userId -> { leaseId, expiresAt }

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexKey] = parts;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const testBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== testBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, testBuf);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  });
  return map;
}

function jsonResponse(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length > 1_500_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function syncUserGold(userRow, nowMs = Date.now(), hasActiveLease = false) {
  let gold = Number(userRow.gold || 0);
  let lastTick = Number(userRow.last_gold_tick_ms || nowMs);

  // Only accrue passive GOLD while user has an active session/lease (anti-multi-tab & anti-cheat)
  if (hasActiveLease && nowMs - lastTick >= GOLD_INTERVAL_MS) {
    const ticks = Math.floor((nowMs - lastTick) / GOLD_INTERVAL_MS);
    gold += ticks;
    lastTick += ticks * GOLD_INTERVAL_MS;
    db.prepare('UPDATE users SET gold = ?, last_gold_tick_ms = ? WHERE id = ?').run(gold, lastTick, userRow.id);
  } else if (hasActiveLease && nowMs - lastTick > GOLD_INTERVAL_MS * 4) {
    lastTick = nowMs - (nowMs % GOLD_INTERVAL_MS);
    db.prepare('UPDATE users SET last_gold_tick_ms = ? WHERE id = ?').run(lastTick, userRow.id);
  }

  const elapsedSinceTick = Math.max(0, Math.min(GOLD_INTERVAL_MS, nowMs - lastTick));
  const nextGoldInSec = Math.max(1, Math.ceil((GOLD_INTERVAL_MS - elapsedSinceTick) / 1000));
  return { gold, lastTick, nextGoldInSec };
}

function sanitizeUser(row, nowMs = Date.now(), hasActiveLease = false) {
  const goldInfo = syncUserGold(row, nowMs, hasActiveLease);
  const ownedChars = safeJsonArray(row.owned_chars_json, ['cyber']);
  const ownedItems = safeJsonArray(row.owned_items_json, ['skin_cyber_classic']);
  const settings = safeJsonObj(row.settings_json, { sound: true, highQuality: true });

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    avatarData: row.avatar_data || '',
    gold: goldInfo.gold,
    nextGoldInSec: goldInfo.nextGoldInSec,
    totalRuns: Number(row.total_runs || 0),
    bestScore: Number(row.best_score || 0),
    bestTimeMs: Number(row.best_time_ms || 0),
    bestNoCoinMs: Number(row.best_no_coin_ms || 0),
    selectedChar: row.selected_char || 'cyber',
    selectedTrail: row.selected_trail || 'none',
    ownedChars,
    ownedItems,
    settings
  };
}

function safeJsonArray(str, fallback) {
  try {
    const v = JSON.parse(str);
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function safeJsonObj(str, fallback) {
  try {
    const v = JSON.parse(str);
    return v && typeof v === 'object' ? { ...fallback, ...v } : fallback;
  } catch {
    return fallback;
  }
}

function getAuthenticatedUser(req, nowMs = Date.now()) {
  const cookies = parseCookies(req);
  const token = cookies.ts_session;
  if (!token) return null;

  const session = db.prepare('SELECT token, user_id, expires_at FROM sessions WHERE token = ?').get(token);
  if (!session || Number(session.expires_at) <= nowMs) {
    if (session) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  db.prepare('UPDATE sessions SET last_seen_ms = ? WHERE token = ?').run(nowMs, token);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  return user || null;
}

function checkLease(userId, leaseId, nowMs = Date.now()) {
  const cur = activeTabLease.get(userId);
  if (!cur || cur.expiresAt <= nowMs) return false;
  if (!leaseId) return true;
  return cur.leaseId === leaseId;
}

function claimLease(userId, leaseId, nowMs = Date.now()) {
  const cur = activeTabLease.get(userId);
  if (!cur || cur.expiresAt <= nowMs || cur.leaseId === leaseId) {
    activeTabLease.set(userId, { leaseId: leaseId || crypto.randomUUID(), expiresAt: nowMs + 45000 });
    return { granted: true, leaseId: activeTabLease.get(userId).leaseId };
  }
  return { granted: false, leaseId: cur.leaseId };
}

function sanitizeAvatar(avatarData) {
  if (!avatarData || typeof avatarData !== 'string') return '';
  if (avatarData.length > 420_000) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatarData)) return null;
  return avatarData;
}

const port = process.env.PORT || 10000;

http.createServer(async (req, res) => {
  const nowMs = Date.now();
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const pathname = parsedUrl.pathname;

  if (pathname.startsWith('/api/')) {
    try {
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const username = String(body.username || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const confirmPassword = String(body.confirmPassword || '');
        const avatarCheck = sanitizeAvatar(body.avatarData || '');

        if (!/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
          return jsonResponse(res, 400, { error: 'Pseudo invalide (3-20 caractères alphanumériques, _ ou -).' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonResponse(res, 400, { error: 'Adresse e-mail invalide.' });
        }
        if (password.length < 6) {
          return jsonResponse(res, 400, { error: 'Mot de passe trop court (6 caractères minimum).' });
        }
        if (password !== confirmPassword) {
          return jsonResponse(res, 400, { error: 'La confirmation du mot de passe ne correspond pas.' });
        }
        if (avatarCheck === null) {
          return jsonResponse(res, 400, { error: 'Photo de profil invalide ou trop lourde.' });
        }

        const exists = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR email = ?').get(username, email);
        if (exists) {
          return jsonResponse(res, 409, { error: 'Ce nom d’utilisateur ou cet e-mail est déjà utilisé.' });
        }

        const pwHash = hashPassword(password);
        const info = db.prepare(`
          INSERT INTO users (username, display_name, email, password_hash, avatar_data, gold, last_gold_tick_ms, created_at)
          VALUES (?, ?, ?, ?, ?, 50, ?, ?)
        `).run(username, username, email, pwHash, avatarCheck, nowMs, nowMs);

        const token = crypto.randomBytes(32).toString('hex');
        db.prepare('INSERT INTO sessions (token, user_id, expires_at, last_seen_ms) VALUES (?, ?, ?, ?)').run(
          token,
          info.lastInsertRowid,
          nowMs + SESSION_TTL_MS,
          nowMs
        );

        const leaseId = crypto.randomUUID();
        activeTabLease.set(Number(info.lastInsertRowid), { leaseId, expiresAt: nowMs + 45000 });

        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
        return jsonResponse(
          res,
          201,
          { user: sanitizeUser(user, nowMs, true), leaseId },
          { 'Set-Cookie': `ts_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600` }
        );
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const identifier = String(body.identifier || '').trim();
        const password = String(body.password || '');
        if (!identifier || !password) {
          return jsonResponse(res, 400, { error: 'Identifiant et mot de passe requis.' });
        }

        const user = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)').get(
          identifier,
          identifier.toLowerCase()
        );
        if (!user || !verifyPassword(password, user.password_hash)) {
          return jsonResponse(res, 401, { error: 'Identifiants incorrects.' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        db.prepare('INSERT INTO sessions (token, user_id, expires_at, last_seen_ms) VALUES (?, ?, ?, ?)').run(
          token,
          user.id,
          nowMs + SESSION_TTL_MS,
          nowMs
        );

        const leaseId = crypto.randomUUID();
        activeTabLease.set(user.id, { leaseId, expiresAt: nowMs + 45000 });

        return jsonResponse(
          res,
          200,
          { user: sanitizeUser(user, nowMs, true), leaseId },
          { 'Set-Cookie': `ts_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600` }
        );
      }

      if (req.method === 'POST' && pathname === '/api/auth/recover') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const newPassword = String(body.newPassword || '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || newPassword.length < 6) {
          return jsonResponse(res, 400, { error: 'E-mail valide et nouveau mot de passe (6 car. min.) requis.' });
        }
        const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (!user) {
          return jsonResponse(res, 404, { error: 'Aucun compte associé à cet e-mail.' });
        }
        const pwHash = hashPassword(newPassword);
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(pwHash, user.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
        return jsonResponse(res, 200, { ok: true, message: 'Mot de passe mis à jour. Connectez-vous.' });
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        const cookies = parseCookies(req);
        if (cookies.ts_session) {
          db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.ts_session);
        }
        const user = getAuthenticatedUser(req, nowMs);
        if (user) activeTabLease.delete(user.id);
        return jsonResponse(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'ts_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' }
        );
      }

      const authUser = getAuthenticatedUser(req, nowMs);
      if (!authUser) {
        return jsonResponse(res, 401, { error: 'Non authentifié' });
      }

      if (req.method === 'GET' && pathname === '/api/me') {
        const reqLease = String(req.headers['x-tab-lease'] || '');
        const leaseRes = claimLease(authUser.id, reqLease, nowMs);
        return jsonResponse(res, 200, {
          user: sanitizeUser(authUser, nowMs, leaseRes.granted),
          leaseId: leaseRes.leaseId,
          activeInOtherTab: !leaseRes.granted
        });
      }

      if (req.method === 'POST' && pathname === '/api/gold/tick') {
        const body = await readJsonBody(req);
        const leaseId = String(body.leaseId || req.headers['x-tab-lease'] || '');
        const leaseRes = claimLease(authUser.id, leaseId, nowMs);
        const hasLease = leaseRes.granted || checkLease(authUser.id, leaseId, nowMs);
        return jsonResponse(res, 200, {
          user: sanitizeUser(authUser, nowMs, hasLease),
          leaseId: leaseRes.leaseId,
          activeInOtherTab: !hasLease
        });
      }

      if (req.method === 'PATCH' && pathname === '/api/profile') {
        const body = await readJsonBody(req);
        const displayName =
          typeof body.displayName === 'string' && body.displayName.trim().length >= 2 && body.displayName.trim().length <= 22
            ? body.displayName.trim()
            : authUser.display_name;

        let avatarData = authUser.avatar_data;
        if (typeof body.avatarData === 'string') {
          const checked = sanitizeAvatar(body.avatarData);
          if (checked === null) {
            return jsonResponse(res, 400, { error: 'Image de profil invalide ou trop volumineuse.' });
          }
          avatarData = checked;
        }

        const prevSettings = safeJsonObj(authUser.settings_json, { sound: true, highQuality: true });
        const nextSettings =
          body.settings && typeof body.settings === 'object'
            ? {
                sound: typeof body.settings.sound === 'boolean' ? body.settings.sound : prevSettings.sound,
                highQuality: typeof body.settings.highQuality === 'boolean' ? body.settings.highQuality : prevSettings.highQuality
              }
            : prevSettings;

        db.prepare('UPDATE users SET display_name = ?, avatar_data = ?, settings_json = ? WHERE id = ?').run(
          displayName,
          avatarData,
          JSON.stringify(nextSettings),
          authUser.id
        );

        const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id);
        return jsonResponse(res, 200, { user: sanitizeUser(updated, nowMs, true) });
      }

      if (req.method === 'POST' && pathname === '/api/shop/purchase') {
        const body = await readJsonBody(req);
        const itemId = String(body.itemId || '');
        const leaseId = String(body.leaseId || req.headers['x-tab-lease'] || '');
        const hasLease = checkLease(authUser.id, leaseId, nowMs) || claimLease(authUser.id, leaseId, nowMs).granted;

        const charItem = CATALOG.characters[itemId];
        const cosItem = CATALOG.cosmetics[itemId];
        const entry = charItem || cosItem;
        if (!entry) {
          return jsonResponse(res, 404, { error: 'Article introuvable.' });
        }

        db.exec('BEGIN');
        try {
          const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id);
          const goldInfo = syncUserGold(fresh, nowMs, hasLease);
          const ownedChars = safeJsonArray(fresh.owned_chars_json, ['cyber']);
          const ownedItems = safeJsonArray(fresh.owned_items_json, ['skin_cyber_classic']);

          const alreadyOwned = entry.kind === 'character' ? ownedChars.includes(entry.id) : ownedItems.includes(entry.id);
          if (alreadyOwned) {
            db.exec('ROLLBACK');
            return jsonResponse(res, 409, { error: 'Objet déjà possédé.' });
          }

          if (goldInfo.gold < entry.price) {
            db.exec('ROLLBACK');
            return jsonResponse(res, 400, { error: 'Solde GOLD insuffisant.' });
          }

          const newGold = goldInfo.gold - entry.price;
          if (entry.kind === 'character') {
            ownedChars.push(entry.id);
            db.prepare('UPDATE users SET gold = ?, last_gold_tick_ms = ?, owned_chars_json = ?, selected_char = ? WHERE id = ?').run(
              newGold,
              goldInfo.lastTick,
              JSON.stringify(ownedChars),
              entry.id,
              authUser.id
            );
          } else {
            ownedItems.push(entry.id);
            const nextTrail = entry.slot === 'trail' ? entry.value : fresh.selected_trail;
            db.prepare('UPDATE users SET gold = ?, last_gold_tick_ms = ?, owned_items_json = ?, selected_trail = ? WHERE id = ?').run(
              newGold,
              goldInfo.lastTick,
              JSON.stringify(ownedItems),
              nextTrail,
              authUser.id
            );
          }

          db.exec('COMMIT');
          const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id);
          return jsonResponse(res, 200, { user: sanitizeUser(updated, nowMs, true) });
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      }

      if (req.method === 'POST' && pathname === '/api/shop/equip') {
        const body = await readJsonBody(req);
        const itemId = String(body.itemId || '');
        const ownedChars = safeJsonArray(authUser.owned_chars_json, ['cyber']);
        const ownedItems = safeJsonArray(authUser.owned_items_json, ['skin_cyber_classic']);

        if (CATALOG.characters[itemId]) {
          if (!ownedChars.includes(itemId)) {
            return jsonResponse(res, 403, { error: 'Personnage non débloqué.' });
          }
          db.prepare('UPDATE users SET selected_char = ? WHERE id = ?').run(itemId, authUser.id);
        } else if (CATALOG.cosmetics[itemId]) {
          if (!ownedItems.includes(itemId)) {
            return jsonResponse(res, 403, { error: 'Objet cosmétique non possédé.' });
          }
          const cos = CATALOG.cosmetics[itemId];
          if (cos.slot === 'trail') {
            db.prepare('UPDATE users SET selected_trail = ? WHERE id = ?').run(cos.value, authUser.id);
          }
        } else {
          return jsonResponse(res, 404, { error: 'Élément inconnu.' });
        }

        const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id);
        return jsonResponse(res, 200, { user: sanitizeUser(updated, nowMs, true) });
      }

      if (req.method === 'POST' && pathname === '/api/runs/submit') {
        const body = await readJsonBody(req);
        const score = Math.max(0, Math.min(50_000_000, Math.floor(Number(body.score || 0))));
        const timeMs = Math.max(0, Math.min(86_400_000, Math.floor(Number(body.timeMs || 0))));
        const noCoinMs = Math.max(0, Math.min(timeMs, Math.floor(Number(body.noCoinMs || 0))));

        const nextTotalRuns = Number(authUser.total_runs || 0) + 1;
        const nextBestScore = Math.max(Number(authUser.best_score || 0), score);
        const nextBestTime = Math.max(Number(authUser.best_time_ms || 0), timeMs);
        const nextBestNoCoin = Math.max(Number(authUser.best_no_coin_ms || 0), noCoinMs);

        db.prepare(`
          UPDATE users
          SET total_runs = ?, best_score = ?, best_time_ms = ?, best_no_coin_ms = ?
          WHERE id = ?
        `).run(nextTotalRuns, nextBestScore, nextBestTime, nextBestNoCoin, authUser.id);

        const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id);
        return jsonResponse(res, 200, { user: sanitizeUser(updated, nowMs, true) });
      }

      if (req.method === 'GET' && pathname === '/api/leaderboard') {
        const byNoCoin = db.prepare(`
          SELECT id, username, display_name, avatar_data, best_no_coin_ms, best_score, best_time_ms, total_runs
          FROM users
          ORDER BY best_no_coin_ms DESC, best_score DESC
          LIMIT 25
        `).all();

        const byScore = db.prepare(`
          SELECT id, username, display_name, avatar_data, best_score, best_time_ms, best_no_coin_ms, total_runs
          FROM users
          ORDER BY best_score DESC, best_time_ms DESC
          LIMIT 25
        `).all();

        const byTime = db.prepare(`
          SELECT id, username, display_name, avatar_data, best_time_ms, best_score, best_no_coin_ms, total_runs
          FROM users
          ORDER BY best_time_ms DESC, best_score DESC
          LIMIT 25
        `).all();

        return jsonResponse(res, 200, {
          byNoCoin,
          byScore,
          byTime
        });
      }

      return jsonResponse(res, 404, { error: 'Route API introuvable' });
    } catch (err) {
      return jsonResponse(res, 500, { error: err.message || 'Erreur serveur' });
    }
  }

  let rawUrl = pathname;
  let decoded;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Bad request');
  }

  if (decoded === '/' || decoded === '') decoded = '/index.html';
  const relPath = decoded.replace(/^\/+/, '');
  const filePath = path.resolve(root, relPath);
  const relToRoot = path.relative(root, filePath);

  if (!relToRoot || relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, '0.0.0.0', () => {
  console.log('TRUST SURFER server listening on port ' + port);
});