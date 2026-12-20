PNPM = npx -y pnpm@10.12.4

dev:
	docker compose -f docker-compose.dev.yml up -d
	@trap 'kill 0' EXIT; \
	(cd backend && uv run uvicorn app.main:app --reload --port 9979) & \
	(cd frontend && $(PNPM) install && $(PNPM) dev) & \
	wait

test:
	cd backend && uv run pytest
	cd frontend && $(PNPM) test

lint:
	cd backend && uv run ruff check . ../scripts && uv run ruff format --check . ../scripts && uv run mypy app
	cd frontend && $(PNPM) lint && $(PNPM) typecheck

build:
	docker build -t ghcr.io/natancabraldev/ai-for-alexa:dev .

release:
	@test -n "$(V)" || (echo "use: make release V=0.1.0" && exit 1)
	git tag v$(V) && git push origin v$(V)

.PHONY: dev test lint build release
