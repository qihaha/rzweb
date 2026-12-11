import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { randomId } from '@/lib/utils';

export interface SavedScript {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
}

interface ScriptState {
  scripts: SavedScript[];
  upsertScript: (name: string, content: string) => SavedScript;
  deleteScript: (id: string) => void;
}

const STARTER_SCRIPTS: SavedScript[] = [
  {
    id: 'starter-overview',
    name: 'overview.rz',
    content: '# 文件格式、节区和函数数量\ni\niS\nafl~?',
    updatedAt: 0,
  },
  {
    id: 'starter-strings',
    name: 'strings.rz',
    content: '# 静默列出字符串\nizzq',
    updatedAt: 0,
  },
  {
    id: 'starter-functions-js',
    name: 'list-functions.js',
    content:
      '// 使用同步 rz API 的 JavaScript 示例\n' +
      'const fns = rz.cmdj("aflj") || [];\n' +
      'rz.log(`函数数量：${fns.length}`);\n' +
      'for (const f of fns.slice(0, 25)) {\n' +
      '  rz.log(`0x${f.offset.toString(16).padStart(8, "0")}  ${f.name}`);\n' +
      '}',
    updatedAt: 0,
  },
];

export const useScriptStore = create<ScriptState>()(
  persist(
    (set, get) => ({
      scripts: STARTER_SCRIPTS,

      upsertScript: (name, content) => {
        const trimmed = name.trim() || '未命名';
        const existing = get().scripts.find((s) => s.name === trimmed);
        const script: SavedScript = {
          id: existing?.id ?? randomId(),
          name: trimmed,
          content,
          updatedAt: Date.now(),
        };
        set((state) => ({
          scripts: existing
            ? state.scripts.map((s) => (s.id === existing.id ? script : s))
            : [script, ...state.scripts],
        }));
        return script;
      },

      deleteScript: (id) => set((state) => ({ scripts: state.scripts.filter((s) => s.id !== id) })),
    }),
    {
      name: 'rzweb-scripts',
      partialize: (state) => ({ scripts: state.scripts }),
    }
  )
);
