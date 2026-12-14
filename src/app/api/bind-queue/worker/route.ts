import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { writeSyncLog } from "@/lib/api-helper";
import { releaseStaleLocks, saveExtHeartbeat, verifyExtToken } from "@/lib/bind-queue";
import { goofishApi } from "@/lib/goofish/client";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-rpa-token",
};

function workerJson(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: CORS_HEADERS });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function resolvePublishUserNames(productId: string): Promise<string[]> {
  const prod = await prisma.product.findUnique({ where: { productId } });
  if (prod?.publishShopJson) {
    try {
      const parsed = JSON.parse(prod.publishShopJson) as Array<{ user_name?: string }>;
      const names = parsed.map((p) => (p.user_name || "").trim()).filter(Boolean);
      if (names.length > 0) return names;
    } catch {
      // ignore invalid json
    }
  }
  const shop = await prisma.shop.findFirst({ orderBy: { id: "asc" } });
  return shop?.userName ? [shop.userName] : [];
}

export async function POST(req: NextRequest) {
  try {
    const authed = await verifyExtToken(req);
    if (!authed) {
      return workerJson({ ok: false, error: "扩展配对密钥无效或缺失" }, 401);
    }

    const body = await req.json();
    const action = String(body.action || "");

    await saveExtHeartbeat({
      ...(typeof body.loggedIn === "boolean" ? { loggedIn: body.loggedIn } : {}),
      ...(body.accountName !== undefined ? { accountName: String(body.accountName || "") } : {}),
      ...(body.version !== undefined ? { version: String(body.version || "") } : {}),
    });

    if (action === "heartbeat") {
      const pendingCount = await prisma.autoBindTask.count({ where: { status: "PENDING" } });
      return workerJson({ ok: true, data: { pendingCount } });
    }

    if (action === "claim") {
      await releaseStaleLocks();
      const nextTask = await prisma.autoBindTask.findFirst({
        where: { status: "PENDING" },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      });
      if (!nextTask) {
        return workerJson({ ok: true, data: { task: null } });
      }

      const claimed = await prisma.autoBindTask.updateMany({
        where: { id: nextTask.id, status: "PENDING" },
        data: {
          status: "RUNNING",
          attempts: { increment: 1 },
          lockedAt: new Date(),
          message: "扩展已领取，正在网页后台执行绑定...",
        },
      });
      if (claimed.count === 0) {
        return workerJson({ ok: true, data: { task: null } });
      }

      const task = await prisma.autoBindTask.findUnique({ where: { id: nextTask.id } });
      return workerJson({ ok: true, data: { task } });
    }

    if (action === "report") {
      const productId = String(body.productId || "");
      const taskId = body.taskId ? Number(body.taskId) : undefined;
      const reportedStatus = String(body.status || "ERROR");
      const rawMessage = String(body.message || "");

      const existing = taskId
        ? await prisma.autoBindTask.findUnique({ where: { id: taskId } })
        : await prisma.autoBindTask.findUnique({ where: { productId } });

      if (!existing) {
        return workerJson({ ok: false, error: "未找到对应绑定任务" }, 404);
      }

      if (reportedStatus === "DONE") {
        let finalStatus = "DONE";
        let finalMessage = rawMessage || "网页后台绑定成功";

        if (existing.mode === "nocard") {
          // 无卡发货：先把商品的发货模式与发货附言落库，再走自动上架流程
          await prisma.product.updateMany({
            where: { productId: existing.productId },
            data: { deliveryMode: "nocard", deliveryMessage: existing.deliveryMessage },
          });
        }

        if (existing.autoPublish) {
          const prod = await prisma.product.findUnique({ where: { productId: existing.productId } });
          const alreadyOnSale = prod && (prod.productStatus === 22 || prod.publishStatus === 3);

          if (alreadyOnSale) {
            finalMessage = `${finalMessage}（商品已在售，跳过重复上架）`;
          } else {
            try {
              const userNames = await resolvePublishUserNames(existing.productId);
              if (userNames.length === 0) {
                throw new Error("未找到店铺 user_name，请先同步店铺与商品");
              }
              await goofishApi.publishProduct(Number(existing.productId), userNames);
              await prisma.product.updateMany({
                where: { productId: existing.productId },
                data: { publishStatus: 3 },
              });
              finalMessage = `${finalMessage}，并已自动调 OpenAPI 发起上架`;
            } catch (pubErr) {
              finalStatus = "ERROR";
              finalMessage = `网页绑定成功，但自动上架失败：${
                pubErr instanceof Error ? pubErr.message : String(pubErr)
              }`;
            }
          }
        }

        await prisma.autoBindTask.update({
          where: { id: existing.id },
          data: {
            status: finalStatus,
            message: finalMessage,
            lockedAt: null,
            completedAt: new Date(),
          },
        });
        await writeSyncLog(
          "AUTO_BIND_QUEUE",
          existing.productId,
          finalStatus === "DONE" ? "SUCCESS" : "ERROR",
          finalMessage
        );
        return workerJson({ ok: true, data: { status: finalStatus, finalMessage } });
      }

      const nextStatus = reportedStatus === "NEED_LOGIN" ? "NEED_LOGIN" : "ERROR";
      await prisma.autoBindTask.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          message: rawMessage || "绑定执行失败",
          lockedAt: null,
        },
      });
      await writeSyncLog("AUTO_BIND_QUEUE", existing.productId, "ERROR", rawMessage);
      return workerJson({ ok: true, data: { status: nextStatus, finalMessage: rawMessage } });
    }

    return workerJson({ ok: false, error: "不支持的扩展动作" }, 400);
  } catch (e) {
    return workerJson(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      500
    );
  }
}
