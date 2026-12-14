import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api-helper";

const DEFAULT_AI_MODEL = "deepseek-chat";

const generateSchema = z.object({
  topic: z.string().trim().min(1, "请填写商品主题/卖点"),
  netdiskUrl: z.string().trim().optional().default(""),
  netdiskCode: z.string().trim().optional().default(""),
  priceYuan: z.number().positive().optional(),
  extraNotes: z.string().trim().optional().default(""),
});

const SYSTEM_PROMPT = `你是闲鱼资深虚拟资源卖家文案助手。根据用户提供的商品主题/卖点，生成一条可直接发布的闲鱼商品文案。
必须且只能输出一个严格合法的 JSON 对象（禁止输出 JSON 以外的任何解释或多余文字，不要包在 markdown 代码块里也可以，若输出代码块必须只包含 JSON），字段要求：
{
  "title": string,            // 商品标题：不超过30个汉字（60字节），必须包含「【24小时秒发】」或「【自动秒发】」，严禁出现：微信、VX、加V、盗版、破解
  "content": string,          // 商品描述：120-300个汉字的自然卖家文案，先讲清买家能得到什么（资源内容/交付物），再说明拍下后自动秒发、无需等待，最后一句友好的售后承诺（链接失效免费补发）
  "deliveryMessage": string,  // 发货附言：简洁、可直接粘贴到后台发货附言输入框，不超过750字；若提供了网盘链接/提取码必须原样完整写入
  "suggestedPriceYuan": number // 建议售价（元），正数
}`;

function extractJson(text: string): Record<string, unknown> | null {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fence ? fence[1] : "", text].map((s) => s.trim()).filter(Boolean);
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
      // 尝试截取首尾大括号之间的内容再解析
      const start = candidate.indexOf("{");
      const end = candidate.lastIndexOf("}");
      if (start >= 0 && end > start) {
        try {
          return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
        } catch {
          // continue
        }
      }
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return fail(parsed.error.issues[0]?.message || "参数不合法", 400);
    }
    const { topic, netdiskUrl, netdiskCode, priceYuan, extraNotes } = parsed.data;

    const rows = await prisma.appSetting.findMany({
      where: { key: { in: ["ai_api_base", "ai_api_key", "ai_model"] } },
    });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const aiApiBase = (map.ai_api_base || "").trim();
    const aiApiKey = (map.ai_api_key || "").trim();
    const aiModel = (map.ai_model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
    if (!aiApiBase || !aiApiKey) {
      return fail("请先在「系统设置」配置 AI 大模型接口地址与 API Key", 400);
    }

    const userPrompt = [
      `商品主题/卖点：${topic}`,
      netdiskUrl ? `网盘链接（写入发货附言）：${netdiskUrl}` : "",
      netdiskCode ? `提取码（写入发货附言）：${netdiskCode}` : "",
      priceYuan ? `参考售价：${priceYuan} 元（suggestedPriceYuan 优先采用该值）` : "",
      extraNotes ? `补充要求：${extraNotes}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await fetch(`${aiApiBase.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${aiApiKey}`,
      },
      body: JSON.stringify({
        model: aiModel,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      throw new Error(`AI 接口返回 HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content || "";
    const obj = extractJson(text);
    if (!obj) {
      throw new Error("AI 返回内容无法解析为 JSON，请重试或更换模型");
    }

    const title = String(obj.title || "").trim().slice(0, 30);
    const content = String(obj.content || "").trim().slice(0, 500);
    const deliveryMessage = String(obj.deliveryMessage || "").trim().slice(0, 800);
    if (!title || !content || !deliveryMessage) {
      throw new Error("AI 返回的文案字段不完整，请重试");
    }
    const suggestedRaw = Number(obj.suggestedPriceYuan);
    const suggestedPriceYuan =
      Number.isFinite(suggestedRaw) && suggestedRaw > 0 ? Math.round(suggestedRaw * 100) / 100 : priceYuan ?? 0;

    return ok({ title, content, deliveryMessage, suggestedPriceYuan });
  } catch (e) {
    return fail(e, 400);
  }
}
