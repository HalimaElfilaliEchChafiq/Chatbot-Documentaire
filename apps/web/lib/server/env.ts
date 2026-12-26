import 'server-only';

/** Addresses of the services behind the web application. */
export const env = {
  authUrl: process.env.AUTH_URL ?? 'http://127.0.0.1:59999',
  apiUrl: process.env.API_URL ?? 'http://127.0.0.1:8100',
  siteUrl: process.env.SITE_URL ?? 'http://localhost:3100',
};
