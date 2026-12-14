"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { RefreshCw } from "lucide-react";

interface LogRow {
  id: number;
  action: string;
  target: string;
  status: string;
  message: string;
  createdAt: string;
}

export default function LogsPage() {
  const [list, setList] = React.useState<LogRow[]>([]);
  const [loading, setLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/logs");
      const json = await res.json();
      if (json.ok) setList(json.data.list);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const columns: ColumnDef<LogRow>[] = [
    {
      accessorKey: "createdAt",
      header: "时间",
      cell: ({ row }) => (
        <span className="tabular-nums text-xs text-slate-500">
          {new Date(row.original.createdAt).toLocaleString("zh-CN", { hour12: false })}
        </span>
      ),
    },
    {
      accessorKey: "action",
      header: "动作",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-700">{row.original.action}</span>
      ),
    },
    {
      accessorKey: "target",
      header: "目标",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-500">{row.original.target}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <StatusBadge tone={row.original.status === "SUCCESS" ? "success" : "danger"} dot>
          {row.original.status === "SUCCESS" ? "成功" : "异常"}
        </StatusBadge>
      ),
    },
    { accessorKey: "message", header: "详情" },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="同步与操作日志"
        description="追踪商品、订单、AI 出稿与 Webhook 回调历史记录"
        actions={
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新日志
          </Button>
        }
      />
      <DataTable columns={columns} data={list} searchKey="message" searchPlaceholder="搜索日志内容..." />
    </div>
  );
}
