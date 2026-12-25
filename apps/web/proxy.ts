import { type NextRequest, NextResponse } from 'next/server';

import { createAuthClient } from '~/lib/server/session';

const PUBLIC_PATHS = ['/sign-in', '/accept-invite'];

/** Keeps the session fresh and sends visitors to the sign-in page. Data access is decided by the API. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const client = createAuthClient({
    getAll: () => request.cookies.getAll(),
    setAll: (list) => {
      list.forEach(({ name, value }) => request.cookies.set(name, value));
      response = NextResponse.next({ request });
      list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    },
  });
  const { data } = await client.auth.getClaims();
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.includes(path);
  if (!data?.claims && !isPublic) {
    const target = new URL('/sign-in', request.url);
    if (path !== '/') target.searchParams.set('next', path);
    return NextResponse.redirect(target);
  }
  if (data?.claims && path === '/sign-in') return NextResponse.redirect(new URL('/ask', request.url));
  return response;
}

export const config = { matcher: ['/((?!api|_next|email|favicon.svg|pdf.worker).*)'] };
