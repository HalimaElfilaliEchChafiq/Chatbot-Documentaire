import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

import { env } from '~/lib/server/env';
import { getAccessToken } from '~/lib/server/session';
import { VIEW_AS_COOKIE } from '~/lib/server/view-as';

const REQUEST_HEADERS = ['accept', 'content-type', 'range', 'if-range'];
const RESPONSE_HEADERS = [
  'accept-ranges',
  'cache-control',
  'content-disposition',
  'content-length',
  'content-range',
  'content-security-policy',
  'content-type',
  'etag',
  'last-modified',
  'x-content-type-options',
  'x-request-id',
];

const problem = (status: number, code: string, message: string) =>
  Response.json({ code, message }, { status });

/** Forwards a call to the API with the session's token. Identity never comes from the browser's request. */
async function forward(request: NextRequest, context: RouteContext<'/api/v1/[...path]'>) {
  const reading = request.method === 'GET';
  if (!reading && request.headers.get('origin') !== env.siteUrl) {
    return problem(403, 'cross_origin', 'This request came from another site.');
  }
  const { path } = await context.params;
  // The URL parser would resolve these segments and leave the /v1 prefix.
  if (path.some((segment) => segment === '.' || segment === '..')) {
    return problem(404, 'not_found', 'This address does not exist.');
  }
  const token = await getAccessToken();
  if (!token) return problem(401, 'unauthenticated', 'Sign in to continue.');

  const headers = new Headers({ authorization: `Bearer ${token}` });
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const viewAs = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  if (viewAs) headers.set('x-view-as', viewAs);

  const target = `${env.apiUrl}/v1/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: reading ? undefined : request.body,
      signal: request.signal,
      cache: 'no-store',
      duplex: 'half',
    } as RequestInit);
    const kept = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = response.headers.get(name);
      if (value) kept.set(name, value);
    }
    return new Response(response.body, { status: response.status, headers: kept });
  } catch {
    return problem(502, 'unavailable', 'The service is not reachable right now. Try again in a moment.');
  }
}

export { forward as DELETE, forward as GET, forward as PATCH, forward as POST };
