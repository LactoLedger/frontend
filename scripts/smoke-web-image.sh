#!/usr/bin/env bash
# Smoke test for the web image. Usage: scripts/smoke-web-image.sh <image>
# Needs Docker and curl. Works in Git Bash on Windows and on Linux.
set -euo pipefail
export MSYS_NO_PATHCONV=1

IMAGE="${1:-}"
if [ -z "$IMAGE" ]; then
  echo "Usage: $0 <image>" >&2
  exit 2
fi

NAME="lactoledger-web-smoke-$$"
TMP="$(mktemp -d)"
FAILED=0

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  FAILED=1
}

# Port 80 of the container goes to a free port that Docker picks on localhost.
docker run -d --name "$NAME" -p 127.0.0.1::80 "$IMAGE" >/dev/null
PORT="$(docker port "$NAME" 80/tcp | head -n 1 | sed 's/.*://' | tr -d '\r')"
BASE="http://127.0.0.1:$PORT"

# get <path>: fills $TMP/head and $TMP/body, sets CODE.
get() {
  CODE="$(curl -sS -o "$TMP/body" -D "$TMP/head" -w '%{http_code}' "$BASE$1")"
}
# hdr <name>: value of a response header (last one wins).
hdr() {
  { grep -i "^$1:" "$TMP/head" || true; } | tail -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'
}
expect_code() { [ "$CODE" = "$2" ] || fail "$1: expected HTTP $2, got $CODE"; }
expect_hdr_has() {
  hdr "$2" | grep -qi -- "$3" || fail "$1: header $2 should contain '$3', got '$(hdr "$2")'"
}
not_immutable() {
  if hdr Cache-Control | grep -qi immutable; then fail "$1: must not be immutable"; fi
}

echo "Waiting for the container on port $PORT ..."
READY=0
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "$BASE/" 2>/dev/null; then READY=1; break; fi
  sleep 1
done
if [ "$READY" != 1 ]; then
  docker logs "$NAME" >&2 || true
  echo "FAIL: container not ready after 30 s" >&2
  exit 1
fi

# App pages: / and a SPA route.
for p in / /intake/new; do
  get "$p"
  expect_code "$p" 200
  expect_hdr_has "$p" Content-Type "text/html"
  expect_hdr_has "$p" Cache-Control "no-cache"
  expect_hdr_has "$p" Content-Security-Policy-Report-Only "default-src 'self'"
  expect_hdr_has "$p" Content-Security-Policy "frame-ancestors 'none'"
  grep -qi "<div id=\"root\"" "$TMP/body" || fail "$p: body does not look like index.html"
done

# Keep index.html to read the asset name from it.
get /
cp "$TMP/body" "$TMP/index.html"

get /sw.js
expect_code /sw.js 200
expect_hdr_has /sw.js Content-Type "javascript"

get /manifest.webmanifest
expect_code /manifest.webmanifest 200
expect_hdr_has /manifest.webmanifest Content-Type "application/manifest+json"

# One real asset named in index.html.
ASSET="$({ grep -oE '/assets/[A-Za-z0-9._-]+' "$TMP/index.html" || true; } | head -n 1)"
if [ -z "$ASSET" ]; then
  fail "no /assets file found in index.html"
else
  get "$ASSET"
  expect_code "$ASSET" 200
  expect_hdr_has "$ASSET" Cache-Control "public, max-age=31536000, immutable"
fi

# A missing asset: real 404, no long cache, no index.html fallback.
get /assets/missing.js
expect_code /assets/missing.js 404
not_immutable /assets/missing.js
if grep -qi "<div id=\"root\"" "$TMP/body"; then fail "/assets/missing.js: got the SPA fallback"; fi

# The default Caddyfile does not serve the API.
get /api/v1/health
expect_code /api/v1/health 404

# Process user (PID 1) must be 10001.
UID_NOW="$(docker exec "$NAME" sh -c "awk '/^Uid:/ {print \$2}' /proc/1/status" | tr -d '\r')"
[ "$UID_NOW" = "10001" ] || fail "process user: expected 10001, got '$UID_NOW'"

# Same command as HEALTHCHECK in the Dockerfile.
docker exec "$NAME" wget -q -O /dev/null http://localhost:2019/config/ || fail "healthcheck command failed"

if [ "$FAILED" != 0 ]; then
  docker logs "$NAME" >&2 || true
  echo "Smoke test FAILED" >&2
  exit 1
fi
echo "Smoke test passed for $IMAGE"
