// decompile.run is the static distribution of Noelo-Lab/kuna. The binary being
// analyzed remains in this Worker's WASI filesystem and is never uploaded.
const DEFAULT_KUNA_BASE_URL = 'https://decompile.run';
const EXPECTED_KUNA_BUILD =
  'da87b2275661583d16e336b50fa09b796714e17f29170329c708a4b15c21c6cd';

interface KunaFunction {
  code?: string;
  error?: string;
}

interface KunaDecompileResult {
  functions?: KunaFunction[];
}

interface KunaRuntime {
  buildId(): Promise<string>;
  decompile(
    binary: Uint8Array,
    target: string,
    options: { mode: 'auto'; language: 'c-language' }
  ): Promise<KunaDecompileResult>;
}

interface KunaModule {
  loadKuna(options: { wasmUrl: string; specRoot: string }): Promise<KunaRuntime>;
}

let runtimePromise: Promise<KunaRuntime> | null = null;

function kunaBaseUrl(): string {
  const configured = (import.meta.env.VITE_KUNA_BASE_URL as string | undefined)?.replace(/\/+$/, '');
  return configured || DEFAULT_KUNA_BASE_URL;
}

async function loadRuntime(): Promise<KunaRuntime> {
  if (!runtimePromise) {
    const base = kunaBaseUrl();
    runtimePromise = import(/* @vite-ignore */ `${base}/kuna-web.js`)
      .then((module: KunaModule) =>
        module.loadKuna({
          wasmUrl: `${base}/kuna_wasm.wasm`,
          specRoot: `${base}/specs`,
        })
      )
      .catch(error => {
        runtimePromise = null;
        throw error;
      });
  }
  return runtimePromise;
}

export async function decompileWithKuna(
  binary: Uint8Array,
  address: number
): Promise<string | null> {
  try {
    const runtime = await loadRuntime();
    if ((await runtime.buildId()) !== EXPECTED_KUNA_BUILD) {
      return null;
    }
    const result = await runtime.decompile(
      new Uint8Array(binary),
      `0x${Math.max(0, Math.floor(address)).toString(16)}`,
      { mode: 'auto', language: 'c-language' }
    );
    const code = result.functions?.[0]?.code?.trim();
    return code || null;
  } catch {
    return null;
  }
}
