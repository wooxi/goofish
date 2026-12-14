"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { unixToStr } from "@/lib/format";

interface ShopRow {
  id: number;
  authorizeId: string;
  userName: string;
  userNick: string;
  shopName: string;
  isPro: boolean;
  isValid: boolean;
  isTrial: boolean;
  isDepositEnough: boolean;
  authorizeExpires: number;
  validEndTime: number;
}

export default function ShopsPage() {
  const [list, setList] = React.useState<ShopRow[]>([]);
  const [syncing, setSyncing] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/shops");
    const json = await res.json();
    if (json.ok) setList(json.data.list);
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await fetch("/api/shops", { method: "POST" });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      setList(json.data.list);
      toast.success(`已同步 ${json.data.synced} 个闲鱼店铺`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "同步失败");
    } finally {
      setSyncing(false);
    }
  }

  const columns: ColumnDef<ShopRow>[] = [
    {
      accessorKey: "authorizeId",
      header: "授权 ID",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-600">{row.original.authorizeId}</span>
      ),
    },
    {
      accessorKey: "shopName",
      header: "店铺名称",
      cell: ({ row }) => <span className="font-medium text-slate-900">{row.original.shopName}</span>,
    },
    { accessorKey: "userNick", header: "闲鱼昵称" },
    { accessorKey: "userName", header: "会员名" },
    {
      accessorKey: "isPro",
      header: "鱼小铺",
      cell: ({ row }) => (
        <StatusBadge tone={row.original.isPro ? "info" : "neutral"}>
          {row.original.isPro ? "已开通" : "未开通"}
        </StatusBadge>
      ),
    },
    {
      accessorKey: "isValid",
      header: "订购状态",
      cell: ({ row }) => (
        <StatusBadge tone={row.original.isValid ? "success" : "danger"} dot>
          {row.original.isValid ? (row.original.isTrial ? "试用中" : "有效") : "已过期"}
        </StatusBadge>
      ),
    },
    {
      accessorKey: "authorizeExpires",
      header: "授权到期",
      cell: ({ row }) => {
        const exp = row.original.authorizeExpires;
        const daysLeft = exp ? Math.ceil((exp - Date.now() / 1000) / 86400) : 0;
        return (
          <StatusBadge tone={daysLeft <= 30 ? "danger" : "neutral"} className="tabular-nums">
            {unixToStr(exp)} ({daysLeft > 0 ? `余 ${daysLeft} 天` : "已过期"})
          </StatusBadge>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="授权店铺管理"
        description="查看闲管家已授权闲鱼账号状态、鱼小铺资质与到期时间"
        actions={
          <Button size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "同步中..." : "同步闲鱼店铺"}
          </Button>
        }
      />
      <DataTable
        columns={columns}
        data={list}
        searchKey="shopName"
        searchPlaceholder="按店铺名称筛选..."
      />
    </div>
  );
}
