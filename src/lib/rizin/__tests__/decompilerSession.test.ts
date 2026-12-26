import { describe, expect, it, vi } from 'vitest';
import { RizinSession } from '../rizinSession';
import type { RizinCommandHelpEntry } from '../rizinProtocol';

type CommandResult = {
  output: string;
  diagnostic?: string;
  failed?: boolean;
};

function commandEntry(name: string): RizinCommandHelpEntry {
  return { name };
}

function createSession(
  commands: string[],
  respond: (command: string) => CommandResult
) {
  const session = Object.create(RizinSession.prototype) as RizinSession;
  const catalog = Object.fromEntries(commands.map(name => [name, commandEntry(name)]));
  const run = vi.fn((command: string) => {
    const result = respond(command);
    return {
      output: result.output,
      diagnostic: result.diagnostic ?? '',
      failed: result.failed ?? false,
      truncated: false,
      durationMs: 0,
    };
  });
  const pseudocode = vi.fn(() => 'eax = 0');

  Object.assign(session, {
    _isOpen: true,
    commandCatalogCache: catalog,
    decompilerCmd: null,
    runSessionCommand: run,
    getPseudocode: pseudocode,
    stripAnsi: (value: string) => value,
  });

  return { session, run, pseudocode };
}

describe('RizinSession decompilation selection', () => {
  it('uses and caches pdd only after a successful execution', () => {
    const { session, run } = createSession(['pdd', 'pdc'], command => {
      if (command.startsWith('pdd')) return { output: 'int main(void) { return 0; }' };
      return { output: 'int main(void) { return 1; }' };
    });

    const result = session.getDecompilation(0x401000);

    expect(result).toEqual({
      code: 'int main(void) { return 0; }',
      pseudo: false,
      engine: 'pdd',
      fallbackReason: '',
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rejects a catalogued command that fails and tries the next engine', () => {
    const { session, run } = createSession(['pdd', 'pdg', 'pdc'], command => {
      if (command.startsWith('pdd')) return { output: '', diagnostic: 'ERROR: jsdec failed' };
      if (command.startsWith('pdg')) return { output: 'int main(void) { return 2; }' };
      return { output: '' };
    });

    const result = session.getDecompilation(0x401000);

    expect(result.engine).toBe('pdg');
    expect(result.pseudo).toBe(false);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('accepts pdd output even when the runtime emits unrelated diagnostics', () => {
    const { session } = createSession(['pdd'], () => ({
      output: 'int main(void) { return 0; }',
      diagnostic: "ERROR: Command 'ec*' does not exist.",
    }));

    expect(session.getDecompilation(0x401000)).toEqual({
      code: 'int main(void) { return 0; }',
      pseudo: false,
      engine: 'pdd',
      fallbackReason: '',
    });
  });

  it('never turns command error text into decompiled code', () => {
    const { session, pseudocode } = createSession(['pdd'], () => ({
      output: 'ERROR: Unknown command pdd',
    }));

    const result = session.getDecompilation(0x401000);

    expect(result).toEqual({
      code: 'eax = 0',
      pseudo: true,
      engine: 'pseudo',
      fallbackReason: 'command-failed',
    });
    expect(pseudocode).toHaveBeenCalledTimes(1);
  });

  it('reports a missing engine separately from failed command output', () => {
    const { session, run } = createSession([], () => ({ output: '' }));

    expect(session.getDecompilation(0x401000).fallbackReason).toBe('no-engine');
    expect(run).not.toHaveBeenCalled();
  });
});
