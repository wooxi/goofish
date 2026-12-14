import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api-helper";

/**
 * 卡密脱敏：默认只暴露首尾各 2 位（如 `ab****xy`），
 * 仅当显式传 `?reveal=1` 时才返回明文，避免页面/接口被随意批量抓取完整卡密。
 */
function maskSecret(raw: string): string {
  const value = raw ?? "";
  if (!value) return "";
  if (value.length <= 4) return "*".repeat(value.length);
  return `${value.slice(0, 2)}${"*".repeat(Math.max(4, value.length - 4))}${value.slice(-2)}`;
}

export async function GET(req: NextRequest) {
  try {
    const kindId = req.nextUrl.searchParams.get("kindId");
    const status = req.nextUrl.searchParams.get("status");
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const reveal = req.nextUrl.searchParams.get("reveal");

    const where: Record<string, unknown> = {};
    if (kindId && kindId !== "ALL") where.kindId = kindId;
    if (status && status !== "ALL") where.status = status;
    if (q) {
      where.OR = [
        { cardNo: { contains: q } },
        { orderNo: { contains: q } },
      ];
    }

    const list = await prisma.localCardItem.findMany({
      where,
      include: { batch: { select: { batchNo: true, kindName: true } } },
      orderBy: { id: "desc" },
      take: 300,
    });

    if (reveal === "1") {
      return ok({ list });
    }

    // 默认脱敏：保留 cardPwd 字段名以兼容前端，但内容为掩码
    const masked = list.map((item) => ({
      ...item,
      cardPwd: maskSecret(item.cardPwd),
      cardPwdMasked: maskSecret(item.cardPwd),
    }));
    return ok({ list: masked });
  } catch (e) {
    return fail(e, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "updateStatus") {
      const ids = (body.ids as number[]).map(Number);
      const status = String(body.status || "VOID");
      if (!["IN_STOCK", "PUSHED", "SOLD", "VOID"].includes(status)) {
        return fail("无效状态", 400);
      }
      await prisma.localCardItem.updateMany({
        where: { id: { in: ids } },
        data: { status },
      });
      return ok({ updated: ids.length });
    }

    return fail("不支持的操作类型", 400);
  } catch (e) {
    return fail(e, 400);
  }
}
