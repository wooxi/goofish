"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { toast } from "sonner";
import {
  BookOpen,
  Copy,
  Download,
  Eye,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";

export interface BindTaskRow {
  id: number;
  productId: string;
  productTitle: string;
  mode: "nocard" | "group" | "kind" | string;
  targetId: string;
  targetName: string;
  deliveryMessage?: string;
  templateName: string;
  singleSend: boolean;
  autoPublish: boolean;
  status: "PENDING" | "RUNNING" | "DONE" | "NEED_LOGIN" | "ERROR" | string;
  attempts: number;
  message: string;
  updatedAt: string;
}

export interface ExtHeartbeatState {
  lastSeenAt: string;
  loggedIn: boolean | null;
  accountName: string;
  version: string;
  online: boolean;
}

export const BIND_STATUS_META: Record<
  string,
  {
    label: string;
    tone: StatusTone;
    variant: "default" | "secondary" | "destructive" | "outline";
  }
> = {
  PENDING: { label: "待配置", tone: "warning", variant: "secondary" },
  RUNNING: { label: "配置中", tone: "info", variant: "default" },
  DONE: { label: "已完成", tone: "success", variant: "default" },
  NEED_LOGIN: { label: "需登录", tone: "danger", variant: "destructive" },
  ERROR: { label: "失败", tone: "danger", variant: "destructive" },
};

export function getDeliveryModeLabel(mode: string): {
  label: string;
  tone: StatusTone;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (mode === "nocard") return { label: "无卡消息", tone: "info", variant: "default" };
  return { label: "待配置", tone: "neutral", variant: "outline" };
}

function truncateText(text: string, max = 48): string {
  const value = text.replace(/\s+/g, " ").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function BindTaskTarget({ task }: { task: BindTaskRow }) {
  if (task.mode === "nocard") {
    const message = truncateText(task.deliveryMessage || "");
    return message ? <span>{message}</span> : <span className="text-muted-foreground">无卡消息</span>;
  }
  return <span>{task.targetName || "-"}</span>;
}

export function useBindQueueState() {
  const [tasks, setTasks] = React.useState<BindTaskRow[]>([]);
  const [heartbeat, setHeartbeat] = React.useState<ExtHeartbeatState>({
    lastSeenAt: "",
    loggedIn: null,
    accountName: "",
    version: "",
    online: false,
  });
  const [tokenMasked, setTokenMasked] = React.useState("");
  const [fullToken, setFullToken] = React.useState("");

  const refresh = React.useCallback(async (reveal = false) => {
    try {
      const res = await fetch(`/api/bind-queue${reveal ? "?reveal=1" : ""}`);
      const json = await res.json();
      if (json.ok) {
        setTasks(json.data.tasks || []);
        setHeartbeat(json.data.heartbeat);
        setTokenMasked(json.data.tokenMasked || "");
        if (json.data.token) setFullToken(json.data.token);
      }
    } catch {
      // ignore transient poll error
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    const loadOnce = () => {
      fetch("/api/bind-queue")
        .then((r) => r.json())
        .then((json) => {
          if (!active || !json.ok) return;
          setTasks(json.data.tasks || []);
          setHeartbeat(json.data.heartbeat);
          setTokenMasked(json.data.tokenMasked || "");
        })
        .catch(() => {});
    };
    loadOnce();
    const timer = setInterval(loadOnce, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return { tasks, heartbeat, tokenMasked, fullToken, refresh };
}

const emptySubscribe = () => () => {};

type TaskFilter = "ALL" | "ACTIVE" | "ERROR" | "DONE";

export function ExtBindStatus({
  mode = "full",
  onQueueChanged,
}: {
  mode?: "full" | "compact";
  onQueueChanged?: () => void;
}) {
  const { tasks, heartbeat, tokenMasked, fullToken, refresh } = useBindQueueState();
  const origin = React.useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ""
  );
  const [rotating, setRotating] = React.useState(false);
  const [taskFilter, setTaskFilter] = React.useState<TaskFilter>("ALL");
  const [guideOpen, setGuideOpen] = React.useState(false);

  const counts = React.useMemo(() => {
    let pending = 0;
    let running = 0;
    let needLogin = 0;
    let error = 0;
    let done = 0;
    for (const t of tasks) {
      if (t.status === "PENDING") pending++;
      else if (t.status === "RUNNING") running++;
      else if (t.status === "NEED_LOGIN") needLogin++;
      else if (t.status === "ERROR") error++;
      else if (t.status === "DONE") done++;
    }
    return {
      pending,
      running,
      needLogin,
      error,
      done,
      active: pending + running,
      failed: needLogin + error,
    };
  }, [tasks]);

  const filteredTasks = React.useMemo(() => {
    if (taskFilter === "ACTIVE") {
      return tasks.filter((t) => t.status === "PENDING" || t.status === "RUNNING");
    }
    if (taskFilter === "ERROR") {
      return tasks.filter((t) => t.status === "NEED_LOGIN" || t.status === "ERROR");
    }
    if (taskFilter === "DONE") {
      return tasks.filter((t) => t.status === "DONE");
    }
    return tasks;
  }, [tasks, taskFilter]);

  const prevDoneRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (prevDoneRef.current !== null && counts.done > prevDoneRef.current) {
      onQueueChanged?.();
    }
    prevDoneRef.current = counts.done;
  }, [counts.done, onQueueChanged]);

  async function handleCopyToken() {
    let tok = fullToken;
    if (!tok) {
      const res = await fetch("/api/bind-queue?reveal=1");
      const json = await res.json();
      if (json.ok && json.data.token) {
        tok = json.data.token;
      }
    }
    if (!tok) return;
    await navigator.clipboard.writeText(tok);
    toast.success("已复制配对密钥");
  }

  async function handleRotateToken() {
    setRotating(true);
    try {
      const res = await fetch("/api/bind-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotateToken" }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已重置密钥");
      await refresh(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "重置失败");
    } finally {
      setRotating(false);
    }
  }

  async function handleRetryFailed() {
    const res = await fetch("/api/bind-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry" }),
    });
    const json = await res.json();
    if (json.ok) {
      toast.success(`已重新入队 ${json.data.retried} 个任务`);
      await refresh(false);
      onQueueChanged?.();
    }
  }

  async function handleClearDone() {
    const res = await fetch("/api/bind-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clearDone" }),
    });
    const json = await res.json();
    if (json.ok) {
      toast.success(`已清理 ${json.data.cleared} 条完成记录`);
      await refresh(false);
      onQueueChanged?.();
    }
  }

  const downloadHref = origin
    ? `/api/bind-queue/extension?origin=${encodeURIComponent(origin)}`
    : "/api/bind-queue/extension";

  const statusBadge = heartbeat.online ? (
    heartbeat.loggedIn === false ? (
      <StatusBadge tone="danger" dot>
        未登录闲管家
      </StatusBadge>
    ) : (
      <StatusBadge tone="success" dot pulse>
        {heartbeat.accountName || "在线"}
        {heartbeat.version ? ` v${heartbeat.version}` : ""}
      </StatusBadge>
    )
  ) : (
    <StatusBadge tone="neutral" dot>
      未连接
    </StatusBadge>
  );

  if (mode === "compact") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card px-4 py-3 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-50 text-primary">
            <Puzzle className="h-4 w-4" />
          </div>
          <span className="font-medium text-slate-900">浏览器助手</span>
          {statusBadge}
          {counts.active > 0 && (
            <StatusBadge tone="info" className="tabular-nums">
              队列 {counts.pending}/{counts.running}
            </StatusBadge>
          )}
          {counts.failed > 0 && (
            <StatusBadge tone="danger" className="tabular-nums">
              异常 {counts.failed}
            </StatusBadge>
          )}
          {counts.done > 0 && (
            <StatusBadge tone="success" className="tabular-nums">
              完成 {counts.done}
            </StatusBadge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {counts.failed > 0 && (
            <Button size="sm" variant="outline" onClick={handleRetryFailed}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              重试失败
            </Button>
          )}
          {counts.done > 0 && (
            <Button size="sm" variant="ghost" onClick={handleClearDone}>
              <Trash2 className="mr-1 h-3.5 w-3.5" />
              清空已完成
            </Button>
          )}
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/settings" />}>
            <Download className="mr-1 h-3.5 w-3.5" />
            {heartbeat.online ? "扩展设置" : "下载扩展"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* 头部：标题 + 状态 + 心跳 + 安装说明/下载 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">浏览器助手</span>
          {statusBadge}
          {heartbeat.lastSeenAt && (
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {new Date(heartbeat.lastSeenAt).toLocaleTimeString("zh-CN", { hour12: false })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => setGuideOpen(true)}
          >
            <BookOpen className="mr-1 h-3.5 w-3.5" />
            安装说明
          </Button>
          <Button
            size="xs"
            variant="outline"
            nativeButton={false}
            render={<a href={downloadHref} download="goofish-erp-auto-bind-ext.zip" />}
          >
            <Download className="mr-1 h-3.5 w-3.5" />
            下载扩展 (.zip)
          </Button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        {/* 凭证行 */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs text-slate-600">通信地址</Label>
            <Input readOnly value={origin} className="h-9 bg-slate-50/70 font-mono text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-600">配对密钥</Label>
            <div className="flex gap-1.5">
              <Input
                readOnly
                value={fullToken || tokenMasked}
                className="h-9 bg-slate-50/70 font-mono text-xs"
              />
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-9 w-9 shrink-0"
                title="查看明文"
                onClick={() => refresh(true)}
              >
                <Eye className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-9 w-9 shrink-0"
                title="复制密钥"
                onClick={handleCopyToken}
              >
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-9 w-9 shrink-0"
                title="重置密钥"
                disabled={rotating}
                onClick={handleRotateToken}
              >
                <RefreshCw className={`h-4 w-4 ${rotating ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </div>

        {/* 任务队列区 */}
        <div className="flex flex-1 flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { key: "ALL", label: "全部", count: tasks.length },
                  { key: "ACTIVE", label: "进行中", count: counts.active },
                  { key: "ERROR", label: "异常", count: counts.failed },
                  { key: "DONE", label: "已完成", count: counts.done },
                ] as const
              ).map((tab) => {
                const active = taskFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTaskFilter(tab.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors tabular-nums ${
                      active
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {counts.failed > 0 && (
                <Button type="button" size="xs" variant="outline" onClick={handleRetryFailed}>
                  <RotateCcw className="mr-1 h-3 w-3" />
                  重试异常
                </Button>
              )}
              {counts.done > 0 && (
                <Button type="button" size="xs" variant="ghost" onClick={handleClearDone}>
                  <Trash2 className="mr-1 h-3 w-3" />
                  清理已完成
                </Button>
              )}
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="flex min-h-[140px] flex-1 items-center justify-center rounded-lg border border-dashed border-border/80 bg-slate-50/50 text-xs text-muted-foreground">
              暂无队列任务
            </div>
          ) : (
            <div className="max-h-[240px] flex-1 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70 bg-white">
              {filteredTasks.map((task) => {
                const modeMeta = getDeliveryModeLabel(task.mode);
                const statusMeta = BIND_STATUS_META[task.status] ?? {
                  label: task.status,
                  tone: "neutral" as StatusTone,
                  variant: "outline" as const,
                };
                return (
                  <div
                    key={task.id}
                    className="flex flex-col gap-1 px-3 py-2 text-xs transition-colors hover:bg-slate-50/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
                        {task.productTitle}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge tone={modeMeta.tone}>{modeMeta.label}</StatusBadge>
                        <StatusBadge tone={statusMeta.tone} dot>
                          {statusMeta.label}
                        </StatusBadge>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="min-w-0 truncate">
                        {task.status === "ERROR" || task.status === "NEED_LOGIN" ? (
                          task.message || task.targetName
                        ) : (
                          <BindTaskTarget task={task} />
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {task.productId}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 安装说明轻量弹窗 */}
      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Chrome 扩展安装步骤（v1.1.0）</DialogTitle>
          </DialogHeader>
          <div className="space-y-2.5 text-sm text-slate-600 leading-relaxed">
            <div>1. 下载并完整解压扩展压缩包到固定目录。</div>
            <div>
              2. 打开 <code className="font-mono text-slate-900">chrome://extensions</code> 并开启右上角「开发者模式」。
            </div>
            <div>
              3. 点击「加载已解压的扩展程序」选中目录，在 Chrome 保持{" "}
              <code className="font-mono text-slate-900">www.goofish.pro</code> 扫码登录即可。
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
