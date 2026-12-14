"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  CheckCircle2,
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
  { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
> = {
  PENDING: { label: "待浏览器绑定", variant: "secondary" },
  RUNNING: { label: "浏览器绑定中", variant: "default" },
  DONE: { label: "已绑自动发货", variant: "default" },
  NEED_LOGIN: { label: "需扫码登录闲管家", variant: "destructive" },
  ERROR: { label: "绑定失败", variant: "destructive" },
};

export function getDeliveryModeLabel(mode: string): {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
} {
  if (mode === "nocard") return { label: "无卡消息", variant: "default" };
  if (mode === "group") return { label: "发卡组合", variant: "secondary" };
  if (mode === "kind") return { label: "单卡种", variant: "outline" };
  return { label: "手动", variant: "outline" };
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
      // ignore transient poll failure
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
    return { pending, running, needLogin, error, done };
  }, [tasks]);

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
      <Badge variant="destructive">扩展在线 · 闲管家未登录（请在本机 Chrome 扫码）</Badge>
    ) : (
      <Badge variant="default" className="gap-1">
        <CheckCircle2 className="h-3.5 w-3.5" />
        扩展在线{heartbeat.accountName ? ` · ${heartbeat.accountName}` : ""}
      </Badge>
    )
  ) : (
    <Badge variant="outline">Chrome 扩展未连接</Badge>
  );

  if (mode === "compact") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3.5 py-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Puzzle className="h-4 w-4 text-muted-foreground" />
          <span className="font-medium">自动发货浏览器助手</span>
          {statusBadge}
          {counts.pending + counts.running > 0 && (
            <Badge variant="secondary">
              队列进行中：{counts.pending} 待处理 / {counts.running} 执行中
            </Badge>
          )}
          {(counts.needLogin > 0 || counts.error > 0) && (
            <Badge variant="destructive">
              异常：{counts.needLogin + counts.error} 条
            </Badge>
          )}
          {counts.done > 0 && <Badge variant="outline">已完成：{counts.done}</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {counts.needLogin + counts.error > 0 && (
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
          {!heartbeat.online && (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/settings" />}>
              <Download className="mr-1 h-3.5 w-3.5" />
              下载/配置 Chrome 扩展
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Puzzle className="h-4 w-4" />
            浏览器自动绑定助手（方案一）
          </CardTitle>
          {statusBadge}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
           在本机日常 Chrome 中安装本扩展并保持 <span className="font-mono">www.goofish.pro</span>{" "}
           正常微信扫码登录。v1.1.0 支持无卡消息发货（自动粘入发货附言）与发卡组合/单卡种绑定 → 自动上架，无需 VNC。
         </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">扩展通信地址</Label>
            <Input readOnly value={origin} className="font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">配对密钥 (Token)</Label>
            <div className="flex gap-1.5">
              <Input readOnly value={fullToken || tokenMasked} className="font-mono text-xs" />
              <Button type="button" size="icon" variant="outline" title="查看明文" onClick={() => refresh(true)}>
                <Eye className="h-4 w-4" />
              </Button>
              <Button type="button" size="icon" variant="outline" title="复制密钥" onClick={handleCopyToken}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                title="重置密钥"
                disabled={rotating}
                onClick={handleRotateToken}
              >
                <RefreshCw className={`h-4 w-4 ${rotating ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button nativeButton={false} render={<a href={downloadHref} download="goofish-erp-auto-bind-ext.zip" />}>
            <Download className="mr-1.5 h-4 w-4" />
            下载预配置 Chrome 扩展 (.zip)
          </Button>
          <span className="text-xs text-muted-foreground">
            最后心跳：{heartbeat.lastSeenAt ? new Date(heartbeat.lastSeenAt).toLocaleString("zh-CN") : "尚未连接"}
          </span>
        </div>

        {tasks.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">队列任务</div>
            <div className="divide-y rounded-md border bg-muted/20">
              {tasks.map((task) => {
                const modeMeta = getDeliveryModeLabel(task.mode);
                const statusMeta = BIND_STATUS_META[task.status] ?? {
                  label: task.status,
                  variant: "outline" as const,
                };
                return (
                  <div key={task.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
                    <span className="max-w-[180px] truncate font-medium">{task.productTitle}</span>
                    <Badge variant={modeMeta.variant}>{modeMeta.label}</Badge>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      <BindTaskTarget task={task} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-md border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground space-y-1">
          <div className="font-medium text-foreground flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            安装与使用步骤（已内置当前服务端地址与密钥）
          </div>
          <div>1. 点击上方按钮下载压缩包，并完整解压到一个固定文件夹；</div>
          <div>
            2. 打开 Chrome 地址栏输入 <code className="font-mono">chrome://extensions</code>，开启右上角「开发者模式」；
          </div>
          <div>
            3. 点击「加载已解压的扩展程序」，选中解压目录；在 Chrome 里微信扫码登录{" "}
            <code className="font-mono">www.goofish.pro</code> 即可自动接管后续绑定。
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
