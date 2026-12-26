# Source this file to point programs on the host at the running stack.
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
mkdir -p "$root/.secrets"
docker run --rm --user "$(id -u):0" -v orgrag_secrets:/from:ro -v "$root/.secrets:/to" alpine:3.22 cp -r /from/. /to/
export ORGRAG_SECRETS_DIR="$root/.secrets" ORGRAG_DB_HOST=127.0.0.1 ORGRAG_DB_PORT="${ORGRAG_DB_PORT:-55432}"
export ORGRAG_AUTH_URL=http://127.0.0.1:59999 ORGRAG_OLLAMA_URL=http://127.0.0.1:11434
