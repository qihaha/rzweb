import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FileCode2, Copy, Check, TriangleAlert } from 'lucide-react';
import type { RizinInstance } from '@/lib/rizin';
import type { DecompilerFallbackReason } from '@/lib/context/types';

interface DecompilerViewProps {
  rizin: RizinInstance;
  address: number;
  functionName?: string | null;
  className?: string;
}

const KEYWORDS = new Set([
  'if', 'else', 'while', 'for', 'return', 'goto', 'break', 'continue', 'switch', 'case', 'default',
  'do', 'sizeof', 'struct', 'union', 'enum', 'typedef', 'const', 'static', 'extern', 'void', 'int',
  'char', 'long', 'short', 'unsigned', 'signed', 'float', 'double', 'bool', 'volatile', 'register',
]);

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(0[xX][0-9a-fA-F]+|\b\d+\b)|([A-Za-z_]\w*)|(\s+)|([^\sA-Za-z_]+)/g;

// Token highlighter; React escapes each span's text, so this stays injection-safe.
function highlightLine(line: string, lineKey: number): ReactNode[] {
  const parts: ReactNode[] = [];
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  let token = 0;
  while ((match = TOKEN_RE.exec(line)) !== null) {
    const [text, comment, str, num, ident, ws] = match;
    if (ws) {
      parts.push(text);
    } else if (comment) {
      parts.push(<span key={`${lineKey}-${token}`} className="italic text-slate-400">{text}</span>);
    } else if (str) {
      parts.push(<span key={`${lineKey}-${token}`} className="text-emerald-400">{text}</span>);
    } else if (num) {
      parts.push(<span key={`${lineKey}-${token}`} className="text-amber-400">{text}</span>);
    } else if (ident && KEYWORDS.has(ident)) {
      parts.push(<span key={`${lineKey}-${token}`} className="text-purple-400">{text}</span>);
    } else {
      parts.push(text);
    }
    token++;
  }
  return parts;
}

export function DecompilerView({ rizin, address, functionName, className }: DecompilerViewProps) {
  const [code, setCode] = useState('');
  const [pseudo, setPseudo] = useState(false);
  const [engine, setEngine] = useState('');
  const [fallbackReason, setFallbackReason] = useState<DecompilerFallbackReason>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (address <= 0) {
      setCode('');
      return;
    }
    const requestId = ++requestRef.current;
    setLoading(true);
    rizin
      .getDecompilation(address)
      .then((result) => {
        if (requestId !== requestRef.current) return;
        setCode(result.code.trim());
        setPseudo(result.pseudo);
        setEngine(result.engine || (result.pseudo ? 'pseudo' : ''));
        setFallbackReason(result.fallbackReason || '');
      })
      .catch(() => {
        if (requestId === requestRef.current) {
          setCode('');
          setFallbackReason('');
        }
      })
      .finally(() => {
        if (requestId === requestRef.current) setLoading(false);
      });
  }, [rizin, address]);

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);

  const handleCopy = useCallback(() => {
    if (!code || !navigator.clipboard) return;
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    });
  }, [code]);

  if (address <= 0) {
    return (
      <div className={cn('flex h-full flex-col items-center justify-center gap-3 text-muted-foreground', className)}>
        <FileCode2 className="h-12 w-12 opacity-30" />
        <p className="text-sm">选择一个函数进行反编译。</p>
      </div>
    );
  }

  const lines = code ? code.split('\n') : [];
  const fallbackMessage =
    fallbackReason === 'no-engine'
      ? '当前构建没有可用的反编译器。以下内容是 pdf 生成的伪代码反汇编，并非真正的反编译结果。'
      : fallbackReason === 'command-failed'
        ? '反编译命令存在，但执行失败。以下内容是 pdf 生成的伪代码反汇编。'
        : '反编译命令没有产生可用输出。以下内容是 pdf 生成的伪代码反汇编。';

  return (
    <div className={cn('flex h-full flex-col', className)}>
      <div className="flex items-center gap-2 border-b border-slate-700 bg-slate-900 px-3 py-2">
        <FileCode2 className="h-3.5 w-3.5 text-slate-300" />
        <span className="font-mono text-xs text-slate-100">
          {pseudo ? '伪代码反汇编' : '反编译器'}{functionName ? ` - ${functionName}` : ''}
        </span>
        {engine ? (
          <span
            title={
              engine === 'pseudo'
                ? fallbackMessage
                : engine === 'kuna'
                  ? 'Kuna（Ghidra 系）本地反编译器'
                  : `反编译命令：${engine}`
            }
            className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-200"
          >
            {engine}
          </span>
        ) : null}
        <button
          type="button"
          onClick={handleCopy}
          disabled={!code}
          title="复制反编译代码"
          className="ml-auto flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>

      {pseudo ? (
        <div className="flex items-start gap-2 border-b border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{fallbackMessage}</span>
        </div>
      ) : null}

      <div className="flex-1 overflow-auto bg-[#0f172a]">
        {loading && lines.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">反编译中…</div>
        ) : lines.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-slate-400">
            此函数没有可用输出。
          </div>
        ) : (
          <pre className="min-w-max p-3 font-mono text-xs leading-relaxed text-slate-200">
            {lines.map((line, i) => (
              <div key={i} className="flex">
                <span className="mr-4 w-8 shrink-0 select-none text-right text-slate-600">{i + 1}</span>
                <span className="whitespace-pre">{highlightLine(line, i)}</span>
              </div>
            ))}
          </pre>
        )}
      </div>
    </div>
  );
}
