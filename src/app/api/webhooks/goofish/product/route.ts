import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { writeSyncLog } from "@/lib/api-helper";
import { verifyGoofishWebhookSign } from "@/lib/goofish/client";
import { matchGoofishErrorTip } from "@/lib/goofish/dictionaries";

/** 推送报文体积上限：1MB */
const MAX_WEBHOOK_BYTES = 1_048_576;

/** 安全整数转换：非法值（""、null、NaN、非数字）一律返回 undefined，绝不写入 NaN */
const toInt = (v: unknown): number | undefined =>
  v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))
    ? Math.trunc(Number(v))
    : undefined;

/**
 * 闲管家 商品回调通知 & 商品推送通知 接收端点
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();

    if (rawBody.length > MAX_WEBHOOK_BYTES) {
      return NextResponse.json({ result: "fail", msg: "报文过大" }, { status: 413 });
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

    const productId = payload.product_id ? String(payload.product_id) : "";
    const publishStatus = toInt(payload.publish_status);
    const productStatus = toInt(payload.product_status);

    // task_result 线上既可能是数字 2 也可能是字符串 "2"
    const taskResult = payload.task_result;
    const isTaskFailed = taskResult === 2 || String(taskResult) === "2";

    // 仅在上架失败、或明确变成「已下架 / 商品异常」时覆盖错误信息，
    // 避免普通的库存/标题更新把历史失败原因清掉。
    const shouldWriteError =
      isTaskFailed || publishStatus === 3 || productStatus === 22;

    if (productId) {
      const data: {
        publishStatus?: number;
        productStatus?: number;
        errorMsg?: string;
        syncedAt: Date;
      } = { syncedAt: new Date() };
      if (publishStatus !== undefined) data.publishStatus = publishStatus;
      if (productStatus !== undefined) data.productStatus = productStatus;

      if (shouldWriteError) {
        const tip = matchGoofishErrorTip(
          String(payload.err_code || ""),
          String(payload.err_msg || "")
        );
        const rawErrMsg = String(payload.err_msg || "").trim();
        data.errorMsg = tip
          ? `${tip.errMsg}（${tip.content}）`
          : rawErrMsg || (isTaskFailed ? String(payload.err_code || "发布失败") : "");
      }

      await prisma.product.updateMany({ where: { productId }, data });
    }

    await writeSyncLog(
      "WEBHOOK_PRODUCT",
      productId || "unknown",
      isTaskFailed ? "ERROR" : "SUCCESS",
      String(payload.err_msg || `商品状态推送 product_id=${productId}`),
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
