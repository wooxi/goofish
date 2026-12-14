import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api-helper";

export async function GET() {
  try {
    const [orders, products, refunds, succeededRefunds, shops, failedBindTasks, logs] =
      await Promise.all([
        prisma.order.findMany({ orderBy: { createTime: "desc" } }),
        prisma.product.findMany(),
        prisma.refundOrder.findMany({ where: { refundStatus: { in: [1, 3, 8] } } }),
        prisma.refundOrder.findMany({ where: { refundStatus: 5 } }),
        prisma.shop.findMany(),
        prisma.autoBindTask.findMany({
          where: { status: { in: ["ERROR", "NEED_LOGIN"] } },
          orderBy: { updatedAt: "desc" },
          take: 6,
        }),
        prisma.syncLog.findMany({ orderBy: { id: "desc" }, take: 8 }),
      ]);

    const totalRevenueFen = orders.reduce((acc, o) => acc + o.payAmountFen, 0);
    const totalRefundFen = succeededRefunds.reduce((acc, r) => acc + r.refundAmountFen, 0);
    const totalProfitFen = totalRevenueFen - totalRefundFen;

    const totalProductCount = products.length;
    const onSaleProductCount = products.filter(
      (p) => p.productStatus === 22 || p.publishStatus === 3
    ).length;
    const nocardReadyCount = products.filter(
      (p) => p.deliveryMode === "nocard" && Boolean(p.deliveryMessage?.trim())
    ).length;

    // 12 = 待发货（官方枚举）
    const pendingShipCount = orders.filter((o) => o.orderStatus === 12).length;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiringShops = shops.filter(
      (s) => s.authorizeExpires > 0 && s.authorizeExpires - nowSec < 30 * 86400
    );

    // 近 7 日趋势（按订单实付营收与扣除已退款后的净收益统计）
    const refundByOrder = new Map<string, number>();
    for (const r of succeededRefunds) {
      refundByOrder.set(r.orderNo, (refundByOrder.get(r.orderNo) ?? 0) + r.refundAmountFen);
    }

    const now = new Date();
    const trend: Array<{ date: string; revenue: number; profit: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayStr = d.toISOString().slice(5, 10);
      const dayStart = Math.floor(
        new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 1000
      );
      const dayEnd = dayStart + 86400;
      const dayOrders = orders.filter((o) => o.createTime >= dayStart && o.createTime < dayEnd);
      const revFen = dayOrders.reduce((s, o) => s + o.payAmountFen, 0);
      const refFen = dayOrders.reduce((s, o) => s + (refundByOrder.get(o.orderNo) ?? 0), 0);
      trend.push({
        date: dayStr,
        revenue: Number((revFen / 100).toFixed(2)),
        profit: Number(((revFen - refFen) / 100).toFixed(2)),
      });
    }

    return ok({
      kpi: {
        shopCount: shops.length,
        orderCount: orders.length,
        pendingShipCount,
        pendingRefundCount: refunds.length,
        totalProductCount,
        onSaleProductCount,
        nocardReadyCount,
        totalRevenueFen,
        totalRefundFen,
        totalProfitFen,
      },
      expiringShops,
      failedBindTasks,
      trend,
      logs,
    });
  } catch (e) {
    return fail(e, 500);
  }
}
