'use strict';
// Privacy-safe portal & game analytics: never persists raw IPs or User-Agent strings.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { atomic, readJSON } = require('./admin-common');

const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const MAX_DAYS = 90;
const BOT_RE = /bot|crawler|spider|headless|healthcheck|uptime|curl|wget|python-urllib|node-fetch|BillionArcade-TunnelCheck/i;

function todayKey(now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createAnalytics({ root, trustedClientAddress } = {}) {
  const file = path.join(root, 'data', 'analytics.json');
  const salt = crypto.randomBytes(16).toString('hex');
  const online = new Map(); // visitorHash -> lastSeenMs
  let seenDate = todayKey(), seenToday = new Set();
  let dirty = false, flushTimer = null;

  let data = { totalVisits: 0, daily: {}, games: {}, pages: {}, updatedAt: new Date().toISOString() };
  try {
    if (fs.existsSync(file)) {
      const loaded = readJSON(file);
      if (loaded && typeof loaded === 'object') {
        data.totalVisits = Number(loaded.totalVisits) || 0;
        if (loaded.daily && typeof loaded.daily === 'object') data.daily = loaded.daily;
        if (loaded.games && typeof loaded.games === 'object') data.games = loaded.games;
        if (loaded.pages && typeof loaded.pages === 'object') data.pages = loaded.pages;
        if (typeof loaded.updatedAt === 'string') data.updatedAt = loaded.updatedAt;
      }
    }
  } catch {}

  function prune() {
    const cutoff = Date.now() - ONLINE_WINDOW_MS;
    for (const [k, ts] of online) if (ts < cutoff) online.delete(k);
    const keys = Object.keys(data.daily).sort();
    while (keys.length > MAX_DAYS) delete data.daily[keys.shift()];
  }

  function flush() {
    if (!dirty) return;
    dirty = false;
    prune();
    data.updatedAt = new Date().toISOString();
    try { atomic(file, JSON.stringify(data)); } catch {}
  }

  function scheduleFlush() {
    dirty = true;
    if (flushTimer) return;
    flushTimer = setTimeout(() => { flushTimer = null; flush(); }, 5000);
    flushTimer.unref?.();
  }

  function visitorHash(req, day) {
    const ip = (trustedClientAddress && req ? trustedClientAddress(req, 'games') : null) || req?.socket?.remoteAddress || 'local';
    const ua = String(req?.headers?.['user-agent'] || '').slice(0, 120);
    return crypto.createHash('sha256').update(`${salt}|${day}|${ip}|${ua}`).digest('hex').slice(0, 16);
  }

  function record({ kind, id = '', req = null } = {}) {
    if (req && req.method && req.method !== 'GET') return;
    const ua = String(req?.headers?.['user-agent'] || '');
    if (ua && BOT_RE.test(ua)) return;
    const day = todayKey();
    if (day !== seenDate) { seenDate = day; seenToday = new Set(); }
    const vh = visitorHash(req, day);
    const now = Date.now();
    online.set(vh, now);
    if (!data.daily[day]) data.daily[day] = { visits: 0, unique: 0 };
    data.daily[day].visits += 1;
    if (!seenToday.has(vh)) {
      seenToday.add(vh);
      data.daily[day].unique += 1;
    }
    data.totalVisits += 1;
    if (kind === 'game' && id) data.games[id] = (Number(data.games[id]) || 0) + 1;
    if (kind === 'page' && id) data.pages[id] = (Number(data.pages[id]) || 0) + 1;
    scheduleFlush();
  }

  function snapshot() {
    prune();
    const day = todayKey();
    const today = data.daily[day] || { visits: 0, unique: 0 };
    const daily = Object.keys(data.daily).sort().slice(-30).map(date => ({
      date,
      visits: Number(data.daily[date]?.visits) || 0,
      unique: Number(data.daily[date]?.unique) || 0,
    }));
    const topGames = Object.entries(data.games)
      .map(([id, visits]) => ({ id, visits: Number(visits) || 0 }))
      .sort((a, b) => b.visits - a.visits || a.id.localeCompare(b.id));
    const pages = Object.entries(data.pages)
      .map(([slug, visits]) => ({ slug, visits: Number(visits) || 0 }))
      .sort((a, b) => b.visits - a.visits || a.slug.localeCompare(b.slug));
    return {
      onlineNow: online.size,
      todayDate: day,
      todayVisits: Number(today.visits) || 0,
      todayUnique: Number(today.unique) || 0,
      totalVisits: Number(data.totalVisits) || 0,
      daily,
      topGames,
      pages,
      updatedAt: data.updatedAt,
    };
  }

  return { record, snapshot, flush };
}

module.exports = { createAnalytics };
