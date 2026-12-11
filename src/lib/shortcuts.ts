import type { ActivePanel } from '@/stores';

// Show the right modifier name for the host platform.
const isMac =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');

export const MOD_KEY = isMac ? 'Cmd' : 'Ctrl';
export const ALT_KEY = 'Alt';

export interface ViewShortcut {
  view: ActivePanel;
  label: string;
}

// Order drives Alt+1..Alt+9 view switching. Capped at 9 single-digit combos.
export const VIEW_SHORTCUTS: readonly ViewShortcut[] = [
  { view: 'terminal', label: '终端' },
  { view: 'disasm', label: '反汇编' },
  { view: 'hex', label: '十六进制' },
  { view: 'strings', label: '字符串' },
  { view: 'graph', label: '图' },
  { view: 'imports', label: '导入' },
  { view: 'exports', label: '导出' },
  { view: 'sections', label: '节区' },
  { view: 'info', label: '信息' },
];

// Palette-navigable views without an Alt shortcut.
export const EXTRA_VIEWS: readonly ViewShortcut[] = [
  { view: 'decompiler', label: '反编译' },
  { view: 'xrefs', label: '交叉引用' },
  { view: 'scripts', label: '脚本' },
  { view: 'flags', label: '标记' },
  { view: 'callgraph', label: '调用图' },
];

export interface KeyShortcut {
  keys: string[];
  description: string;
}

export const GLOBAL_SHORTCUTS: readonly KeyShortcut[] = [
  { keys: [MOD_KEY, 'K'], description: '命令面板' },
  { keys: [MOD_KEY, 'B'], description: '切换侧边栏' },
  { keys: [MOD_KEY, ','], description: '设置' },
  { keys: [MOD_KEY, '/'], description: '键盘快捷键' },
  { keys: ['Esc'], description: '关闭对话框' },
];
