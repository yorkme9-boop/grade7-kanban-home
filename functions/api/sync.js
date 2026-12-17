const MAX_BODY_BYTES = 1024 * 1024; // 1MB safety cap
const SNAP_TTL_SECONDS = 15 * 86400; // 15 days in KV
const MAX_SNAPSHOTS = 14;
const SNAP_THROTTLE_MS = 10 * 60 * 1000; // update today's snapshot at most every 10 min unless counts change

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Sync-Key',
  'Access-Control-Max-Age': '86400',
};

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function deriveSpaceId(token) {
  const bytes = new TextEncoder().encode('g7k_sync_v1:' + token);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

function getToken(request) {
  const raw = (request.headers.get('X-Sync-Key') || '').trim();
  if (!/^[A-Za-z0-9_-]{12,128}$/.test(raw)) return null;
  return raw;
}

function summarizeState(state) {
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  let checkins = 0;
  let completed = 0;
  for (const t of tasks) {
    if (t?.status === 'completed') completed++;
    if (Array.isArray(t?.checkins)) checkins += t.checkins.length;
  }
  return { tasks: tasks.length, checkins, completed };
}

export async function onRequestGet({ request, env }) {
  if (!env.KANBAN_SYNC) {
    return jsonRes({ ok: false, error: 'kv_not_bound', message: '云端存储尚未绑定（KANBAN_SYNC）' }, 503);
  }
  const token = getToken(request);
  if (!token) {
    return jsonRes({ ok: false, error: 'invalid_key', message: '同步口令无效（需 12~128 位字母/数字）' }, 400);
  }

  const spaceId = await deriveSpaceId(token);
  const url = new URL(request.url);

  // List 14-day snapshots
  if (url.searchParams.get('snapshots') === '1') {
    const rawSnaps = await env.KANBAN_SYNC.get(`s:${spaceId}:snaps`, 'json');
    const snapshots = Array.isArray(rawSnaps) ? rawSnaps : [];
    return jsonRes({ ok: true, snapshots });
  }

  // Fetch a specific daily snapshot
  const dateParam = url.searchParams.get('date');
  if (dateParam) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return jsonRes({ ok: false, error: 'invalid_date' }, 400);
    }
    const snap = await env.KANBAN_SYNC.get(`s:${spaceId}:snap:${dateParam}`, 'json');
    if (!snap) {
      return jsonRes({ ok: false, error: 'not_found', message: '该日期暂无云端快照' }, 404);
    }
    return jsonRes({ ok: true, snapshot: snap });
  }

  // Default: fetch latest state
  const latest = await env.KANBAN_SYNC.get(`s:${spaceId}:latest`, 'json');
  if (!latest) {
    return jsonRes({ ok: true, exists: false, rev: 0, updatedAt: null, clientId: null, state: null });
  }
  return jsonRes({
    ok: true,
    exists: true,
    rev: latest.rev || 1,
    updatedAt: latest.updatedAt || null,
    clientId: latest.clientId || null,
    state: latest.state || null,
  });
}

export async function onRequestPut({ request, env }) {
  if (!env.KANBAN_SYNC) {
    return jsonRes({ ok: false, error: 'kv_not_bound', message: '云端存储尚未绑定（KANBAN_SYNC）' }, 503);
  }
  const token = getToken(request);
  if (!token) {
    return jsonRes({ ok: false, error: 'invalid_key', message: '同步口令无效' }, 400);
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonRes({ ok: false, error: 'payload_too_large', message: '数据超过 1MB 上限' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonRes({ ok: false, error: 'invalid_json' }, 400);
  }

  const state = body?.state;
  if (!state || typeof state !== 'object' || !Array.isArray(state.tasks)) {
    return jsonRes({ ok: false, error: 'invalid_state', message: '缺少有效看板数据' }, 400);
  }

  const baseRev = Number.isInteger(body.baseRev) ? body.baseRev : 0;
  const force = !!body.force;
  const clientId = String(body.clientId || '').slice(0, 48);
  const spaceId = await deriveSpaceId(token);
  const latestKey = `s:${spaceId}:latest`;

  const current = await env.KANBAN_SYNC.get(latestKey, 'json');
  const currentRev = current?.rev || 0;

  if (current && !force && baseRev !== currentRev) {
    return jsonRes(
      {
        ok: false,
        conflict: true,
        rev: currentRev,
        updatedAt: current.updatedAt || null,
        clientId: current.clientId || null,
        state: current.state || null,
      },
      409
    );
  }

  // Guard against accidental empty-state overwrite unless explicitly forced
  const curSummary = summarizeState(current?.state);
  const newSummary = summarizeState(state);
  if (current && !force && curSummary.tasks > 0 && newSummary.tasks === 0) {
    return jsonRes(
      { ok: false, error: 'refuse_empty_overwrite', message: '已拦截空数据覆盖云端，请先拉取或手动恢复' },
      400
    );
  }

  const now = new Date();
  const updatedAt = now.toISOString();
  const nextRev = currentRev + 1;
  const envelope = { rev: nextRev, updatedAt, clientId, state };

  await env.KANBAN_SYNC.put(latestKey, JSON.stringify(envelope));

  // Maintain 14-day rolling daily snapshots
  const snapDate = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : updatedAt.slice(0, 10);
  const snapsKey = `s:${spaceId}:snaps`;
  const rawSnaps = await env.KANBAN_SYNC.get(snapsKey, 'json');
  const snaps = Array.isArray(rawSnaps) ? rawSnaps : [];
  const existingToday = snaps.find(s => s && s.date === snapDate);
  const lastSnapTime = existingToday?.updatedAt ? Date.parse(existingToday.updatedAt) : 0;
  const countsChanged =
    !existingToday ||
    existingToday.tasks !== newSummary.tasks ||
    existingToday.checkins !== newSummary.checkins ||
    existingToday.completed !== newSummary.completed;

  if (!existingToday || countsChanged || now.getTime() - lastSnapTime >= SNAP_THROTTLE_MS) {
    await env.KANBAN_SYNC.put(`s:${spaceId}:snap:${snapDate}`, JSON.stringify(envelope), {
      expirationTtl: SNAP_TTL_SECONDS,
    });
    const nextMeta = {
      date: snapDate,
      rev: nextRev,
      updatedAt,
      tasks: newSummary.tasks,
      checkins: newSummary.checkins,
      completed: newSummary.completed,
    };
    const nextSnaps = [nextMeta, ...snaps.filter(s => s && s.date !== snapDate)]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, MAX_SNAPSHOTS);
    await env.KANBAN_SYNC.put(snapsKey, JSON.stringify(nextSnaps));
  }

  return jsonRes({ ok: true, rev: nextRev, updatedAt });
}
