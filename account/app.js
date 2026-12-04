'use strict';
(async () => {
  try {
    const r = await fetch('/api/site', { cache: 'no-store' });
    if (!r.ok) return;
    const site = await r.json();
    const base = (site.portalUrl || 'http://127.0.0.1:18188').replace(/\/+$/, '');
    const p = document.getElementById('portalLink');
    const s = document.getElementById('studentHubBtn');
    const t = document.getElementById('teacherStudioBtn');
    if (p) p.href = base + '/';
    if (s) s.href = base + '/';
    if (t) t.href = base + '/teacher';
  } catch {}
})();
