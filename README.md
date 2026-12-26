# RzWeb

<p align="center">
  <a href="https://telegram.dog/rizinweb">
    <img src="https://img.shields.io/badge/Telegram-Join%20the%20community-2CA5E0?style=for-the-badge&logo=telegram&logoColor=white" alt="Support & Discussion">
  </a>
</p>

RzWeb is a browser UI for [Rizin](https://rizin.re) compiled to WebAssembly. You drop a binary in. Analysis stays on this machine. Rizin runs in a Web Worker so the page does not freeze while WASM loads. `aaa` still owns that worker until the command returns.

Each open binary is a context. Artifact bytes, a current `.rzdb`, and a short revision history live in IndexedDB. Home can resume a hash or start a new context on the same file. One tab is one worker. Close the tab and that core dies.

The Rizin WASM build comes from [rzwasi](https://github.com/IndAlok/rzwasi). The decompiler first uses [Kuna](https://github.com/Noelo-Lab/kuna), a Ghidra-derived decompiler compiled to WASM, then falls back to the self-hosted jsdec `pdd` engine. If neither is available, the view explicitly labels its `pdf` + `asm.pseudo` fallback instead of presenting it as compiled code.

An MCP server lives in [`mcp/`](mcp/). Same wasm, contexts on disk. Point any MCP client at it. See that folder.

## Screenshots

**Homepage**

![Homepage](public/Homepage.png)

**Terminal**

![Terminal](public/Terminal.png)

**Disassembly**

![Disassembly](public/Disassembly.png)

**Decompiler**

![Decompiler](public/Decompiler.png)

**Cross-references**

![Cross-references](public/Xrefs.png)

**Control flow graph**

![Graph](public/Graph.png)

**Hex dump**

![Hex Dump](public/HexDump.png)

**Strings**

![Strings](public/Strings.png)

**Imports**

![Imports](public/Imports.png)

**Exports**

![Exports](public/Exports.png)

**Sections**

![Sections](public/Sections.png)

**Binary info**

![Binary Info](public/BinInfo.png)

## What is in the app

- Tabs, each with its own worker
- Terminal with catalog autocomplete
- Disassembly, decompiler, xrefs, CFG, hex, strings, imports, exports, sections, bin info
- Scripts view (rizin cmd or JS with a sync `rz` API)
- Themes. Terminal and graph follow the active one
- Palette (`Ctrl`/`Cmd`+`K`) and view shortcuts (`Alt`+`1`..`9`)
- Snapshot, history, and `RZWEBPRJ` export that embeds the binary
- Hex and write-mode patches, then save the file

Formats are whatever the bundled Rizin build opens. ELF, PE, Mach-O, raw dumps.

## How it works

1. Open the app.
2. Drop a binary. Resume the old context or start a new one.
3. The worker mounts the file. Analysis runs as a job on that tab.
4. Snapshot or export `RZWEBPRJ` when you want a copy. History applies an older `.rzdb` onto the open file.

Files stay on the device. WebAssembly memory and IndexedDB only. Nothing is uploaded.

## Limits

- No `ptrace` in the browser.
- One `RzCore` per live context. That worker cannot take other commands until `aaa` returns.
- Cancel works between stages (`aa` then `aaa`/`aaaa`). Not mid-command.
- Restore needs `rzweb_apply_project` in the wasm you load. Older dists fall back to `Po` and show a notice.
- jsdec is an opt-in rzwasi build. Run the `Build jsdec WASM` workflow and publish a `wasm-v*` release before deploying with `build.sh`.

## True decompilation

The first decompilation request loads Kuna's WASM runtime and architecture specs
from the static `decompile.run` distribution, verifies the pinned WASM SHA-256
build ID, and runs it in the existing analysis Worker. The binary stays in the
browser Worker's virtual filesystem; only runtime/spec assets are downloaded.
Kuna's structured C output is tagged `kuna`. If Kuna cannot load or does not
support a target, the existing `pdd → pdg → pdc` path is used.

Set `VITE_KUNA_BASE_URL` to host the same Kuna static distribution yourself.

The production build script downloads the pinned `wasm-v1` release into
`public/wasm/wasm-v1` and embeds that versioned URL at build time. The same
directory contains the Emscripten glue, WASM binary, and version metadata, so
long-lived immutable caching cannot mix artifacts from different releases.

To refresh the engine:

1. Update `RZWASI_COMMIT`, `RIZIN_VERSION`, and `JSDEC_VERSION` in
   `.github/workflows/wasm.yml`.
2. Run **Build jsdec WASM**. The workflow boots the resulting module and fails
   unless its runtime command catalog exposes `pdd`.
3. Push a new tag such as `wasm-v2`; the workflow publishes the archive and
   checksum to that release.
4. Update `WASM_RELEASE` and the pinned `RZWASI_BUNDLE_SHA256` value used by the
   production build.

Set `VITE_WASM_BASE_URL` to override the self-hosted bundle. This is useful for
a local emulator or a separately hosted immutable distribution. Do not point a
production build at the mutable rzwasi Pages branch.

## Manual checks

Vitest cannot load `rizin.wasm`. After a wasm publish, click through:

- Two tabs. Rename in A, switch to B and back. The rename is still in A.
- Cold `RZWEBPRJ` from Home.
- Restore an older snapshot from history.
- Depth 2 job banner. Cancel between `aa` and `aaa`.
- Missing `rzweb_apply_project` shows the apply-project notice.

## Run it locally

Node 20.19+ or 22.12+. Ubuntu apt `nodejs` is 18. Vite then dies with `crypto.hash is not a function`. The repo pins 22 in `.nvmrc`.

If `node -v` still prints v18:

```bash
mkdir -p "$HOME/.local"
curl -fsSL https://nodejs.org/dist/v22.23.2/node-v22.23.2-linux-x64.tar.xz -o /tmp/node22.tar.xz
tar -xJf /tmp/node22.tar.xz -C "$HOME/.local"
ln -sfn "$HOME/.local/node-v22.23.2-linux-x64" "$HOME/.local/node"
export PATH="$HOME/.local/node/bin:$PATH"
```

Put that `export` in `~/.bashrc` so new terminals keep it.

```bash
cd rzweb
node -v
npm install
npm run dev
```

`node -v` must print v22. Open http://localhost:3000.

`npm run dev` first runs `scripts/prepare-dev-wasm.cjs`. It downloads the pinned
`wasm-v1` jsdec archive into `public/wasm/wasm-v1`, starts the WASM runtime, and
verifies that the native RzWeb session exposes `pdd`. The development server
then uses `/wasm/wasm-v1` through `.env.development`.

Set `RZWASI_BUNDLE_URL` to download from another verified archive. Set
`VITE_WASM_BASE_URL` only when the target directory already contains a complete
WASM distribution.

## Community

[Telegram](https://telegram.dog/rizinweb)

Built by [IndAlok](https://github.com/IndAlok). Powered by [Rizin](https://rizin.re).
