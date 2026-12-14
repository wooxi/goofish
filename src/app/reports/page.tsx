"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { Download } from "lucide-react";
import { fenToYuan } from "@/lib/format";

interface ProductStat {
  productId: string;
  title: string;
  orderCount: number;
  qty: number;
  revenueFen: number;
  refundFen: number;
  netProfitFen: number;
}

export default function ReportsPage() {
  const [summary, setSummary] = React.useState({
    orderCount: 0,
    totalRevenueFen: 0,
    totalRefundFen: 0,
    netProfitFen: 0,
  });
  const [byProduct, setByProduct] = React.useState<ProductStat[]>([]);

  React.useEffect(() => {
    fetch("/api/reports")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok) {
          setSummary(json.data.summary);
          setByProduct(json.data.byProduct);
        }
      });
  }, []);

  const productCols: ColumnDef<ProductStat>[] = [
    { accessorKey: "title", header: "商品" },
    {
      accessorKey: "orderCount",
      header: "订单数",
      cell: ({ row }) => <span className="tabular-nums">{row.original.orderCount}</span>,
    },
    {
      accessorKey: "qty",
      header: "销量",
      cell: ({ row }) => <span className="tabular-nums">{row.original.qty}</span>,
    },
    {
      accessorKey: "revenueFen",
      header: "实付营收",
      cell: ({ row }) => <span className="tabular-nums">{fenToYuan(row.original.revenueFen)}</span>,
    },
    {
      accessorKey: "refundFen",
      header: "已退款",
      cell: ({ row }) => <span className="tabular-nums">{fenToYuan(row.original.refundFen)}</span>,
    },
    {
      accessorKey: "netProfitFen",
      header: "净收益",
      cell: ({ row }) => (
        <span
          className={`tabular-nums font-medium ${
            row.original.netProfitFen >= 0 ? "text-emerald-700" : "text-rose-600"
          }`}
        >
          {fenToYuan(row.original.netProfitFen)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="经营报表"
        description="按商品维度统计实付营收、退款与净收益，支持导出明细 CSV 对账"
        actions={
          <Button size="sm" nativeButton={false} render={<a href="/api/reports?format=csv" download />}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            导出订单 CSV
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">累计订单</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {summary.orderCount}
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">实付总额</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {fenToYuan(summary.totalRevenueFen)}
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">已退款</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {fenToYuan(summary.totalRefundFen)}
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">净收益</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-emerald-700">
            {fenToYuan(summary.netProfitFen)}
          </CardContent>
        </Card>
      </div>

      <DataTable
        columns={productCols}
        data={byProduct}
        searchKey="title"
        searchPlaceholder="搜索商品..."
      />
    </div>
  );
}
