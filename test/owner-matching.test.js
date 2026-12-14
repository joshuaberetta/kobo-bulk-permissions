import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../src';

const BASE = 'https://kf.example.org';
const user = (name) => `${BASE}/api/v2/users/${name}/`;
const perm = (name, p = 'view_asset') => ({
  user: user(name),
  permission: `${BASE}/api/v2/permissions/${p}/`,
});

// Stub Kobo: asset details report `owner`, permission list returns `existing`,
// bulk POST body is captured.
function stubKobo(existing, { owner = 'who', assetStatus = 200 } = {}) {
  const calls = { bulkBody: null, urls: [] };
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    calls.urls.push(url);
    if (init.method === 'POST') {
      calls.bulkBody = JSON.parse(init.body);
      return new Response('[]', { status: 200 });
    }
    if (url === `${BASE}/api/v2/assets/a1/`) {
      return new Response(
        JSON.stringify({ uid: 'a1', owner: user(owner), owner__username: owner }),
        { status: assetStatus },
      );
    }
    return new Response(JSON.stringify(existing), { status: 200 });
  }));
  return calls;
}

const post = (path, body) =>
  worker.fetch(new Request(`http://worker${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), {});

const config = { token: 't', baseUrl: BASE, assetUid: 'a1' };

afterEach(() => vi.unstubAllGlobals());

describe('owner is looked up from Kobo and matched exactly', () => {
  const existing = [
    perm('who'),                 // owner
    perm('who_afghanistan_m1'),  // contains owner name, not in sheet
    perm('jose'),                // in sheet, gets rebuilt
  ];

  it('update needs no owner field and reads it from the asset', async () => {
    const calls = stubKobo(existing);
    const res = await post('/api/update-permissions', {
      ...config,
      users: [{ username: 'jose', view_form: 'TRUE' }],
    });
    expect(res.status).toBe(200);
    expect(calls.urls).toContain(`${BASE}/api/v2/assets/a1/`);
    expect((await res.json()).owner).toBe('who');
  });

  it('update keeps users whose names contain the owner name', async () => {
    const calls = stubKobo(existing);
    await post('/api/update-permissions', {
      ...config,
      users: [{ username: 'jose', view_form: 'TRUE' }],
    });
    const users = calls.bulkBody.map((p) => p.user);
    expect(users).not.toContain(user('who'));
    expect(users).toContain(user('who_afghanistan_m1'));
    expect(users.filter((u) => u === user('jose'))).toHaveLength(1);
  });

  it('update ignores a stale owner field sent by an old client', async () => {
    const calls = stubKobo(existing);
    await post('/api/update-permissions', {
      ...config,
      owner: 'jose',
      users: [{ username: 'who_afghanistan_m1', view_form: 'TRUE' }],
    });
    const users = calls.bulkBody.map((p) => p.user);
    expect(users).toContain(user('jose'));
    expect(users).not.toContain(user('who'));
  });

  it('update skips the owner if they are listed in the sheet', async () => {
    const calls = stubKobo(existing);
    const res = await post('/api/update-permissions', {
      ...config,
      users: [
        { username: 'who', view_form: 'TRUE' },
        { username: 'jose', view_form: 'TRUE' },
      ],
    });
    const body = await res.json();
    expect(calls.bulkBody.map((p) => p.user)).not.toContain(user('who'));
    expect(body.message).toMatch(/skipped owner who/);
    expect(body.message).toMatch(/for 1 users/);
  });

  it('update fails without POSTing if asset details cannot be read', async () => {
    const calls = stubKobo(existing, { assetStatus: 403 });
    const res = await post('/api/update-permissions', {
      ...config,
      users: [{ username: 'jose', view_form: 'TRUE' }],
    });
    expect(res.status).toBe(403);
    expect(calls.bulkBody).toBeNull();
  });

  it('export excludes only the exact owner and reports who it was', async () => {
    stubKobo(existing);
    const res = await post('/api/export-permissions', config);
    expect(res.headers.get('X-Asset-Owner')).toBe('who');
    const rows = (await res.text()).split('\n').slice(1).map((r) => r.split('\t')[0]);
    expect(rows).toContain('who_afghanistan_m1');
    expect(rows).toContain('jose');
    expect(rows).not.toContain('who');
  });
});
