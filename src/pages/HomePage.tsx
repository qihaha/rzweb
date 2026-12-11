import { useState, useCallback, useEffect, useRef, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { useFileStore, useSettingsStore } from '@/stores';
import { Button, Spinner, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui';
import { FileDropZone } from '@/components/file';
import { formatSize } from '@/lib/utils/format';
import { getRizinVersion } from '@/lib/utils/version';
import {
  computeFileHash,
  createContext,
  decodeProjectBundle,
  deleteContext,
  getArtifact,
  getCurrentRzdb,
  listContexts,
  listContextsForHash,
  type RzwebContext,
} from '@/lib/rizin';
import { Moon, Sun, Terminal, FolderOpen, Trash2, Download, AlertTriangle } from 'lucide-react';
import { useTheme } from '@/providers';

interface PendingLaunch {
  name: string;
  data: Uint8Array;
  size: number;
  hash: string;
  existing: RzwebContext[];
}

export default function HomePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { setCurrentFile, recentFiles } = useFileStore();
  const { cacheVersions, setCacheVersions, analysisDepth } = useSettingsStore();
  const { setTheme, resolvedTheme } = useTheme();

  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [openingContextId, setOpeningContextId] = useState<string | null>(null);
  const [rizinVersion, setRizinVersion] = useState('...');
  const [contexts, setContexts] = useState<RzwebContext[]>([]);
  const [pendingLaunch, setPendingLaunch] = useState<PendingLaunch | null>(null);
  const [contextToDelete, setContextToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deletingContext, setDeletingContext] = useState(false);
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [urlLoadError, setUrlLoadError] = useState<string | null>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  const refreshLibrary = useCallback(() => {
    void listContexts().then(setContexts);
  }, []);

  useEffect(() => {
    getRizinVersion().then(setRizinVersion);
    refreshLibrary();
  }, [refreshLibrary]);

  const handleFileSelect = useCallback((nextFile: File) => {
    setFile(nextFile);
    setPendingLaunch(null);
  }, []);

  const launchContext = useCallback((params: {
    id: string;
    name: string;
    data: Uint8Array;
    size: number;
    projectData?: Uint8Array;
    artifactHash?: string;
  }) => {
    setCurrentFile({
      id: params.id,
      name: params.name,
      data: params.data,
      size: params.size,
      loadedAt: Date.now(),
      projectData: params.projectData,
      artifactHash: params.artifactHash,
    });
    navigate(`/analyze?cache=${cacheVersions}`);
  }, [navigate, setCurrentFile, cacheVersions]);

  const resumeContext = useCallback(async (ctx: RzwebContext, data?: Uint8Array) => {
    setOpeningContextId(ctx.id);
    try {
      const artifact = data ? { data, fileSize: data.byteLength } : await getArtifact(ctx.artifactHash);
      if (!artifact) {
        toast.error('该上下文对应的二进制文件已不存在。');
        refreshLibrary();
        return;
      }
      const rzdb = await getCurrentRzdb(ctx.id);
      launchContext({
        id: ctx.id,
        name: ctx.name,
        data: artifact.data,
        size: artifact.fileSize,
        projectData: rzdb,
        artifactHash: ctx.artifactHash,
      });
    } catch {
      toast.error('无法重新打开该上下文。');
    } finally {
      setOpeningContextId(null);
    }
  }, [launchContext, refreshLibrary]);

  const handleOpenProjectClick = useCallback(() => {
    projectInputRef.current?.click();
  }, []);

  const handleProjectFileSelected = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const projectFile = event.target.files?.[0];
    event.target.value = '';
    if (!projectFile) return;

    try {
      const bytes = new Uint8Array(await projectFile.arrayBuffer());
      const bundle = decodeProjectBundle(bytes);
      if (!bundle) {
        toast.error('该项目文件需要对应的二进制文件。请先打开二进制文件，再加载项目。');
        return;
      }
      const ctx = await createContext({
        name: bundle.name,
        data: bundle.binary,
        analysisDepth,
        rzdb: bundle.rzdb,
      });
      launchContext({
        id: ctx.id,
        name: ctx.name,
        data: bundle.binary,
        size: bundle.binary.byteLength,
        projectData: bundle.rzdb,
        artifactHash: ctx.artifactHash,
      });
    } catch {
      toast.error('无法打开所选项目文件。');
    }
  }, [analysisDepth, launchContext]);

  const openBinaryData = useCallback(async (name: string, data: Uint8Array, size: number, autoResume = false) => {
    setIsProcessing(true);
    try {
      const hash = await computeFileHash(data);
      const existing = await listContextsForHash(hash);
      if (existing.length > 0) {
        if (autoResume) {
          await resumeContext(existing[0], data);
          return;
        }
        setPendingLaunch({ name, data, size, hash, existing });
        return;
      }
      const ctx = await createContext({ name, data, analysisDepth });
      launchContext({
        id: ctx.id,
        name: ctx.name,
        data,
        size,
        artifactHash: ctx.artifactHash,
      });
    } catch {
      toast.error('无法打开所选二进制文件。');
    } finally {
      setIsProcessing(false);
    }
  }, [analysisDepth, launchContext, resumeContext]);

  const handleOpenRizin = useCallback(async () => {
    if (!file) return;
    const data = new Uint8Array(await file.arrayBuffer());
    await openBinaryData(file.name, data, file.size);
  }, [file, openBinaryData]);

  useEffect(() => {
    const fileUrl = searchParams.get('file');
    if (!fileUrl) return;

    let cancelled = false;
    const loadFromUrl = async () => {
      setIsUrlLoading(true);
      setUrlLoadError(null);
      try {
        const response = await fetch(fileUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const blob = await response.blob();
        if (cancelled) return;

        const fileName = (() => {
          try {
            const url = new URL(fileUrl);
            const last = url.pathname.split('/').filter(Boolean).pop();
            return last ? decodeURIComponent(last) : 'remote-binary';
          } catch {
            return 'remote-binary';
          }
        })();

        const remoteFile = new File([blob], fileName, {
          type: 'application/octet-stream',
        });

        const maxSize = 100 * 1024 * 1024;
        if (remoteFile.size > maxSize) {
          throw new Error(`文件过大（${formatSize(remoteFile.size)}），最大支持 ${formatSize(maxSize)}。`);
        }
        if (remoteFile.size === 0) {
          throw new Error('下载的文件为空。');
        }

        setFile(remoteFile);
        setPendingLaunch(null);
        const data = new Uint8Array(await remoteFile.arrayBuffer());
        await openBinaryData(remoteFile.name, data, remoteFile.size, true);
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : '下载文件失败。';
        setUrlLoadError(message);
        toast.error(`URL 加载失败：${message}`);
        setSearchParams({}, { replace: true });
      } finally {
        if (!cancelled) setIsUrlLoading(false);
      }
    };

    void loadFromUrl();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleResumeLatest = useCallback(() => {
    if (!pendingLaunch) return;
    void resumeContext(pendingLaunch.existing[0], pendingLaunch.data);
  }, [pendingLaunch, resumeContext]);

  const handleCreateNewContext = useCallback(async () => {
    if (!pendingLaunch) return;
    setIsProcessing(true);
    try {
      const ctx = await createContext({
        name: pendingLaunch.name,
        data: pendingLaunch.data,
        analysisDepth,
      });
      launchContext({
        id: ctx.id,
        name: ctx.name,
        data: pendingLaunch.data,
        size: pendingLaunch.size,
        artifactHash: ctx.artifactHash,
      });
    } catch {
      toast.error('无法创建新上下文。');
    } finally {
      setIsProcessing(false);
    }
  }, [analysisDepth, launchContext, pendingLaunch]);

  const handleDeleteContext = useCallback(async () => {
    if (!contextToDelete) return;
    setDeletingContext(true);
    try {
      await deleteContext(contextToDelete.id);
      setContextToDelete(null);
      refreshLibrary();
      toast.success('上下文已删除');
    } catch {
      toast.error('无法删除该上下文。');
    } finally {
      setDeletingContext(false);
    }
  }, [contextToDelete, refreshLibrary]);

  const formatHash = useCallback((hash: string) => `${hash.slice(0, 12)}...${hash.slice(-6)}`, []);
  const formatJobStatus = useCallback((job: RzwebContext['job']) => {
    return { idle: '空闲', analyzing: '分析中', failed: '失败' }[job] ?? job;
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="flex h-12 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Terminal className="h-5 w-5 text-primary" />
          <span className="font-mono font-bold text-primary">二进制分析</span>
          <span className="text-[10px] font-mono text-muted-foreground">v{rizinVersion}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'rizin-light' : 'rizin-dark')}
            title="切换浅色 / 深色"
          >
            {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-3 sm:p-6">
        <div className="w-full max-w-2xl">
          <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
            {isUrlLoading && (
              <div className="mb-4 flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
                <Spinner size="md" />
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <Download className="h-4 w-4" />
                    正在从 URL 下载二进制文件
                  </p>
                  <p className="mt-0.5 text-xs font-mono text-muted-foreground">
                    正在获取并加载远程文件以进行分析…
                  </p>
                </div>
              </div>
            )}

            {urlLoadError && !isUrlLoading && (
              <div className="mb-4 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div>
                  <p className="text-sm font-medium text-destructive">URL 加载失败</p>
                  <p className="mt-0.5 break-all text-xs font-mono text-muted-foreground">{urlLoadError}</p>
                  <p className="mt-1 text-[10px] font-mono text-muted-foreground">
                    请确保服务器允许跨域请求（CORS），且 URL 可访问。
                  </p>
                </div>
              </div>
            )}

            <FileDropZone
              onFileSelect={handleFileSelect}
              selectedFile={file}
              onClear={() => { setFile(null); setPendingLaunch(null); }}
            />

            {pendingLaunch && (
              <div className="mt-4 rounded border border-amber-500/40 bg-amber-500/10 p-3">
                <p className="text-xs font-medium text-foreground">
                  此二进制文件已有 {pendingLaunch.existing.length} 个上下文。
                </p>
                <p className="mt-1 text-[10px] font-mono text-muted-foreground">
                  继续会保留名称、注释和分析结果；新建上下文会开启独立历史。
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={handleResumeLatest} loading={openingContextId === pendingLaunch.existing[0]?.id}>
                    继续 {pendingLaunch.existing[0]?.name}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleCreateNewContext()} loading={isProcessing}>
                    新建上下文
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-mono text-muted-foreground">
                <input
                  type="checkbox"
                  checked={cacheVersions}
                  onChange={(event) => setCacheVersions(event.target.checked)}
                  className="h-3 w-3 rounded border-border"
                />
                离线缓存
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={projectInputRef}
                  type="file"
                  accept=".rzdb,.rzwebprj,application/octet-stream"
                  className="hidden"
                  onChange={handleProjectFileSelected}
                />
                <Button variant="outline" onClick={handleOpenProjectClick} title="打开已保存的项目">
                  <FolderOpen className="mr-1.5 h-4 w-4" />
                  打开项目
                </Button>
                <Button
                  onClick={handleOpenRizin}
                  disabled={!file || isProcessing}
                  loading={isProcessing && !pendingLaunch}
                >
                  分析
                </Button>
              </div>
            </div>
          </div>

          {contexts.length > 0 && (
            <div className="mt-6 rounded border border-border bg-card/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-[10px] font-mono text-muted-foreground">历史上下文</p>
                <p className="text-[10px] font-mono text-muted-foreground">
                  点击名称继续
                </p>
              </div>
              <div className="space-y-2">
                {contexts.slice(0, 8).map((ctx) => {
                  const isOpening = openingContextId === ctx.id;
                  return (
                    <div
                      key={ctx.id}
                      className="flex w-full items-center gap-2 rounded border border-border/60 bg-background/40 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => void resumeContext(ctx)}
                        disabled={isOpening}
                        className="min-w-0 flex-1 text-left transition hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <div className="truncate text-xs font-mono text-foreground">{ctx.name}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-mono text-muted-foreground">
                          <span>{formatSize(ctx.fileSize)}</span>
                          <span>{formatHash(ctx.artifactHash)}</span>
                          <span>{formatJobStatus(ctx.job)}</span>
                          <span>{new Date(ctx.updatedAt).toLocaleDateString('zh-CN')}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setContextToDelete({ id: ctx.id, name: ctx.name })}
                        className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive"
                        title="删除上下文"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {recentFiles.length > 0 && (
            <div className="mt-4 rounded border border-border bg-card/50 p-3">
              <p className="mb-2 text-[10px] font-mono text-muted-foreground">最近打开</p>
              <div className="space-y-1">
                {recentFiles.slice(0, 3).map((recentFile) => (
                  <div key={`${recentFile.name}-${recentFile.loadedAt}`} className="flex justify-between text-xs font-mono">
                    <span className="max-w-[200px] truncate text-foreground">{recentFile.name}</span>
                    <span className="text-muted-foreground">{formatSize(recentFile.size)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <Dialog
        open={contextToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletingContext) setContextToDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除上下文？</DialogTitle>
            <DialogDescription>
              将删除“{contextToDelete?.name}”及其快照。如果其他上下文仍在使用，该二进制文件会保留。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setContextToDelete(null)} disabled={deletingContext}>
              取消
            </Button>
            <Button variant="destructive" onClick={() => void handleDeleteContext()} loading={deletingContext}>
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
