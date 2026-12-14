import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import {
  enqueueBindTask,
  getExtHeartbeat,
  getOrCreateExtToken,
  maskToken,
  releaseStaleLocks,
  rotateExtToken,
  type BindTaskMode,
} from "@/lib/bind-queue";

export async function GET(req: NextRequest) {
  try {
    await releaseStaleLocks();
    const [tasks, heartbeat, token] = await Promise.all([
      prisma.autoBindTask.findMany({ orderBy: { updatedAt: "desc" }, take: 200 }),
      getExtHeartbeat(),
      getOrCreateExtToken(),
    ]);

    const revealToken = req.nextUrl.searchParams.get("reveal") === "1";

    return ok({
      tasks,
      heartbeat,
      tokenMasked: maskToken(token),
      ...(revealToken ? { token } : {}),
    });
  } catch (e) {
    return fail(e, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "enqueue") {
      const items = Array.isArray(body.items) ? body.items : [body];
      const created = [];
      for (const item of items) {
        const rawMode = String(item.mode || "group");
        const mode: BindTaskMode = rawMode === "nocard" || rawMode === "kind" ? rawMode : "group";
        const task = await enqueueBindTask({
          productId: String(item.productId || item.product_id || ""),
          productTitle: item.productTitle ? String(item.productTitle) : undefined,
          mode,
          targetId: item.targetId ? String(item.targetId) : undefined,
          targetName: String(item.targetName || ""),
          deliveryMessage: item.deliveryMessage ? String(item.deliveryMessage) : "",
          templateName: item.templateName ? String(item.templateName) : "卡密单发",
          singleSend: Boolean(item.singleSend),
          autoPublish: item.autoPublish !== false,
        });
        created.push(task);
      }
      await writeSyncLog(
        "ENQUEUE_BIND_TASK",
        created.map((t) => t.productId).join(","),
        "SUCCESS",
        `加入自动绑定队列 ${created.length} 个商品`
      );
      return ok({ queued: created.length, tasks: created });
    }

    if (action === "retry") {
      const productId = body.productId ? String(body.productId) : "";
      if (productId) {
        const updated = await prisma.autoBindTask.update({
          where: { productId },
          data: {
            status: "PENDING",
            lockedAt: null,
            completedAt: null,
            message: "用户手动重试，等待扩展领取",
          },
        });
        return ok({ task: updated });
      }
      const res = await prisma.autoBindTask.updateMany({
        where: { status: { in: ["ERROR", "NEED_LOGIN"] } },
        data: {
          status: "PENDING",
          lockedAt: null,
          completedAt: null,
          message: "批量重试，等待扩展领取",
        },
      });
      return ok({ retried: res.count });
    }

    if (action === "remove") {
      const productId = String(body.productId || "");
      if (!productId) return fail("缺少 productId", 400);
      await prisma.autoBindTask.deleteMany({ where: { productId } });
      return ok({ removed: true });
    }

    if (action === "clearDone") {
      const res = await prisma.autoBindTask.deleteMany({ where: { status: "DONE" } });
      return ok({ cleared: res.count });
    }

    if (action === "rotateToken") {
      const token = await rotateExtToken();
      await writeSyncLog("ROTATE_EXT_TOKEN", "AppSetting", "SUCCESS", "已重新生成浏览器扩展配对密钥");
      return ok({ token, tokenMasked: maskToken(token) });
    }

    return fail("不支持的队列操作", 400);
  } catch (e) {
    return fail(e, 400);
  }
}
