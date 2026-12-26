import type {
  DecompilerFallbackReason,
} from '../context/types';

export type DecompilerCommand = 'pdd' | 'pdg' | 'pdc';

// pdd (jsdec) is the supported browser decompiler. pdg (rz-ghidra) and pdc are
// only fallbacks because they are either much heavier to build or less complete.
export const DECOMPILER_COMMANDS: readonly DecompilerCommand[] = ['pdd', 'pdg', 'pdc'];

const COMMAND_ERROR_RE =
  /(?:^|\n)\s*(?:error|fatal|invalid command|unknown command|command .* not found|unable to|failed to)\b/i;

export type DecompilerOutputValidation =
  | { ok: true; code: string }
  | { ok: false; reason: Extract<DecompilerFallbackReason, 'command-failed' | 'empty-output'> };

export function validateDecompilerOutput(
  output: string,
  diagnostic = '',
  commandFailed = false
): DecompilerOutputValidation {
  const code = output.trim();

  if (commandFailed) {
    return { ok: false, reason: 'command-failed' };
  }
  if (!code) {
    return {
      ok: false,
      reason: COMMAND_ERROR_RE.test(diagnostic.trim()) ? 'command-failed' : 'empty-output',
    };
  }
  if (COMMAND_ERROR_RE.test(code) && !/[{};]/.test(code)) {
    return { ok: false, reason: 'command-failed' };
  }

  return { ok: true, code };
}
