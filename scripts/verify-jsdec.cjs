const fs = require('node:fs');
const path = require('node:path');

const distDir = path.resolve(process.argv[2] || 'dist/wasm');
const gluePath = path.join(distDir, 'rizin.js');

if (!fs.existsSync(gluePath)) {
  console.error(`Missing Emscripten glue: ${gluePath}`);
  process.exit(1);
}

let stdout = '';
let stderr = '';
let markReady;
const ready = new Promise(resolve => {
  markReady = resolve;
});

const moduleObject = { exports: {} };
const Module = {
  noInitialRun: true,
  print: text => {
    stdout += `${text}\n`;
  },
  printErr: text => {
    stderr += `${text}\n`;
  },
  locateFile: file => path.join(distDir, file),
  onRuntimeInitialized: markReady,
};

const source = fs.readFileSync(gluePath, 'utf8');
new Function('Module', 'require', 'module', 'exports', '__filename', '__dirname', source)(
  Module,
  require,
  moduleObject,
  moduleObject.exports,
  gluePath,
  distDir
);

const timeout = new Promise((_, reject) => {
  setTimeout(() => reject(new Error('Timed out while initializing rizin.wasm')), 30_000).unref();
});

Promise.race([ready, timeout])
  .then(() => {
    if (
      typeof Module.cwrap !== 'function' ||
      typeof Module._rzweb_create_session !== 'function' ||
      typeof Module._rzweb_get_command_catalog !== 'function'
    ) {
      throw new Error('The WASM build does not expose the RzWeb native session API');
    }

    const createSession = Module.cwrap('rzweb_create_session', 'number', []);
    const getCommandCatalog = Module.cwrap('rzweb_get_command_catalog', 'string', ['number']);
    const sessionId = createSession();
    if (sessionId <= 0) {
      throw new Error('The WASM runtime failed to create an analysis session');
    }

    const parsed = JSON.parse(getCommandCatalog(sessionId));
    const commands = Array.isArray(parsed)
      ? parsed.map(entry => entry.name || entry.cmd)
      : Object.keys(parsed || {});
    Module.cwrap('rzweb_close_session', 'number', ['number'])(sessionId);

    if (!commands.includes('pdd')) {
      throw new Error('The WASM runtime initialized, but did not register the pdd command');
    }
    console.log(`Verified jsdec runtime: pdd is registered (${commands.length} commands)`);
  })
  .catch(error => {
    if (stderr.trim()) console.error(stderr.trim());
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
