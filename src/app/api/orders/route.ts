import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import { goofishApi } from "@/lib/goofish/client";

/** 官方状态 21=已发货 22=已完成：已处于这两个状态的订单不允许再次发货 */
const FINAL_SHIPPED_STATUSES = [21, 22];

async function applyOrderDetail(orderNo: string, authorizeId?: string) {
  const [detail, kamsResp] = await Promise.all([
    goofishApi.getOrderDetail(orderNo),
    goofishApi.listOrderKams(orderNo).catch(() => ({ list: [] })),
  ]);
  const kamList = kamsResp.list ?? [];

  if (kamList.length > 0) {
    const realCostFen = kamList.reduce((acc, k) => acc + (Number(k.cost) || 0), 0);
    const existing = await prisma.order.findUnique({ where: { orderNo } });
    if (existing) {
      await prisma.order.update({
        where: { orderNo },
        data: { costFen: realCostFen, profitFen: existing.payAmountFen - realCostFen },
      });
    }
  }

  return { detail, kams: kamList, authorizeId };
}

export async function GET(req: NextRequest) {
  try {
    const orderNo = req.nextUrl.searchParams.get("orderNo")?.trim();

    // 详情模式：?orderNo=xxx（保留原有 { list } 结构，额外附带 deliveryRecords / order）
    if (orderNo) {
      const order = await prisma.order.findUnique({ where: { orderNo } });
      // DeliveryRecord 以 orderNo 字符串关联（无外键），单独查询后附加
      const deliveryRecords = await prisma.deliveryRecord.findMany({
        where: { orderNo },
        orderBy: { createdAt: "desc" },
        take: 20,
      });
      const enriched = order ? { ...order, deliveryRecords } : null;
      // 兼容旧调用方：仍返回 list 结构
      return ok({ list: enriched ? [enriched] : [], order: enriched });
    }

    const statusParam = req.nextUrl.searchParams.get("status");
    const where =
      statusParam && statusParam !== "ALL"
        ? { orderStatus: Number(statusParam) }
        : {};
    const orders = await prisma.order.findMany({
      where,
      orderBy: [{ createTime: "desc" }, { id: "desc" }],
      take: 200,
    });

    // 附加最近一条发货记录（DeliveryRecord 无外键，需单独查询并手动归并）
    const orderNos = orders.map((o) => o.orderNo);
    const records = orderNos.length
      ? await prisma.deliveryRecord.findMany({
          where: { orderNo: { in: orderNos } },
          orderBy: { createdAt: "desc" },
        })
      : [];
    const latestRecord = new Map<string, (typeof records)[number]>();
    for (const r of records) {
      if (!latestRecord.has(r.orderNo)) latestRecord.set(r.orderNo, r);
    }

    // 保持既有 { list: orders } 结构 100% 向后兼容（deliveryRecords 为附加字段）
    return ok({
      list: orders.map((o) => ({
        ...o,
        deliveryRecords: latestRecord.has(o.orderNo) ? [latestRecord.get(o.orderNo)] : [],
      })),
    });
  } catch (e) {
    return fail(e, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "sync") {
      // 官方 /api/open/order/list 必须带 authorize_id：未指定时按店铺逐个同步
      let authorizeIds: string[] = [];
      if (body.authorize_id !== undefined && body.authorize_id !== null && body.authorize_id !== "") {
        authorizeIds = [String(body.authorize_id)];
      } else {
        const shops = await prisma.shop.findMany({ orderBy: { id: "asc" } });
        authorizeIds = shops.map((s) => String(s.authorizeId || "").trim()).filter(Boolean);
        if (authorizeIds.length === 0) {
          return fail("请先在「授权店铺」同步店铺后再同步订单", 400);
        }
      }

      const pageSize = 50;
      const maxPages = 20;
      let synced = 0;
      let totalCount = 0;
      const errors: Array<{ authorizeId: string; error: string }> = [];

      // Preload product cost bindings for profit calculation
      const products = await prisma.product.findMany({
        select: { productId: true, localCostFen: true, linkedKindId: true },
      });
      const productMap = new Map(products.map((p) => [p.productId, p]));

      const kinds = await prisma.kamiKind.findMany({
        select: { kindId: true, avgCost: true, cost: true },
      });
      const kindMap = new Map(kinds.map((k) => [k.kindId, k]));

      for (const authorizeId of authorizeIds) {
        // 单个店铺失败不中断其它店铺
        try {
          for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
            const resp = await goofishApi.listOrders({
              page_no: pageNo,
              page_size: pageSize,
              authorize_id: Number(authorizeId),
              ...(body.order_status ? { order_status: Number(body.order_status) } : {}),
            });
            const list = resp.list ?? [];
            totalCount = Math.max(totalCount, resp.count ?? 0);

            for (const o of list) {
              const productId = String(o.goods?.product_id ?? "");
              const buyNum = o.goods?.quantity ?? 1;
              const prod = productMap.get(productId);
              let unitCostFen = prod?.localCostFen ?? 0;

              if (!unitCostFen && prod?.linkedKindId) {
                const kind = kindMap.get(prod.linkedKindId);
                if (kind) {
                  const yuan = Number(kind.avgCost) > 0 ? Number(kind.avgCost) : Number(kind.cost);
                  unitCostFen = Math.round((yuan || 0) * 100);
                }
              }

              const costFen = unitCostFen * buyNum;
              const payAmountFen = o.pay_amount ?? 0;
              const profitFen = payAmountFen - costFen;

              await prisma.order.upsert({
                where: { orderNo: String(o.order_no) },
                update: {
                  authorizeId,
                  sellerEid: o.seller_eid ?? "",
                  sellerName: o.seller_name ?? "",
                  buyerEid: o.buyer_eid ?? "",
                  buyerNick: o.buyer_nick ?? "",
                  orderStatus: o.order_status ?? 0,
                  refundStatus: o.refund_status ?? 0,
                  totalAmountFen: o.total_amount ?? 0,
                  payAmountFen,
                  postFeeFen: o.express_fee ?? 0,
                  productId,
                  productTitle: o.goods?.title ?? "",
                  skuId: String(o.goods?.sku_id ?? ""),
                  skuText: o.goods?.sku_text ?? "",
                  buyNum,
                  costFen,
                  profitFen,
                  payTime: o.pay_time ?? 0,
                  consignTime: o.consign_time ?? 0,
                  confirmTime: o.confirm_time ?? 0,
                  createTime: o.create_time ?? 0,
                  updateTime: o.update_time ?? 0,
                  rawJson: JSON.stringify(o),
                  syncedAt: new Date(),
                },
                create: {
                  orderNo: String(o.order_no),
                  authorizeId,
                  sellerEid: o.seller_eid ?? "",
                  sellerName: o.seller_name ?? "",
                  buyerEid: o.buyer_eid ?? "",
                  buyerNick: o.buyer_nick ?? "",
                  orderStatus: o.order_status ?? 0,
                  refundStatus: o.refund_status ?? 0,
                  totalAmountFen: o.total_amount ?? 0,
                  payAmountFen,
                  postFeeFen: o.express_fee ?? 0,
                  productId,
                  productTitle: o.goods?.title ?? "",
                  skuId: String(o.goods?.sku_id ?? ""),
                  skuText: o.goods?.sku_text ?? "",
                  buyNum,
                  costFen,
                  profitFen,
                  payTime: o.pay_time ?? 0,
                  consignTime: o.consign_time ?? 0,
                  confirmTime: o.confirm_time ?? 0,
                  createTime: o.create_time ?? 0,
                  updateTime: o.update_time ?? 0,
                  rawJson: JSON.stringify(o),
                },
              });
              synced += 1;
            }

            if (list.length < pageSize || pageNo * pageSize >= (resp.count ?? 0)) {
              break;
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push({ authorizeId, error: msg });
          await writeSyncLog("SYNC_ORDERS", `authorize_id=${authorizeId}`, "ERROR", msg);
        }
      }

      if (synced === 0 && errors.length > 0) {
        return fail(`所有店铺同步失败：${errors.map((e) => e.error).join("；")}`, 400);
      }

      await writeSyncLog(
        "SYNC_ORDERS",
        "Order",
        errors.length > 0 ? "ERROR" : "SUCCESS",
        `同步订单 ${synced} 条（店铺 ${authorizeIds.length} 个，失败 ${errors.length} 个）`
      );
      return ok({ synced, count: totalCount, shops: authorizeIds.length, errors });
    }

    if (action === "dummySend") {
      const orderNo = String(body.order_no || "").trim();
      if (!orderNo) {
        return fail("缺少订单号", 400);
      }
      const sendWay = Number(body.send_way) === 1 ? 1 : 2;
      const force = body.force === true || body.force === "true" || body.force === 1;

      const order = await prisma.order.findUnique({ where: { orderNo } });
      const alreadySent =
        order !== null &&
        (FINAL_SHIPPED_STATUSES.includes(order.orderStatus) || order.consignTime > 0);

      if (alreadySent && !force) {
        return fail("该订单已发货或已完成，请勿重复发货", 400);
      }

      // 幂等键：同一订单 + 同一发货方式只允许成功一次；force 时复用同一记录
      const idempotencyKey = `${orderNo}:dummy:${sendWay}`;
      const existingRecord = await prisma.deliveryRecord.findUnique({
        where: { idempotencyKey },
      });

      if (existingRecord?.status === "SUCCESS" && !force) {
        return fail("该订单已发货或已完成，请勿重复发货", 400);
      }

      const record = await prisma.deliveryRecord.upsert({
        where: { idempotencyKey },
        update: { status: "PENDING", error: "" },
        create: {
          orderNo,
          productId: order?.productId ?? "",
          mode: "nocard",
          status: "PENDING",
          sendWay,
          contentSnap: "",
          idempotencyKey,
        },
      });

      try {
        await goofishApi.dummySendOrder({ order_no: orderNo, send_way: sendWay });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await prisma.deliveryRecord
          .update({ where: { id: record.id }, data: { status: "FAILED", error: msg } })
          .catch(() => undefined);
        await writeSyncLog("DUMMY_SEND", orderNo, "ERROR", `无需物流发货失败：${msg}`);
        return fail(msg, 400);
      }

      const nowSec = Math.floor(Date.now() / 1000);
      // 21 = 已发货（官方枚举）；旧实现写 23 是「已退款」，属严重错误
      await prisma.order.updateMany({
        where: { orderNo },
        data: { orderStatus: 21, consignTime: nowSec, syncedAt: new Date() },
      });

      await prisma.deliveryRecord.update({
        where: { id: record.id },
        data: { status: "SUCCESS", deliveredAt: new Date() },
      });

      await writeSyncLog(
        "DUMMY_SEND",
        orderNo,
        "SUCCESS",
        `订单 ${orderNo} 无需物流发货成功（send_way=${sendWay}${force ? "，强制重发" : ""}）`
      );
      return ok({ sent: true });
    }

    if (action === "modifyPrice") {
      const orderNo = String(body.order_no);
      const orderPriceFen = Number(body.order_price);
      const expressFeeFen = Number(body.express_fee ?? 0);
      await goofishApi.modifyOrderPrice(orderNo, orderPriceFen, expressFeeFen);
      await prisma.order.updateMany({
        where: { orderNo },
        data: { totalAmountFen: orderPriceFen, postFeeFen: expressFeeFen },
      });
      return ok({ modified: true });
    }

    if (action === "detail") {
      const orderNo = String(body.order_no);
      const { detail, kams } = await applyOrderDetail(orderNo);
      return ok({ detail, kams });
    }

    return fail("不支持的操作类型", 400);
  } catch (e) {
    return fail(e, 400);
  }
}
