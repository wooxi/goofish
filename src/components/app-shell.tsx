"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  RotateCcw,
  Store,
  Settings,
  BarChart3,
  ScrollText,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";

const NAV_GROUPS = [
  {
    label: "经营概览",
    items: [{ title: "仪表盘", href: "/", icon: LayoutDashboard }],
  },
  {
    label: "商品与履约",
    items: [
      { title: "商品管理", href: "/products", icon: Package },
      { title: "订单与发货", href: "/orders", icon: ShoppingBag },
      { title: "售后退款", href: "/refunds", icon: RotateCcw },
    ],
  },
  {
    label: "报表与系统",
    items: [
      { title: "经营报表", href: "/reports", icon: BarChart3 },
      { title: "授权店铺", href: "/shops", icon: Store },
      { title: "同步日志", href: "/logs", icon: ScrollText },
      { title: "系统设置", href: "/settings", icon: Settings },
    ],
  },
];

interface HeaderHeartbeat {
  online: boolean;
  loggedIn: boolean | null;
  accountName: string;
  pendingCount: number;
  errorCount: number;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [extState, setExtState] = React.useState<HeaderHeartbeat | null>(null);

  const currentLocation = React.useMemo(() => {
    for (const group of NAV_GROUPS) {
      const found = group.items.find((i) => i.href === pathname);
      if (found) return { group: group.label, title: found.title };
    }
    return { group: "中控台", title: "闲管家自动发品" };
  }, [pathname]);

  React.useEffect(() => {
    let active = true;
    const poll = () => {
      fetch("/api/bind-queue")
        .then((r) => r.json())
        .then((json) => {
          if (!active || !json.ok) return;
          const hb = json.data.heartbeat || {};
          const tasks = Array.isArray(json.data.tasks) ? json.data.tasks : [];
          let pendingCount = 0;
          let errorCount = 0;
          for (const t of tasks) {
            if (t.status === "PENDING" || t.status === "RUNNING") pendingCount++;
            else if (t.status === "ERROR" || t.status === "NEED_LOGIN") errorCount++;
          }
          setExtState({
            online: Boolean(hb.online),
            loggedIn: hb.loggedIn ?? null,
            accountName: hb.accountName || "",
            pendingCount,
            errorCount,
          });
        })
        .catch(() => {});
    };
    poll();
    const timer = setInterval(poll, 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <SidebarProvider>
      <Sidebar variant="floating" collapsible="icon">
        <SidebarHeader className="border-b border-border/60 px-3.5 py-3.5">
          <Link href="/" className="flex items-center gap-2.5 outline-none">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground text-xs font-semibold shadow-xs">
              GF
            </div>
            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
                  闲管家 ERP
                </span>
                <span className="rounded bg-cyan-50 px-1.5 py-0.5 text-[10px] font-medium text-cyan-800 border border-cyan-200/70">
                  v1.1
                </span>
              </div>
              <p className="truncate text-[11px] text-muted-foreground">
                自动发品与履约中控
              </p>
            </div>
          </Link>
        </SidebarHeader>

        <SidebarContent className="px-2 py-2">
          {NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.label} className="py-1.5">
              <SidebarGroupLabel className="px-2.5 text-[11px] font-medium text-slate-400">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          render={<Link href={item.href} />}
                          isActive={active}
                          tooltip={item.title}
                          className={
                            active
                              ? "relative bg-cyan-50/95 text-cyan-900 font-medium hover:bg-cyan-50 hover:text-cyan-900 before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-primary"
                              : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                          }
                        >
                          <item.icon className={`h-4 w-4 ${active ? "text-primary" : "text-slate-500"}`} />
                          <span>{item.title}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter className="border-t border-border/60 p-3 group-data-[collapsible=icon]:hidden">
          <Link
            href="/settings?tab=extension"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("erp:settings-tab", { detail: "extension" }))
            }
            className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs transition-colors hover:bg-slate-100 border border-border/60"
          >
            <span className="text-slate-600 font-medium">发品助手</span>
            {extState ? (
              extState.online ? (
                extState.loggedIn === false ? (
                  <StatusBadge tone="danger" dot>需扫码</StatusBadge>
                ) : (
                  <StatusBadge tone="success" dot pulse>
                    {extState.accountName || "在线"}
                  </StatusBadge>
                )
              ) : (
                <StatusBadge tone="neutral" dot>未连接</StatusBadge>
              )
            ) : (
              <StatusBadge tone="neutral">检测中</StatusBadge>
            )}
          </Link>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="min-h-[100dvh] min-w-0">
        <header className="sticky top-0 z-20 px-4 pt-2 md:px-7">
          <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-3 rounded-xl border border-border/80 bg-card/90 px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger className="-ml-0.5 text-slate-600 hover:text-slate-900" />
              <Separator orientation="vertical" className="h-4" />
              <nav aria-label="面包屑" className="flex min-w-0 items-center gap-1.5 text-xs">
                <span className="hidden text-muted-foreground sm:inline">{currentLocation.group}</span>
                <ChevronRight className="hidden h-3.5 w-3.5 text-slate-300 sm:inline" />
                <span className="truncate font-medium text-slate-800">{currentLocation.title}</span>
              </nav>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {extState && (
                <Link
                  href="/settings?tab=extension"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("erp:settings-tab", { detail: "extension" })
                    )
                  }
                  className="hidden sm:inline-flex items-center gap-1.5"
                >
                  {extState.online ? (
                    extState.loggedIn === false ? (
                      <StatusBadge tone="danger" dot>扩展在线 · 闲管家未登录</StatusBadge>
                    ) : (
                      <StatusBadge tone="success" dot pulse>
                        扩展在线{extState.accountName ? ` · ${extState.accountName}` : ""}
                      </StatusBadge>
                    )
                  ) : (
                    <StatusBadge tone="warning" dot>扩展未连接</StatusBadge>
                  )}
                  {extState.pendingCount > 0 && (
                    <StatusBadge tone="info">队列 {extState.pendingCount}</StatusBadge>
                  )}
                  {extState.errorCount > 0 && (
                    <StatusBadge tone="danger">异常 {extState.errorCount}</StatusBadge>
                  )}
                </Link>
              )}

              <Button
                size="sm"
                className="h-8 text-xs shadow-xs"
                nativeButton={false}
                render={<Link href="/products?ai=1" />}
              >
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                AI 一键出稿
              </Button>
            </div>
          </div>
        </header>

        <div className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-4 py-5 md:px-7 md:py-6">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
