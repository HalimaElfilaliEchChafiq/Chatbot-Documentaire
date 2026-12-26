# Contributing

## Set up

Install [Docker](https://docs.docker.com/get-started/get-docker/), [uv](https://docs.astral.sh/uv/getting-started/installation/), [Node.js 24](https://nodejs.org/en/download) and [pnpm](https://pnpm.io/installation). Then run `./scripts/setup.ps1` on Windows or `make setup` on macOS and Linux.

## Work with live reload

Start the stack with its internal ports open: `./scripts/dev.ps1 -Dev` or `make dev`. Then replace the part that you are changing.

**Web application.** Stop the container and start the development server. It uses the same address, http://localhost:3100.

```sh
docker compose stop web
pnpm dev
```

**API.** Load the settings, then replace the container with a server on the same port.

```powershell
. ./scripts/environment.ps1
docker compose stop api
uv run --project services/api uvicorn --factory orgrag.api.main:create_app --reload --port 8100
```

On macOS and Linux, load the settings with `source scripts/environment.sh`.

**Components.** `pnpm --filter web storybook` shows each component in all its states.

## Before you open a pull request

- Run `./scripts/test.ps1` or `make test`. Continuous integration runs the same checks.
- Run `pnpm e2e` against the started stack when you change a page or a route.
- Add a test for each rule that you change. A change to an access rule needs a test in `db/tests`.
- Write commit messages as [Conventional Commits](https://www.conventionalcommits.org) and explain why the change is needed.
- After a change to the API, run `uv run python ../../scripts/export_openapi.py` in `services/api` and `pnpm --filter web types`.

## Rules that the checks enforce

- Colours come from the tokens in `apps/web/app/globals.css`.
- Icons come from Lucide.
- Text is English, plain and free of emojis.
- Python passes `ruff` and `mypy --strict`. TypeScript is strict and has no `any`.

## Database changes

Each file in `db/migrations` runs once per database. Until the 1.0.0 release, these files describe the first schema and may change; after a change, start again with `docker compose down -v`. From 1.0.0 on, a released file never changes: add a file with the next number.
