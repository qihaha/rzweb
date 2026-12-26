#!/bin/bash
set -e

echo "=== RzWeb Build Script ==="

# Vite 7 needs Node 20.19+ (crypto.hash). Cloudflare Pages v2 still injects
# Node 18 via NODE_VERSION even when .nvmrc pins 22.12.0.
node_ok() {
    node -e 'const [maj,min]=process.versions.node.split(".").map(Number); process.exit((maj===20&&min>=19)||maj>=22?0:1)'
}

echo "Node $(node -v)"
if ! node_ok; then
    echo "Node $(node -v) is below engines; installing 22.12.0..."
    if command -v asdf >/dev/null 2>&1; then
        asdf install nodejs 22.12.0
        asdf local nodejs 22.12.0
        NODE_HOME="$(asdf where nodejs)"
        export PATH="${NODE_HOME}/bin:${PATH}"
        hash -r
    fi
    if ! node_ok; then
        NODE_DIST="node-v22.12.0-linux-x64"
        curl -fsSL "https://nodejs.org/dist/v22.12.0/${NODE_DIST}.tar.gz" -o "/tmp/${NODE_DIST}.tar.gz"
        tar -xzf "/tmp/${NODE_DIST}.tar.gz" -C /tmp
        export PATH="/tmp/${NODE_DIST}/bin:${PATH}"
        hash -r
    fi
    if ! node_ok; then
        echo "Error: need Node 20.19+ or 22.12+ (have $(node -v)). Set Cloudflare NODE_VERSION=22." >&2
        exit 1
    fi
    echo "Now using $(command -v node) $(node -v)"
fi

WASM_RELEASE="${RZWASI_RELEASE:-wasm-v1}"
WASM_ASSET="${RZWASI_ASSET:-rzwasi-0.9.1-jsdec-1562002.tar.gz}"
WASM_REPOSITORY="${GITHUB_REPOSITORY:-qihaha/rzweb}"
WASM_BUNDLE_URL="${RZWASI_BUNDLE_URL:-https://github.com/${WASM_REPOSITORY}/releases/download/${WASM_RELEASE}/${WASM_ASSET}}"

if [ -z "${VITE_WASM_BASE_URL:-}" ]; then
    WASM_DIR="public/wasm/${WASM_RELEASE}"
    ARCHIVE_PATH="$(mktemp)"
    trap 'rm -f "${ARCHIVE_PATH}"' EXIT

    echo "Downloading pinned jsdec WASM bundle ${WASM_RELEASE}..."
    curl -fL "${WASM_BUNDLE_URL}" -o "${ARCHIVE_PATH}"

    if [ -n "${RZWASI_BUNDLE_SHA256:-}" ]; then
        echo "${RZWASI_BUNDLE_SHA256}  ${ARCHIVE_PATH}" | shasum -a 256 -c -
    fi

    if tar -tzf "${ARCHIVE_PATH}" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
        echo "Refusing unsafe WASM archive paths" >&2
        exit 1
    fi

    rm -rf "${WASM_DIR}"
    mkdir -p "${WASM_DIR}"
    tar -xzf "${ARCHIVE_PATH}" -C "${WASM_DIR}"
    test -s "${WASM_DIR}/rizin.js"
    test -s "${WASM_DIR}/rizin.wasm"
    test -s "${WASM_DIR}/VERSION"

    export VITE_WASM_BASE_URL="../wasm/${WASM_RELEASE}"
    RIZIN_VERSION="$(tr -d '\r\n' < "${WASM_DIR}/VERSION")"
    echo "Using self-hosted jsdec WASM at ${VITE_WASM_BASE_URL}"
else
    RIZIN_VERSION="${VITE_RIZIN_VERSION:-$(curl -fsSL "${VITE_WASM_BASE_URL}/VERSION" 2>/dev/null | tr -d '\r\n' || echo unknown)}"
    echo "Using externally configured WASM at ${VITE_WASM_BASE_URL}"
fi

echo "Rizin version: ${RIZIN_VERSION}"
echo "$RIZIN_VERSION" > public/VERSION

echo "Installing dependencies..."
npm ci

echo "Building..."
VITE_RIZIN_VERSION="$RIZIN_VERSION" VITE_WASM_BASE_URL="$VITE_WASM_BASE_URL" npm run build

echo "=== Build Complete ==="
ls -la dist/
