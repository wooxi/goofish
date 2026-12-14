"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import { toast } from "sonner";
import {
  ChevronDown,
  Copy,
  Download,
  Eye,
  KeyRound,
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
  PENDING: { label: "待浏览器绑定", tone: "warning", variant: "secondary" },
  RUNNING: { label: "浏览器绑定中", tone: "info", variant: "default" },
  DONE: { label: "已绑自动发货", tone: "success", variant: "default" },
  NEED_LOGIN: { label: "需扫码登录闲管家", tone: "danger", variant: "destructive" },
  ERROR: { label: "绑定失败", tone: "danger", variant: "destructive" },
};

export function getDeliveryModeLabel(mode: string): {
  label: string;
  tone: StatusTone;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (mode === "nocard") return { label: "无卡消息", tone: "info", variant: "default" };
  if (mode === "group") return { label: "发卡组合", tone: "neutral", variant: "secondary" };
  if (mode === "kind") return { label: "单卡种", tone: "neutral", variant: "outline" };
  return { label: "手动", tone: "neutral", variant: "outline" };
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
      // 忽略偶发轮询波动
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
    toast.success("已复制扩展配对密钥");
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
      toast.success("已重置密钥，请重新下载或更新扩展配置");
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
        扩展在线 · 闲管家未登录（请在本机 Chrome 扫码）
      </StatusBadge>
    ) : (
      <StatusBadge tone="success" dot pulse>
        扩展在线{heartbeat.accountName ? ` · ${heartbeat.accountName}` : ""}
        {heartbeat.version ? ` v${heartbeat.version}` : ""}
      </StatusBadge>
    )
  ) : (
    <StatusBadge tone="neutral" dot>
      Chrome 扩展未连接
    </StatusBadge>
  );

  if (mode === "compact") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card px-4 py-3 text-sm shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-50 text-primary">
            <Puzzle className="h-4 w-4" />
          </div>
          <span className="font-medium text-slate-900">自动发货浏览器助手</span>
          {statusBadge}
          {counts.active > 0 && (
            <StatusBadge tone="info" className="tabular-nums">
              队列进行中：{counts.pending} 待处理 / {counts.running} 执行中
            </StatusBadge>
          )}
          {counts.failed > 0 && (
            <StatusBadge tone="danger" className="tabular-nums">
              异常：{counts.failed} 条
            </StatusBadge>
          )}
          {counts.done > 0 && (
            <StatusBadge tone="success" className="tabular-nums">
              已完成：{counts.done}
            </StatusBadge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {counts.failed > 0 && (
            <Button size="sm" variant="outline" onClick={handleRetryFailed}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              重试失败项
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
            {heartbeat.online ? "扩展设置" : "下载/配置扩展"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <CardHeader className="border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-primary border border-cyan-200/70">
              <Puzzle className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base text-slate-900">浏览器自动绑定助手</CardTitle>
              <p className="text-xs text-muted-foreground">
                自动配置无卡消息、发卡组合并回执触发上架
              </p>
            </div>
          </div>
          {statusBadge}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-600">扩展通信地址</Label>
            <Input readOnly value={origin} className="h-9 bg-slate-50/70 font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-600">配对密钥 (Token)</Label>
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

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-slate-50/70 px-3 py-2.5">
          <div className="text-xs text-muted-foreground tabular-nums">
            最后心跳：
            <span className="font-medium text-slate-700">
              {heartbeat.lastSeenAt
                ? new Date(heartbeat.lastSeenAt).toLocaleString("zh-CN", { hour12: false })
                : "尚未连接"}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 bg-white"
            nativeButton={false}
            render={<a href={downloadHref} download="goofish-erp-auto-bind-ext.zip" />}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            下载预配置扩展 (.zip)
          </Button>
        </div>

        {/* 队列任务区：筛选 + 一键清理 + 限高滚动 */}
        <div className="space-y-2.5 rounded-lg border border-border/80 bg-slate-50/40 p-3">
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
                        : "text-slate-600 hover:bg-slate-200/70"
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
            <div className="flex h-24 items-center justify-center rounded-md border border-dashed border-border/80 bg-white/70 text-xs text-muted-foreground">
              {tasks.length === 0 ? "当前绑定队列为空，在商品管理发起绑定或 AI 上架后将显示于此" : "当前筛选条件下暂无任务"}
            </div>
          ) : (
            <div className="max-h-[320px] divide-y divide-border/60 overflow-y-auto rounded-md border border-border/70 bg-white">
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
                    className="flex flex-col gap-1.5 px-3 py-2.5 text-xs transition-colors hover:bg-slate-50/70"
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
                        {task.status === "ERROR" || task.status === "NEED_LOGIN"
                          ? task.message || task.targetName
                          : <BindTaskTarget task={task} />}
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

        {/* 可折叠安装指引，不占主视野 */}
        <div className="rounded-lg border border-border/70 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900"
          >
            <span className="flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-primary" />
              安装与扫码使用说明（v1.1.0）
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                guideOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {guideOpen && (
            <div className="border-t border-border/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground space-y-1">
              <div>1. 点击「下载预配置扩展 (.zip)」并完整解压到固定目录；</div>
              <div>
                2. 在 Chrome 打开 <code className="font-mono text-slate-700">chrome://extensions</code> 并开启右上角「开发者模式」；
              </div>
              <div>
                3. 点击「加载已解压的扩展程序」选中目录，保持 <code className="font-mono text-slate-700">www.goofish.pro</code> 微信扫码在线即可自动接管无卡消息与自动上架。
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
