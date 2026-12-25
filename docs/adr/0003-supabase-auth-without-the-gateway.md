# 3. Supabase Auth for accounts, without the rest of the platform

Status: accepted, December 2026

## Context

Passwords, sessions, refresh tokens and invitations need a proven implementation. The browser must not hold a key that opens a data API.

## Options

- **The full Supabase stack**: about ten containers, with a public REST endpoint for every table.
- **A custom login**: a second password store to protect.
- **Supabase Auth alone**: one container that signs tokens with an asymmetric key.

## Decision

Run Supabase Auth by itself. It signs access tokens with ES256, and the API verifies them against the published key set. Sign-up is disabled. An approved request makes the worker send an invitation, and the person chooses a password from that link. The browser talks to Next.js only, and session cookies are not readable by scripts.

## Consequences

- The API never sees a password and cannot create accounts.
- The token that administers accounts exists only in the worker's secrets.
- Realtime, storage and the generated REST API are not available and not needed.
