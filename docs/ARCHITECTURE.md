# Architecture

OrgRAG answers questions from company documents and only from documents the person may open. This page shows the parts of the system and follows one question and one upload through them.

![The path of a question, in blue, and the background work, in grey. The orange zone marks what the access rules protect.](images/architecture.png)

## Who uses it

```mermaid
flowchart LR
  employee([Employee]) -->|asks, uploads| orgrag[OrgRAG]
  manager([Manager]) -->|reads team files, requests accounts| orgrag
  admin([Administrator]) -->|explains access, decides requests| orgrag
  orgrag -->|invitations| mail[Mail server]
```

## The containers

```mermaid
flowchart TB
  browser([Browser]) -->|session cookie| web[Web application<br/>Next.js]
  web -->|sign in, refresh| auth[Accounts<br/>Supabase Auth]
  web -->|access token| api[API<br/>FastAPI]
  api -->|verifies keys| auth
  api -->|as the person| db[(PostgreSQL 17<br/>rules, vectors, BM25, jobs)]
  api -->|embeds, answers| llm[Models<br/>Ollama]
  api --> files[(File volume)]
  worker[Worker<br/>Docling, Whisper] -->|claims jobs| db
  worker -->|embeds, writes a question| llm
  worker --> files
  worker -->|invites| auth
  auth --> mail[Mail]
```

| Container     | Responsibility                            | Can read                 |
| ------------- | ----------------------------------------- | ------------------------ |
| Web           | Pages, session cookies, forwarding        | Its own cookies only     |
| API           | Verifies the token, answers, serves files | What the caller may read |
| Worker        | Parses, transcribes, embeds, invites      | Documents it processes   |
| PostgreSQL    | Decides access, searches, queues          | Everything               |
| Supabase Auth | Passwords and tokens                      | The `auth` schema        |
| Ollama        | Embeddings and text                       | What it is sent          |

## What happens to a question

1. The browser sends the question to the web application. The session cookie is not readable by scripts.
2. A server route adds the access token and forwards the request. It ignores any identity sent by the browser.
3. The API verifies signature, issuer, audience and expiry, and takes the person from the token.
4. A follow-up question is first restated so that it can stand alone.
5. PostgreSQL runs the search as that person. Row-level security removes other documents, then vector and keyword results are fused.
6. A cross-encoder scores the candidates. If none is relevant enough, the answer is a refusal.
7. The language model answers from the numbered passages. The API numbers the citations while the text streams. Text that ends without any citation is taken back.
8. The answer, its sources and an audit entry are stored.

## What happens to an upload

1. The API identifies the file from its content, checks size and duplicates, and stores it. The document row and its job are created in one transaction.
2. The worker claims the job and renews its lock while it works. If the worker stops, the job returns to the queue. After three failed attempts the owner sees why. Docling reads pages with their layout. Whisper transcribes recordings with word times.
3. The text is split at headings and sentences, about 420 tokens at a time, and tables stay whole. Recordings are split about every 25 seconds, so a citation opens close to the cited words.
4. Each passage is embedded with its title and section and stored with its page boxes or times.
5. The library shows each step while it happens. Once the last passage is stored, the document can be searched.
6. For a team or corporate document, a job of low priority asks the language model for one question that the document answers. The first screen offers the questions of the newest shared documents. Personal documents are never sent to the model for this.

## The access rules

| Scope     | Who can open the document         |
| --------- | --------------------------------- |
| Personal  | The owner                         |
| Team      | The owner and everyone above them |
| Corporate | The owner and everyone below them |

Each person has a path such as `evelyn.tomas.priya`. The rule for a team file is that the reader's path is a prefix of the owner's path, and for a corporate file it is the other way round.

## Where to look in the code

| Folder                                          | Content                                        |
| ----------------------------------------------- | ---------------------------------------------- |
| [`db/migrations`](../db/migrations)             | Schema, policies, functions, search            |
| [`services/api/orgrag`](../services/api/orgrag) | API, worker, retrieval, generation, evaluation |
| [`apps/web`](../apps/web)                       | Interface                                      |
| [`apps/e2e`](../apps/e2e)                       | Browser journeys and component checks          |
| [`corpus`](../corpus)                           | The fictional company                          |
| [`docs/adr`](adr)                               | Why things are the way they are                |
