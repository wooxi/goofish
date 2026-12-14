import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import { goofishApi } from "@/lib/goofish/client";

const DEFAULT_DELIVERY_TEMPLATE =
  "亲，感谢拍下！以下是您的网盘资源链接：\n网盘链接：{{netdiskUrl}}\n提取码：{{netdiskCode}}\n请及时转存保存，如有链接失效或使用问题请随时留言，看到立刻为您补发！";

const DEFAULT_AI_MODEL = "deepseek-chat";

// SSRF 防护：本机回环/云厂商元数据地址一律禁止；内网网段默认禁止（仅 AI 接口允许，便于本地 New-API/Ollama）
const LOOPBACK_METADATA_HOSTS = new Set([
  "127.0.0.1",
  "localhost",
  "0.0.0.0",
  "::1",
  "169.254.169.254",
]);

function assertSafeUrl(
  raw: string,
  field: string,
  opts: { httpsOnly?: boolean; allowPrivate?: boolean }
): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${field} 不是合法的 URL：${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${field} 仅支持 http/https 协议`);
  }
  if (opts.httpsOnly && url.protocol !== "https:") {
    throw new Error(`${field} 必须使用 https 协议`);
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) {
    throw new Error(`${field} 缺少主机名`);
  }
  if (LOOPBACK_METADATA_HOSTS.has(host) || /^127\./.test(host) || /^169\.254\./.test(host)) {
    throw new Error(`${field} 禁止指向本机回环或云厂商元数据地址`);
  }
  if (!opts.allowPrivate && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
    throw new Error(`${field} 禁止指向内网地址`);
  }
}

const settingsSchema = z.object({
  appKey: z.string().trim().min(1, "AppKey 不能为空"),
  appSecret: z.string().trim().optional().default(""),
  sellerId: z.string().trim().optional().default(""),
  baseUrl: z.string().trim().url().optional().default("https://open.goofish.pro"),
  imgbedUrl: z.string().trim().optional().default("https://imgbed.chongyaa.top"),
  imgbedAuthCode: z.string().trim().optional().default(""),
  aiApiBase: z.string().trim().optional().default(""),
  aiApiKey: z.string().trim().optional().default(""),
  aiModel: z.string().trim().optional().default(""),
  defaultDeliveryTemplate: z.string().trim().optional().default(""),
});

export async function GET() {
  try {
    const rows = await prisma.appSetting.findMany();
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return ok({
      appKey: map.goofish_app_key ?? "",
      hasSecret: Boolean(map.goofish_app_secret),
      appSecretMasked: map.goofish_app_secret
        ? `${map.goofish_app_secret.slice(0, 4)}****${map.goofish_app_secret.slice(-4)}`
        : "",
      sellerId: map.goofish_seller_id ?? "",
      baseUrl: map.goofish_base_url ?? "https://open.goofish.pro",
      imgbedUrl: map.imgbed_url ?? "https://imgbed.chongyaa.top",
      hasImgbedAuth: Boolean(map.imgbed_auth_code),
      aiApiBase: map.ai_api_base ?? "",
      hasAiApiKey: Boolean(map.ai_api_key),
      aiApiKeyMasked: map.ai_api_key
        ? `${map.ai_api_key.slice(0, 4)}****${map.ai_api_key.slice(-4)}`
        : "",
      aiModel: map.ai_model || DEFAULT_AI_MODEL,
      defaultDeliveryTemplate: map.default_delivery_template || DEFAULT_DELIVERY_TEMPLATE,
      authEnabled: Boolean(process.env.ERP_ADMIN_PASSWORD?.trim()),
    });
  } catch (e) {
    return fail(e, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = settingsSchema.parse(body);

    assertSafeUrl(parsed.baseUrl, "闲管家接口地址", { httpsOnly: true });
    assertSafeUrl(parsed.imgbedUrl, "图床地址", {});
    if (parsed.aiApiBase) {
      assertSafeUrl(parsed.aiApiBase, "AI 接口地址", { allowPrivate: true });
    }

    const existingSecret = await prisma.appSetting.findUnique({
      where: { key: "goofish_app_secret" },
    });
    if (!parsed.appSecret && !existingSecret?.value) {
      return fail("AppSecret 不能为空", 400);
    }

    const entries: Array<[string, string]> = [
      ["goofish_app_key", parsed.appKey],
      ["goofish_seller_id", parsed.sellerId],
      ["goofish_base_url", parsed.baseUrl],
      ["imgbed_url", parsed.imgbedUrl || "https://imgbed.chongyaa.top"],
    ];
    if (parsed.appSecret) {
      entries.push(["goofish_app_secret", parsed.appSecret]);
    }
    if (parsed.imgbedAuthCode) {
      entries.push(["imgbed_auth_code", parsed.imgbedAuthCode]);
    }
    if (parsed.aiApiBase) {
      entries.push(["ai_api_base", parsed.aiApiBase]);
    }
    // AI Key 未传时保持原值不变
    if (parsed.aiApiKey) {
      entries.push(["ai_api_key", parsed.aiApiKey]);
    }
    if (parsed.aiModel) {
      entries.push(["ai_model", parsed.aiModel]);
    }
    if (parsed.defaultDeliveryTemplate) {
      entries.push(["default_delivery_template", parsed.defaultDeliveryTemplate]);
    }

    for (const [key, value] of entries) {
      await prisma.appSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
    }

    await writeSyncLog("SETTINGS_SAVE", "AppSetting", "SUCCESS", "已更新系统配置");
    return ok({ saved: true });
  } catch (e) {
    return fail(e, 400);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    if (body?.target === "ai") {
      const rows = await prisma.appSetting.findMany({
        where: { key: { in: ["ai_api_base", "ai_api_key", "ai_model"] } },
      });
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      const aiApiBase = String(body.aiApiBase || map.ai_api_base || "").trim();
      const aiApiKey = String(body.aiApiKey || map.ai_api_key || "").trim();
      const aiModel = String(body.aiModel || map.ai_model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
      if (!aiApiBase || !aiApiKey) {
        return fail("请先在「系统设置」配置 AI 大模型接口地址与 API Key", 400);
      }
      try {
        assertSafeUrl(aiApiBase, "AI 接口地址", { allowPrivate: true });
        const res = await fetch(`${aiApiBase.replace(/\/+$/, "")}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${aiApiKey}`,
          },
          body: JSON.stringify({
            model: aiModel,
            messages: [{ role: "user", content: "ping" }],
            max_tokens: 1,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          throw new Error(`AI 接口返回 HTTP ${res.status}`);
        }
        await res.json();
        await writeSyncLog("TEST_AI_CONNECTION", "AppSetting", "SUCCESS", `AI 接口连通成功（${aiModel}）`);
        return ok({ model: aiModel, message: "AI 接口连通成功" });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await writeSyncLog("TEST_AI_CONNECTION", "AppSetting", "ERROR", msg);
        return fail(`AI 接口连通失败：${msg}`, 400);
      }
    }

    const useOverride = Boolean(body?.appKey && body?.appSecret);
    const data = useOverride
      ? await goofishApi.listShops({
          appKey: String(body.appKey),
          appSecret: String(body.appSecret),
          sellerId: body.sellerId ? String(body.sellerId) : undefined,
          baseUrl: body.baseUrl ? String(body.baseUrl) : undefined,
        })
      : await goofishApi.listShops();

    await writeSyncLog("TEST_CONNECTION", "Shop", "SUCCESS", `连通成功，检测到 ${data.list.length} 个店铺`);
    return ok({ shopCount: data.list.length, shops: data.list });
  } catch (e) {
    await writeSyncLog("TEST_CONNECTION", "Shop", "ERROR", e instanceof Error ? e.message : String(e));
    return fail(e, 400);
  }
}
