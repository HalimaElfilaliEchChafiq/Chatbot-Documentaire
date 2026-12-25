import 'server-only';

import { type CookieMethodsServer, createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { env } from './env';

const AUTH_PREFIX = '/auth/v1';

/**
 * Supabase Auth runs without the usual gateway, so the client's /auth/v1 prefix is removed on the way out.
 * The key is a placeholder: only the gateway would read it.
 */
export function createAuthClient(methods: CookieMethodsServer) {
  return createServerClient(env.siteUrl, 'unused', {
    cookies: methods,
    cookieOptions: { httpOnly: true, sameSite: 'lax', secure: env.siteUrl.startsWith('https:'), path: '/' },
    global: {
      fetch: (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        return fetch(env.authUrl + url.pathname.replace(AUTH_PREFIX, '') + url.search, init);
      },
    },
  });
}

/** The auth client for server actions and route handlers, which may write cookies. */
export async function getAuth() {
  const store = await cookies();
  return createAuthClient({
    getAll: () => store.getAll(),
    setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
  });
}

/** The current access token, refreshed when it is about to expire. The API verifies it on every call. */
export async function getAccessToken(): Promise<string | null> {
  const { data } = await (await getAuth()).auth.getSession();
  return data.session?.access_token ?? null;
}
