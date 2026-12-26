import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ token: null as string | null, viewAs: undefined as string | undefined }));
vi.mock('~/lib/server/session', () => ({ getAccessToken: () => Promise.resolve(session.token) }));
vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => (session.viewAs ? { value: session.viewAs } : undefined) }),
}));

const { GET, POST } = await import('~/app/api/v1/[...path]/route');
const context = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const ORIGIN = 'http://localhost:3100';
const upstream = vi.fn();

beforeEach(() => {
  session.token = 'signed-token';
  session.viewAs = undefined;
  upstream.mockReset().mockImplementation(() => Promise.resolve(Response.json({ ok: true })));
  vi.stubGlobal('fetch', upstream);
});
afterEach(() => vi.unstubAllGlobals());

const sentHeaders = () => (upstream.mock.calls[0]?.[1] as RequestInit).headers as Headers;

describe('API route', () => {
  it('rejects a visitor without a session and calls nothing', async () => {
    session.token = null;
    const response = await GET(new NextRequest(`${ORIGIN}/api/v1/documents`), context('documents'));
    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('takes the identity from the session and ignores what the client claims', async () => {
    const headers = { authorization: 'Bearer forged', 'x-view-as': 'someone', cookie: 'a=b' };
    await GET(new NextRequest(`${ORIGIN}/api/v1/documents`, { headers }), context('documents'));
    expect(sentHeaders().get('authorization')).toBe('Bearer signed-token');
    expect(sentHeaders().get('x-view-as')).toBeNull();
    expect(sentHeaders().get('cookie')).toBeNull();
  });

  it('passes on the person an administrator is viewing as', async () => {
    session.viewAs = 'person-7';
    await GET(new NextRequest(`${ORIGIN}/api/v1/me`), context('me'));
    expect(sentHeaders().get('x-view-as')).toBe('person-7');
  });

  it.each([[undefined], ['https://attacker.example']])(
    'refuses a change sent from origin %s',
    async (origin) => {
      const headers = origin ? { origin } : undefined;
      const request = new NextRequest(`${ORIGIN}/api/v1/chat`, { method: 'POST', body: '{}', headers });
      expect((await POST(request, context('chat'))).status).toBe(403);
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it('forwards a change that comes from the application itself', async () => {
    const headers = { origin: ORIGIN, 'content-type': 'application/json' };
    const request = new NextRequest(`${ORIGIN}/api/v1/chat`, { method: 'POST', body: '{"a":1}', headers });
    expect((await POST(request, context('chat'))).status).toBe(200);
    const [url, init] = upstream.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/v1\/chat$/);
    expect(init.method).toBe('POST');
    expect(await new Response(init.body).text()).toBe('{"a":1}');
  });

  it('cannot be steered outside the API by the path', async () => {
    const response = await GET(new NextRequest(`${ORIGIN}/api/v1/x`), context('..', 'metrics'));
    expect(response.status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('explains when the API is down', async () => {
    upstream.mockRejectedValue(new Error('refused'));
    const response = await GET(new NextRequest(`${ORIGIN}/api/v1/me`), context('me'));
    expect(response.status).toBe(502);
  });
});
