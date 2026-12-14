"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  costFen: number;
  refundFen: number;
  netProfitFen: number;
}

interface SupplierStat {
  supplierName: string;
  batchCount: number;
  quantity: number;
  totalCostFen: number;
}

export default function ReportsPage() {
  const [summary, setSummary] = React.useState({
    orderCount: 0,
    totalRevenueFen: 0,
    totalCostFen: 0,
    totalRefundFen: 0,
    netProfitFen: 0,
  });
  const [byProduct, setByProduct] = React.useState<ProductStat[]>([]);
  const [bySupplier, setBySupplier] = React.useState<SupplierStat[]>([]);

  React.useEffect(() => {
    fetch("/api/reports")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok) {
          setSummary(json.data.summary);
          setByProduct(json.data.byProduct);
          setBySupplier(json.data.bySupplier);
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
      accessorKey: "costFen",
      header: "发卡成本",
      cell: ({ row }) => <span className="tabular-nums">{fenToYuan(row.original.costFen)}</span>,
    },
    {
      accessorKey: "refundFen",
      header: "已退款",
      cell: ({ row }) => <span className="tabular-nums">{fenToYuan(row.original.refundFen)}</span>,
    },
    {
      accessorKey: "netProfitFen",
      header: "净利润",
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

  const supplierCols: ColumnDef<SupplierStat>[] = [
    { accessorKey: "supplierName", header: "供应商" },
    {
      accessorKey: "batchCount",
      header: "采购批次数",
      cell: ({ row }) => <span className="tabular-nums">{row.original.batchCount}</span>,
    },
    {
      accessorKey: "quantity",
      header: "采购卡密数",
      cell: ({ row }) => <span className="tabular-nums">{row.original.quantity}</span>,
    },
    {
      accessorKey: "totalCostFen",
      header: "采购总额",
      cell: ({ row }) => <span className="tabular-nums">{fenToYuan(row.original.totalCostFen)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="经营报表"
        description="按商品与供应商维度统计利润结构，支持导出明细 CSV 对账"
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
            <CardTitle className="text-xs font-medium text-muted-foreground">实付总额</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {fenToYuan(summary.totalRevenueFen)}
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">总成本</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
            {fenToYuan(summary.totalCostFen)}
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
            <CardTitle className="text-xs font-medium text-muted-foreground">净利润</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-emerald-700">
            {fenToYuan(summary.netProfitFen)}
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="product">
        <TabsList>
          <TabsTrigger value="product">按商品利润 ({byProduct.length})</TabsTrigger>
          <TabsTrigger value="supplier">按供应商采购 ({bySupplier.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="product" className="pt-3">
          <DataTable columns={productCols} data={byProduct} searchKey="title" searchPlaceholder="搜索商品..." />
        </TabsContent>
        <TabsContent value="supplier" className="pt-3">
          <DataTable columns={supplierCols} data={bySupplier} searchKey="supplierName" searchPlaceholder="搜索供应商..." />
        </TabsContent>
      </Tabs>
    </div>
  );
}
