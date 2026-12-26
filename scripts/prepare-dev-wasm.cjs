const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const release = 'wasm-v1';
const asset = 'rzwasi-0.9.1-jsdec-1562002.tar.gz';
const repository = process.env.GITHUB_REPOSITORY || 'qihaha/rzweb';
const bundleUrl =
  process.env.RZWASI_BUNDLE_URL ||
  `https://github.com/${repository}/releases/download/${release}/${asset}`;
const projectRoot = path.resolve(__dirname, '..');
const wasmRoot = path.join(projectRoot, 'public', 'wasm');
const targetDir = path.join(wasmRoot, release);
const verifyScript = path.join(__dirname, 'verify-jsdec.cjs');
const marker = path.join(projectRoot, 'node_modules', '.cache', 'rzweb', `${release}.verified`);

function hasRuntime(directory) {
  return ['rizin.js', 'rizin.wasm', 'VERSION'].every(file =>
    fs.existsSync(path.join(directory, file))
  );
}

function verify(directory) {
  execFileSync(process.execPath, [verifyScript, directory], { stdio: 'inherit' });
}

function markVerified() {
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, `${release} verified with pdd\n`);
}

async function downloadBundle(destination) {
  const response = await fetch(bundleUrl);
  if (!response.ok) {
    throw new Error(`Download failed with HTTP ${response.status}: ${bundleUrl}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(destination, bytes);
}

function extractBundle(archive, destination) {
  const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  if (entries.some(entry => entry.startsWith('/') || /(^|\/)\.\.(\/|$)/.test(entry))) {
    throw new Error('Refusing a WASM archive containing unsafe paths');
  }
  fs.mkdirSync(destination, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', destination], { stdio: 'inherit' });
}

async function prepare() {
  if (hasRuntime(targetDir)) {
    if (!fs.existsSync(marker)) {
      try {
        verify(targetDir);
        markVerified();
      } catch {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
    }
    if (fs.existsSync(marker)) {
      return;
    }
  }

  if (process.env.VITE_WASM_BASE_URL && process.env.VITE_WASM_BASE_URL !== `/wasm/${release}`) {
    console.log(`Using externally configured WASM at ${process.env.VITE_WASM_BASE_URL}`);
    return;
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rzweb-jsdec-'));
  const archive = path.join(tempRoot, asset);
  const stagingRoot = path.join(wasmRoot, `.${release}-staging-${process.pid}`);
  const stagingDir = path.join(stagingRoot, release);

  try {
    console.log(`Downloading ${release} jsdec runtime...`);
    await downloadBundle(archive);
    extractBundle(archive, stagingRoot);
    if (!hasRuntime(stagingDir)) {
      throw new Error('The downloaded archive does not contain a complete rzwasm distribution');
    }
    verify(stagingDir);
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.renameSync(stagingDir, targetDir);
    markVerified();
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }
}

prepare().catch(error => {
  console.error(`Unable to prepare the jsdec development runtime: ${error.message}`);
  console.error('Publish the wasm-v1 release with the Build jsdec WASM workflow, or set RZWASI_BUNDLE_URL to a verified archive.');
  process.exitCode = 1;
});
