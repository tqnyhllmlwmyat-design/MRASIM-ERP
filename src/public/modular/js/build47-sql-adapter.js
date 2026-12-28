/* MRASIM ERP — Build 47 SQLite/MySQL Live API Adapter (CSP-safe, Zero JSON-as-DB) */
(function () {
  'use strict';

  const CACHE_KEY = 'mrasim_build47_sql_offline_cache_v1';
  let csrfToken = '';
  let lastDriver = 'sqlite';

  function apiBase() {
    return window.MRASIM_API_BASE || './api.php';
  }

  async function fetchDb() {
    try {
      const res = await fetch(apiBase() + '?r=modular-db', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' },
      });
      if (res.status === 401 || res.status === 403) {
        window.location.href = './index.php#/login?mode=staff&next=modular';
        throw new Error('AUTH_REQUIRED');
      }
      const payload = await res.json();
      if (!res.ok || !payload || payload.ok !== true || !payload.data) {
        throw new Error((payload && payload.error) || 'SQL_READ_FAILED');
      }
      const db = payload.data;
      if (db.meta && db.meta.csrfToken) {
        csrfToken = String(db.meta.csrfToken);
      }
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), db: db }));
      } catch (_) {}
      return {
        ok: true,
        status: 200,
        json: async () => db,
      };
    } catch (err) {
      if (String(err && err.message) === 'AUTH_REQUIRED') throw err;
      // Graceful offline read-only fallback on mobile/branch when network is unreachable
      try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        if (cached && cached.db) {
          return { ok: true, status: 200, json: async () => cached.db };
        }
      } catch (_) {}
      throw err;
    }
  }

  async function saveDb(opts) {
    const rawBody = opts && opts.body ? opts.body : '{}';
    let parsed = {};
    try { parsed = JSON.parse(rawBody); } catch (_) {}
    const entity = (parsed && parsed.__entity) || 'workspace_sync';
    const record = (parsed && parsed.__record) || {
      org_units_count: Array.isArray(parsed.org_units) ? parsed.org_units.length : 0,
      bookings_count: Array.isArray(parsed.bookings) ? parsed.bookings.length : 0,
      complaints_count: Array.isArray(parsed.complaints) ? parsed.complaints.length : 0,
      sync_conflicts_count: Array.isArray(parsed.sync_conflicts) ? parsed.sync_conflicts.length : 0,
      updated_at: new Date().toISOString(),
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), db: parsed }));
    } catch (_) {}

    const res = await fetch(apiBase() + '?r=modular-sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        entity: entity,
        action: 'upsert',
        record: record,
      }),
    });
    const out = await res.json().catch(() => ({ ok: false }));
    return {
      ok: Boolean(res.ok && out && out.ok),
      status: res.status,
      json: async () => out,
    };
  }

  async function mutateEntity(entity, action, record) {
    const res = await fetch(apiBase() + '?r=modular-sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ entity: entity, action: action || 'upsert', record: record || {} }),
    });
    const out = await res.json().catch(() => ({ ok: false, error: 'تعذر قراءة رد الخادم.' }));
    if (!res.ok || !out.ok) {
      throw new Error(out.error || 'تعذر حفظ التعديل في قاعدة البيانات.');
    }
    return out.data;
  }

  async function checkHealth() {
    const res = await fetch(apiBase() + '?r=modular-health', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json' },
    });
    const out = await res.json().catch(() => null);
    if (out && out.ok && out.data) {
      lastDriver = out.data.driver || 'sqlite';
      return out.data;
    }
    return null;
  }

  window.MRASIM_SQL_ADAPTER = {
    fetchDb: fetchDb,
    saveDb: saveDb,
    mutateEntity: mutateEntity,
    checkHealth: checkHealth,
    getDriver: () => lastDriver,
    getCsrfToken: () => csrfToken,
  };
})();
