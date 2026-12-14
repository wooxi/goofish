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

const SYSTEM_PROMPT = `你是闲鱼资深虚拟资源卖家文案助手。根据用户提供的商品主题/卖点，生成一条可直接发布且符合平台机审规则的闲鱼商品文案。
必须且只能输出一个严格合法的 JSON 对象（禁止输出 JSON 以外的任何解释或多余文字，若输出代码块必须只包含 JSON），字段要求：
{
  "title": string,            // 商品标题：严格不超过30个汉字（含标点与前缀），必须以「【24小时秒发】」或「【自动秒发】」开头；全用不懂技术的普通人日常搜索大白话与核心量化词（如页数/册数/题数/可打印/免安装等），严禁出现极客术语（开源/GitHub/脚本）与违禁词（微信、VX、加V、Q群、盗版、破解、永久免费、百度网盘、夸克网盘）
  "content": string,          // 商品描述：180-350个汉字的自然卖家文案，采用4段式结构：1) 一句话点明适用人群与痛点；2) 数字化清单卖点（分点列出核心模块/册数/页数等）；3) 发货说明（拍下后24小时系统自动发送资源获取方式，严禁出现“百度网盘/夸克网盘/网盘链接/微信”等敏感词，必须用“度盘/du盘/资源获取方式/自动发”等黑话合规替代）；4) 售后与防扯皮免责（标注非实物不发快递，虚拟资料具有可复制性一经发出不支持退换，链接失效免费补发）
  "deliveryMessage": string,  // 发货附言：发在闲鱼订单消息里的附言，简洁友好、可直接粘贴发送，不超过750字；若提供了网盘链接与提取码必须原样完整写入，并提醒及时转存与失效免费补发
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
    const content = String(obj.content || "").trim().slice(0, 800);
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
