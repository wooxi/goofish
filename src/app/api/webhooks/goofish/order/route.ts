import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { writeSyncLog } from "@/lib/api-helper";
import { verifyGoofishWebhookSign } from "@/lib/goofish/client";

/** 推送报文体积上限：1MB（超出直接 413，避免把超大 JSON 读进内存 / 写入 rawJson） */
const MAX_WEBHOOK_BYTES = 1_048_576;

/** 安全整数转换：非法值（""、null、NaN、非数字）一律返回 undefined，绝不写入 NaN */
const toInt = (v: unknown): number | undefined =>
  v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))
    ? Math.trunc(Number(v))
    : undefined;

const toStr = (v: unknown): string => (v === undefined || v === null ? "" : String(v));

/**
 * 闲管家订单推送通知接收端点
 * 严格遵循 docs/goofish-api.md：响应报文 result === "success" 才认为推送成功
 *
 * 注意：线上实测闲管家会复用本回调地址推送「商品状态」，报文里只有
 * product_id / product_status / publish_status 而没有 order_no，必须单独分支处理，
 * 否则这类推送会被静默丢弃（历史上只记录了 target=unknown 的日志）。
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();

    if (rawBody.length > MAX_WEBHOOK_BYTES) {
      return NextResponse.json(
        { result: "fail", msg: "报文过大" },
        { status: 413 }
      );
    }

    const ts = req.nextUrl.searchParams.get("timestamp");
    const sign = req.nextUrl.searchParams.get("sign");

    const valid = await verifyGoofishWebhookSign(rawBody, ts, sign);
    if (!valid) {
      return NextResponse.json({ result: "fail", msg: "签名失败" }, { status: 400 });
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    } catch {
      return NextResponse.json({ result: "fail", msg: "报文格式错误" }, { status: 400 });
    }

    const orderNo = payload.order_no ? String(payload.order_no) : "";
    const productIdRaw = payload.product_id ?? payload.goods_id;
    const productId = productIdRaw !== undefined && productIdRaw !== null ? String(productIdRaw) : "";

    // ---------- 分支一：商品状态推送（无 order_no，但带 product_id） ----------
    if (!orderNo && productId) {
      const productStatus = toInt(payload.product_status);
      const publishStatus = toInt(payload.publish_status);

      if (productStatus !== undefined || publishStatus !== undefined) {
        await prisma.product.updateMany({
          where: { productId },
          data: {
            ...(productStatus !== undefined ? { productStatus } : {}),
            ...(publishStatus !== undefined ? { publishStatus } : {}),
            syncedAt: new Date(),
          },
        });
      }

      await writeSyncLog(
        "WEBHOOK_PRODUCT_VIA_ORDER",
        productId,
        "SUCCESS",
        `订单回调收到商品状态推送 product_id=${productId} product_status=${productStatus ?? "-"} publish_status=${publishStatus ?? "-"}`,
        payload
      );

      return NextResponse.json({ result: "success", msg: "接收成功" });
    }

    // ---------- 分支二：订单推送（UPSERT，避免推送早于手动同步时丢单） ----------
    if (orderNo) {
      const authorizeId = toStr(payload.authorize_id ?? payload.seller_id);
      const orderStatus = toInt(payload.order_status);
      const refundStatus = toInt(payload.refund_status);
      const orderType = toInt(payload.order_type);
      const updateTime = toInt(payload.update_time);
      const buyNum = toInt(payload.buy_num ?? payload.quantity);
      const payAmountFen = toInt(payload.pay_amount);
      const totalAmountFen = toInt(payload.total_amount);
      const postFeeFen = toInt(payload.express_fee);
      const createTime = toInt(payload.create_time);
      const payTime = toInt(payload.pay_time);

      const title = toStr(
        payload.product_title ??
          (payload.goods as { title?: unknown } | undefined)?.title ??
          ""
      );

      // 仅更新推送里真实携带的字段，其余保持原值
      const updateData = {
        ...(authorizeId ? { authorizeId } : {}),
        ...(orderStatus !== undefined ? { orderStatus } : {}),
        ...(refundStatus !== undefined ? { refundStatus } : {}),
        ...(orderType !== undefined ? { orderType } : {}),
        ...(productId ? { productId } : {}),
        ...(title ? { productTitle: title } : {}),
        ...(buyNum !== undefined ? { buyNum } : {}),
        ...(payAmountFen !== undefined ? { payAmountFen } : {}),
        ...(totalAmountFen !== undefined ? { totalAmountFen } : {}),
        ...(postFeeFen !== undefined ? { postFeeFen } : {}),
        ...(createTime !== undefined ? { createTime } : {}),
        ...(payTime !== undefined ? { payTime } : {}),
        ...(updateTime !== undefined ? { updateTime } : {}),
        rawJson: rawBody,
        syncedAt: new Date(),
      };

      await prisma.order.upsert({
        where: { orderNo },
        update: updateData,
        create: {
          orderNo,
          authorizeId: authorizeId || "",
          orderStatus: orderStatus ?? 0,
          refundStatus: refundStatus ?? 0,
          orderType: orderType ?? 0,
          productId: productId || "",
          productTitle: title,
          buyNum: buyNum ?? 1,
          payAmountFen: payAmountFen ?? 0,
          totalAmountFen: totalAmountFen ?? 0,
          postFeeFen: postFeeFen ?? 0,
          createTime: createTime ?? 0,
          payTime: payTime ?? 0,
          updateTime: updateTime ?? 0,
          rawJson: rawBody,
        },
      });

      await writeSyncLog(
        "WEBHOOK_ORDER",
        orderNo,
        "SUCCESS",
        `收到闲管家订单推送 ${orderNo}`,
        payload
      );

      return NextResponse.json({ result: "success", msg: "接收成功" });
    }

    // ---------- 分支三：既无订单号也无商品号，仅记录 ----------
    await writeSyncLog(
      "WEBHOOK_ORDER",
      "unknown",
      "SUCCESS",
      "收到无法识别的闲管家推送（缺少 order_no / product_id）",
      payload
    );

    return NextResponse.json({ result: "success", msg: "接收成功" });
  } catch (e) {
    return NextResponse.json(
      { result: "fail", msg: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
