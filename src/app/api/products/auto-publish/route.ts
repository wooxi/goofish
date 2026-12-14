import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import { goofishApi } from "@/lib/goofish/client";
import { enqueueBindTask } from "@/lib/bind-queue";

const autoPublishSchema = z.object({
  userName: z.string().trim().min(1, "userName（发布店铺 user_name）不能为空"),
  channelCatId: z.string().trim().min(1, "channelCatId 不能为空"),
  itemBizType: z.number().int().default(2),
  spBizType: z.number().int().default(25),
  province: z.number().int(),
  city: z.number().int(),
  district: z.number().int(),
  title: z.string().trim().min(1, "商品标题不能为空"),
  content: z.string().trim().min(1, "商品描述不能为空"),
  images: z.array(z.string().trim().url("图片必须是合法 URL")).min(1, "至少需要一张商品图片"),
  priceYuan: z.number().positive("价格必须大于 0"),
  originalPriceYuan: z.number().positive().optional(),
  stock: z.number().int().positive().default(99),
  outerId: z.string().trim().optional().default(""),
  stuffStatus: z.number().int().default(0),
  serviceSupport: z.string().trim().optional().default(""),
  deliveryMode: z.enum(["nocard", "group", "kind"]).default("nocard"),
  deliveryMessage: z.string().trim().optional().default(""),
  targetId: z.string().trim().optional().default(""),
  targetName: z.string().trim().optional().default(""),
  templateName: z.string().trim().optional().default(""),
  autoPublish: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = autoPublishSchema.safeParse(body);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message || "参数不合法", 400);
    }
    const p = parsed.data;
    const deliveryMessage = p.deliveryMessage.trim();

    if (p.deliveryMode === "nocard") {
      if (!deliveryMessage) {
        return fail("无卡发货模式必须填写发货附言", 400);
      }
      if (deliveryMessage.length > 800) {
        return fail("发货附言不能超过 800 字", 400);
      }
    } else if (!p.targetName.trim()) {
      return fail("发卡组合/卡种发货模式必须填写 targetName", 400);
    }

    const priceFen = Math.round(p.priceYuan * 100);
    const originalPriceFen = Math.round((p.originalPriceYuan ?? p.priceYuan) * 100);
    const publishShop = {
      user_name: p.userName,
      province: p.province,
      city: p.city,
      district: p.district,
      title: p.title,
      content: p.content,
      images: p.images,
      ...(p.serviceSupport ? { service_support: p.serviceSupport } : {}),
    };

    // Step 1: 调 OpenAPI 创建商品（价格单位为分）
    const resp = await goofishApi.createProduct({
      item_biz_type: p.itemBizType,
      sp_biz_type: p.spBizType,
      channel_cat_id: p.channelCatId,
      price: priceFen,
      original_price: originalPriceFen,
      stock: p.stock,
      ...(p.outerId ? { outer_id: p.outerId } : {}),
      stuff_status: p.stuffStatus,
      publish_shop: [publishShop],
    });
    const productId = String(resp.product_id);

    // Step 2: 落库商品
    const productData = {
      title: p.title,
      outerId: p.outerId,
      itemBizType: p.itemBizType,
      spBizType: p.spBizType,
      channelCatId: p.channelCatId,
      priceFen,
      originalPriceFen,
      stock: p.stock,
      stuffStatus: p.stuffStatus,
      deliveryMode: p.deliveryMode,
      deliveryMessage,
      publishShopJson: JSON.stringify([publishShop]),
    };
    await prisma.product.upsert({
      where: { productId },
      update: { ...productData, syncedAt: new Date() },
      create: { productId, ...productData },
    });

    // Step 3: 加入自动发货绑定队列，浏览器扩展 5 秒内领取，
    // 在网页后台完成「无卡 + 闲鱼消息 + 自动执行无需物流发货 + 发货附言」或卡种/组合绑定并回传触发上架
    const task = await enqueueBindTask({
      productId,
      productTitle: p.title,
      mode: p.deliveryMode,
      ...(p.deliveryMode === "nocard"
        ? { deliveryMessage }
        : {
            ...(p.targetId ? { targetId: p.targetId } : {}),
            targetName: p.targetName.trim(),
          }),
      templateName: p.templateName || "卡密单发",
      autoPublish: p.autoPublish,
    });

    // Step 4: 记录流水
    await writeSyncLog(
      "AUTO_PUBLISH_PIPELINE",
      productId,
      "SUCCESS",
      `一键自动发布完成：商品 ${productId} 已创建并加入${
        p.deliveryMode === "nocard" ? "无卡消息发货" : "发卡绑定"
      }队列`
    );

    return ok({ productId, task });
  } catch (e) {
    return fail(e, 400);
  }
}
