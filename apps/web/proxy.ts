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
  const redirectTo = (target: URL) => {
    const redirect = NextResponse.redirect(target);
    // A session that was refreshed or cleared above has to reach the browser on this path as well.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };
  if (!data?.claims && !isPublic) {
    const target = new URL('/sign-in', request.url);
    if (path !== '/') target.searchParams.set('next', path + request.nextUrl.search);
    return redirectTo(target);
  }
  // A session that the API no longer accepts must be able to reach the form.
  if (data?.claims && path === '/sign-in' && !request.nextUrl.searchParams.has('ended')) {
    return redirectTo(new URL('/ask', request.url));
  }
  return response;
}

export const config = { matcher: ['/((?!api|_next|email|favicon.svg|pdfjs).*)'] };
