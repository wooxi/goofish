"use client";

import * as React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { fenToYuan, unixToStr } from "@/lib/format";
import {
  KeyRound,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";

interface DashboardData {
  kpi: {
    shopCount: number;
    orderCount: number;
    pendingShipCount: number;
    pendingRefundCount: number;
    totalKamiStock: number;
    totalRevenueFen: number;
    totalCostFen: number;
    totalProfitFen: number;
    totalPurchaseFen: number;
  };
  lowStockKinds: Array<{
    id: number;
    kindId: string;
    kindName: string;
    stock: number;
    stockWarning: number;
  }>;
  expiringShops: Array<{
    id: number;
    shopName: string;
    userName: string;
    authorizeExpires: number;
  }>;
  trend: Array<{
    date: string;
    revenue: number;
    cost: number;
    profit: number;
  }>;
  logs: Array<{
    id: number;
    action: string;
    target: string;
    status: string;
    message: string;
    createdAt: string;
  }>;
}

const chartConfig = {
  revenue: { label: "实付营收", color: "var(--chart-1)" },
  cost: { label: "发卡成本", color: "var(--chart-2)" },
  profit: { label: "净毛利", color: "var(--chart-3)" },
} satisfies ChartConfig;

export default function DashboardPage() {
  const [data, setData] = React.useState<DashboardData | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      const json = await res.json();
      if (json.ok) setData(json.data);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-64 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32 w-full rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <Skeleton className="h-80 rounded-xl lg:col-span-7" />
          <Skeleton className="h-80 rounded-xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  const kpi = data?.kpi;

  return (
    <div className="space-y-6">
      <PageHeader
        title="经营总览"
        description="实时追踪闲鱼店铺营收、净毛利、履约待办与同步异常预警"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              刷新数据
            </Button>
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/kami" />}>
              采购入库
            </Button>
            <Button size="sm" nativeButton={false} render={<Link href="/products?ai=1" />}>
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              AI 一键出稿上架
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">累计实付营收</CardTitle>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-primary">
              <Wallet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {fenToYuan(kpi?.totalRevenueFen)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              累计订单 {kpi?.orderCount ?? 0} 单，采购 {fenToYuan(kpi?.totalPurchaseFen)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">净毛利润</CardTitle>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-emerald-700 tabular-nums">
              {fenToYuan(kpi?.totalProfitFen)}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              对应发卡成本 {fenToYuan(kpi?.totalCostFen)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">卡密剩余库存</CardTitle>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <KeyRound className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpi?.totalKamiStock ?? 0}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              低库存预警 {data?.lowStockKinds.length ?? 0} 个卡种
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">待处理履约</CardTitle>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <ShoppingBag className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpi?.pendingShipCount ?? 0}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
              待处理售后 {kpi?.pendingRefundCount ?? 0} 单，授权店铺 {kpi?.shopCount ?? 0} 家
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-7 border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base text-slate-900">近 7 日营收趋势（元）</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">按订单实付营收、发卡成本与净毛利统计</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--chart-1)]" />
                  营收
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--chart-2)]" />
                  成本
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[var(--chart-3)]" />
                  毛利
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <ChartContainer config={chartConfig} className="h-[280px] w-full">
              <BarChart data={data?.trend ?? []} barGap={4}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
                <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#64748b" />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cost" fill="var(--color-cost)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" fill="var(--color-profit)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="border-b border-border/60 pb-4">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base text-slate-900">预警与最近动态</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">店铺到期、低库存与接口同步流水</p>
              </div>
              <Button variant="ghost" size="xs" nativeButton={false} render={<Link href="/logs" />}>
                全部日志
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500">经营预警</div>
              {(data?.expiringShops ?? []).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-rose-50/70 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-rose-900">
                    店铺授权即将到期：{s.shopName || s.userName}
                  </span>
                  <StatusBadge tone="danger">{unixToStr(s.authorizeExpires)}</StatusBadge>
                </div>
              ))}
              {(data?.lowStockKinds ?? []).length === 0 ? (
                (data?.expiringShops ?? []).length === 0 && (
                  <div className="rounded-lg border border-dashed border-border/80 bg-slate-50/60 px-3 py-3 text-xs text-muted-foreground">
                    暂无店铺到期或低库存预警
                  </div>
                )
              ) : (
                <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-slate-50/40">
                  {data?.lowStockKinds.map((k) => (
                    <div
                      key={k.kindId}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800">{k.kindName}</span>
                      <StatusBadge tone={k.stock === 0 ? "danger" : "warning"} dot>
                        余 {k.stock}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="text-xs font-medium text-slate-500">最近同步记录</div>
              {(data?.logs ?? []).length === 0 ? (
                <div className="text-xs text-muted-foreground">暂无日志记录</div>
              ) : (
                <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-white">
                  {(data?.logs ?? []).slice(0, 5).map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="min-w-0 flex-1 truncate text-slate-600">{l.message}</span>
                      <StatusBadge tone={l.status === "SUCCESS" ? "success" : "danger"} dot>
                        {l.status === "SUCCESS" ? "成功" : "失败"}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
