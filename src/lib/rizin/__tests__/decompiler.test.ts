import { describe, expect, it } from 'vitest';
import {
  DECOMPILER_COMMANDS,
  validateDecompilerOutput,
} from '../decompiler';

describe('decompiler output validation', () => {
  it('prefers jsdec while keeping the other engines as fallbacks', () => {
    expect(DECOMPILER_COMMANDS).toEqual(['pdd', 'pdg', 'pdc']);
  });

  it('accepts non-empty decompiler output', () => {
    expect(validateDecompilerOutput('int main(void) {\n  return 0;\n}')).toEqual({
      ok: true,
      code: 'int main(void) {\n  return 0;\n}',
    });
  });

  it('rejects empty output instead of presenting it as code', () => {
    expect(validateDecompilerOutput('  \n')).toEqual({
      ok: false,
      reason: 'empty-output',
    });
  });

  it('rejects a failed command even if it printed text', () => {
    expect(validateDecompilerOutput('pdd plugin failed', '', true)).toEqual({
      ok: false,
      reason: 'command-failed',
    });
  });

  it('rejects command diagnostics', () => {
    expect(validateDecompilerOutput('', 'ERROR: Invalid command')).toEqual({
      ok: false,
      reason: 'command-failed',
    });
    expect(validateDecompilerOutput('ERROR: Unknown command pdd')).toEqual({
      ok: false,
      reason: 'command-failed',
    });
  });

  it('keeps valid output when unrelated diagnostics are also emitted', () => {
    expect(
      validateDecompilerOutput(
        'int main(void) {\n  return 0;\n}',
        "ERROR: Command 'ec*' does not exist."
      )
    ).toEqual({
      ok: true,
      code: 'int main(void) {\n  return 0;\n}',
    });
  });

  it('keeps valid code that merely contains an error-like string', () => {
    expect(validateDecompilerOutput('char *message = "ERROR: failed to open";')).toEqual({
      ok: true,
      code: 'char *message = "ERROR: failed to open";',
    });
  });
});
