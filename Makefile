# Shortcuts for Linux and macOS. On Windows use the scripts with the same names in scripts/.
.PHONY: dev gpu stop reset test e2e
dev:
	test -f .env || cp .env.example .env
	docker compose up --build --detach
	docker compose logs --follow --no-log-prefix seed
gpu:
	docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build --detach
stop:
	docker compose down
reset:
	docker compose down --volumes
test:
	for check in no_emoji copy tokens contrast; do python3 scripts/check_$$check.py || exit 1; done
	bash scripts/test_db.sh
	pnpm -r lint && pnpm -r typecheck && pnpm --filter web test
	cd services/api && uv run ruff check . && uv run mypy && uv run pytest --cov
e2e:
	pnpm e2e
