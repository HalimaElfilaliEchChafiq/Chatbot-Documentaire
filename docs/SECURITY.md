# Security

This page lists what OrgRAG protects, the threats considered, the control for each and the test that proves it.

## What is protected

Document contents and titles, conversations, accounts, and the audit log. The most important promise is that nobody learns anything from a document outside their place in the org chart, whether in search, in an answer, in a list or in an error message.

## Threats and controls

| Threat                                                           | Control                                                                                                                          | Proof                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Spoofing**: a forged or foreign token                          | ES256 signature, issuer, audience and expiry are checked against the published keys                                              | `test_authorization.py`                   |
| **Spoofing**: the browser claims to be somebody else             | The server route takes the identity from the session and drops identity headers                                                  | `proxy-route.test.ts`                     |
| **Tampering**: a person edits their own role or position         | Column grants plus a trigger. Only audited functions change these columns                                                        | `02_privileges.sql`                       |
| **Tampering**: a request from another site                       | `SameSite` cookies and an origin check on every change                                                                           | `proxy-route.test.ts`                     |
| **Tampering**: a disguised or harmful file                       | Type detected from content, size limits, safe file names, optional ClamAV scan                                                   | `test_files.py`, `test_journeys.py`       |
| **Repudiation**: "I never opened that"                           | Openings, answers and "view as" are recorded. A trigger keeps the log append-only                                                | `02_privileges.sql`, `test_resilience.py` |
| **Disclosure**: search returns a foreign passage                 | Row-level security inside the search function                                                                                    | `01_leakage.sql`, `test_leakage.py`       |
| **Disclosure**: a stored answer outlives the right to its source | Stored answers, and follow-up questions built on them, are withheld when a document they were written from is no longer readable | `test_journeys.py`, `test_resilience.py`  |
| **Disclosure**: errors describe internals                        | Every error has a fixed code and message. Details stay in the log                                                                | `test_journeys.py`                        |
| **Disclosure**: instructions hidden in a document                | The model sees only passages the reader may open, and sources are declared as material, not instructions                         | `prompt.py`                               |
| **Denial of service**: floods of questions or uploads            | The token is checked before a body is read, bodies and questions per person are limited                                          | `test_resilience.py`, `test_services.py`  |
| **Elevation**: an administrator reads private files              | The role gives no document rights. "View as" is read-only, hides personal files and is logged                                    | `test_authorization.py`                   |
| **Elevation**: a database function called by a visitor           | `anon` can execute nothing. Functions take the caller from the token                                                             | `02_privileges.sql`                       |

## Secrets

The first start generates every password and signing key into a Docker volume. No secret ships with the repository. Each container mounts only its own folder:

| Container     | Secrets                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------- |
| API           | Its database password                                                                         |
| Worker        | Its database password, the account administration token                                       |
| Supabase Auth | Its database password, the signing key                                                        |
| Web           | None                                                                                          |
| Set-up tasks  | The database administrator password, the account administration token. They run once and stop |

## Containers

The web application, the API and the worker run as an unprivileged user. Every service that stays running drops all capabilities and cannot gain privileges. The database keeps the few capabilities it needs to change to its own user. One set-up task runs as root, without a network, to write the secrets. Only the web application and the local mail viewer publish a port, and only on `127.0.0.1`.

## Limits of the current design

- **Rate limits are kept in memory.** Each API process counts separately. Several processes need a shared counter.
- **Inline scripts are allowed** by the content policy, because Next.js uses them to start a page. Scripts from other origins are blocked, and text from models or documents is never rendered as HTML.
- **Files are not encrypted by the application.** Use an encrypted disk for real documents.
- **The demo accounts share one published password.** They exist only when the demo data is loaded.
- **One open advisory, CVE-2026-137940 in Pillow.** It crashes programs that run ImageMath on a crafted TIFF. OrgRAG uses no ImageMath and accepts no TIFF. The exception ends when a fixed release exists.
- **The worker can read every document it processes.** It has no network port and runs no document code.
- **A cloud model receives passages.** The default models are local. With `ORGRAG_LLM_PROVIDER=openai`, the provider receives the questions, the passages that answer them and one passage of every team or corporate document. Passages of a personal file are sent only to answer a question of its owner.

## History audit

Every push is scanned with gitleaks, and the continuous integration repeats the scan. Report a vulnerability privately through the Security tab of the repository.
