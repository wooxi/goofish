import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import { goofishApi } from "@/lib/goofish/client";

const supplierSchema = z.object({
  name: z.string().trim().min(1, "供应商名称不能为空"),
  contact: z.string().trim().optional().default(""),
  channel: z.string().trim().optional().default(""),
  remark: z.string().trim().optional().default(""),
});

/** SQLite/Prisma Int 字段上限（有符号 32 位），防止溢出写入失败或变成负数 */
const INT32_MAX = 2_000_000_000;
/** 单批次导入条数上限 */
const MAX_CARDS_PER_BATCH = 10_000;

const batchSchema = z.object({
  supplierId: z.number().int().positive().nullable().optional(),
  kindId: z.string().trim().min(1, "请选择卡种"),
  kindName: z.string().trim().optional().default(""),
  unitCostFen: z
    .number()
    .int("单价必须为整数（分）")
    .min(0, "单价不能为负")
    .max(INT32_MAX, "单价超出允许范围"),
  remark: z.string().trim().optional().default(""),
  pushToGoofish: z.boolean().optional().default(true),
  isCover: z.boolean().optional().default(false),
  isRepeat: z.boolean().optional().default(false),
  isPriority: z.boolean().optional().default(true),
  cards: z
    .array(
      z.object({
        card_no: z.string().trim().min(1),
        card_pwd: z.string().trim().optional().default(""),
      })
    )
    .min(1, "至少需要导入 1 条卡密")
    .max(MAX_CARDS_PER_BATCH, `单批次最多导入 ${MAX_CARDS_PER_BATCH} 条卡密`),
});

export async function GET() {
  try {
    const [suppliers, batches, cardStats] = await Promise.all([
      prisma.supplier.findMany({ orderBy: { id: "desc" } }),
      prisma.purchaseBatch.findMany({
        include: { supplier: true },
        orderBy: { id: "desc" },
        take: 100,
      }),
      prisma.localCardItem.groupBy({
        by: ["status"],
        _count: { id: true },
      }),
    ]);

    return ok({ suppliers, batches, cardStats });
  } catch (e) {
    return fail(e, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "createSupplier") {
      const parsed = supplierSchema.parse(body);
      const supplier = await prisma.supplier.create({ data: parsed });
      return ok(supplier);
    }

    if (action === "createBatch") {
      const parsed = batchSchema.parse(body);
      const quantity = parsed.cards.length;
      const totalCostFen = parsed.unitCostFen * quantity;

      if (!Number.isFinite(totalCostFen) || totalCostFen > INT32_MAX) {
        return fail("批次总成本超出允许范围，请拆分批次或核对单价", 400);
      }
      // Date.now() 同毫秒可能重复，追加 2 字节随机数避免 batchNo 唯一约束冲突
      const batchNo = `PO${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;

      let pushedToGoofish = false;
      let goofishSyncMsg = "仅本地入库";

      if (parsed.pushToGoofish) {
        await goofishApi.createKamiStorage({
          kind_id: Number(parsed.kindId),
          cost: parsed.unitCostFen,
          is_cover: parsed.isCover,
          is_repeat: parsed.isRepeat,
          is_priority: parsed.isPriority,
          cards: parsed.cards.map((c) => ({
            card_no: c.card_no,
            card_pwd: c.card_pwd || c.card_no,
          })),
        });
        pushedToGoofish = true;
        goofishSyncMsg = `已推送 ${quantity} 条卡密至闲管家`;
      }

      // 批次与卡密明细必须原子写入：任一条失败则整体回滚，绝不出现"有批次无卡密"
      const batch = await prisma.$transaction(async (tx) => {
        const created = await tx.purchaseBatch.create({
          data: {
            batchNo,
            supplierId: parsed.supplierId ?? null,
            kindId: parsed.kindId,
            kindName: parsed.kindName,
            quantity,
            unitCostFen: parsed.unitCostFen,
            totalCostFen,
            pushedToGoofish,
            goofishSyncMsg,
            remark: parsed.remark,
          },
        });
        await tx.localCardItem.createMany({
          data: parsed.cards.map((c) => ({
            batchId: created.id,
            kindId: parsed.kindId,
            cardNo: c.card_no,
            cardPwd: c.card_pwd || c.card_no,
            unitCostFen: parsed.unitCostFen,
            status: pushedToGoofish ? "PUSHED" : "IN_STOCK",
          })),
        });
        return tx.purchaseBatch.findUniqueOrThrow({
          where: { id: created.id },
          include: { supplier: true },
        });
      });

      await writeSyncLog(
        "PURCHASE_IMPORT",
        parsed.kindId,
        "SUCCESS",
        `采购批次 ${batchNo} 入库 ${quantity} 条（${goofishSyncMsg}）`
      );

      return ok(batch);
    }

    return fail("不支持的操作类型", 400);
  } catch (e) {
    await writeSyncLog(
      "PURCHASE_IMPORT",
      "Batch",
      "ERROR",
      e instanceof Error ? e.message : String(e)
    );
    return fail(e, 400);
  }
}
