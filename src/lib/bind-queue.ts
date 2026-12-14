import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";

const TOKEN_KEY = "rpa_ext_token";
const HEARTBEAT_KEY = "rpa_ext_heartbeat";
const STALE_LOCK_MS = 90_000;
const EXT_ONLINE_WINDOW_MS = 45_000;

export interface ExtHeartbeat {
  lastSeenAt: string;
  loggedIn: boolean | null;
  accountName: string;
  version: string;
  clientIp?: string;
}

export type BindTaskMode = "nocard" | "group" | "kind";

export interface EnqueueBindInput {
  productId: string;
  productTitle?: string;
  mode: BindTaskMode;
  targetId?: string;
  targetName?: string;
  deliveryMessage?: string;
  templateName?: string;
  singleSend?: boolean;
  autoPublish?: boolean;
}

export async function getOrCreateExtToken(): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key: TOKEN_KEY } });
  if (row?.value?.trim()) {
    return row.value.trim();
  }
  const token = crypto.randomBytes(20).toString("hex");
  await prisma.appSetting.upsert({
    where: { key: TOKEN_KEY },
    update: { value: token },
    create: { key: TOKEN_KEY, value: token },
  });
  return token;
}

export async function rotateExtToken(): Promise<string> {
  const token = crypto.randomBytes(20).toString("hex");
  await prisma.appSetting.upsert({
    where: { key: TOKEN_KEY },
    update: { value: token },
    create: { key: TOKEN_KEY, value: token },
  });
  return token;
}

export function maskToken(token: string): string {
  if (!token) return "";
  if (token.length <= 8) return "****";
  return `${token.slice(0, 6)}****${token.slice(-4)}`;
}

export async function verifyExtToken(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const headerToken = req.headers.get("x-rpa-token")?.trim() || "";
  const queryToken = req.nextUrl.searchParams.get("token")?.trim() || "";
  const provided = bearer || headerToken || queryToken;
  if (!provided) return false;

  const expected = await getOrCreateExtToken();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function getExtHeartbeat(): Promise<ExtHeartbeat & { online: boolean }> {
  const row = await prisma.appSetting.findUnique({ where: { key: HEARTBEAT_KEY } });
  const fallback: ExtHeartbeat = {
    lastSeenAt: "",
    loggedIn: null,
    accountName: "",
    version: "",
    clientIp: "",
  };
  if (!row?.value) return { ...fallback, online: false };
  try {
    const parsed = JSON.parse(row.value) as Partial<ExtHeartbeat>;
    const lastSeenMs = parsed.lastSeenAt ? Date.parse(parsed.lastSeenAt) : 0;
    const online = Number.isFinite(lastSeenMs) && Date.now() - lastSeenMs < EXT_ONLINE_WINDOW_MS;
    return {
      lastSeenAt: parsed.lastSeenAt || "",
      loggedIn: typeof parsed.loggedIn === "boolean" ? parsed.loggedIn : null,
      accountName: String(parsed.accountName || ""),
      version: String(parsed.version || ""),
      clientIp: String(parsed.clientIp || ""),
      online,
    };
  } catch {
    return { ...fallback, online: false };
  }
}

export async function saveExtHeartbeat(input: Partial<ExtHeartbeat>): Promise<ExtHeartbeat> {
  const prev = await getExtHeartbeat();
  const next: ExtHeartbeat = {
    lastSeenAt: new Date().toISOString(),
    loggedIn: typeof input.loggedIn === "boolean" ? input.loggedIn : prev.loggedIn,
    accountName: input.accountName !== undefined ? String(input.accountName) : prev.accountName,
    version: input.version !== undefined ? String(input.version) : prev.version,
    clientIp: input.clientIp !== undefined ? String(input.clientIp) : prev.clientIp || "",
  };
  await prisma.appSetting.upsert({
    where: { key: HEARTBEAT_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: HEARTBEAT_KEY, value: JSON.stringify(next) },
  });
  return next;
}

export async function releaseStaleLocks(): Promise<void> {
  const cutoff = new Date(Date.now() - STALE_LOCK_MS);
  await prisma.autoBindTask.updateMany({
    where: {
      status: "RUNNING",
      lockedAt: { lt: cutoff },
    },
    data: {
      status: "PENDING",
      lockedAt: null,
      message: "扩展超时未回传，已自动重新排队",
    },
  });
}

export async function enqueueBindTask(input: EnqueueBindInput) {
  const productId = String(input.productId).trim();
  if (!productId) {
    throw new Error("商品ID不能为空");
  }

  const mode = input.mode;
  let targetName = (input.targetName || "").trim();
  const targetId = String(input.targetId || "").trim();
  let deliveryMessage = "";

  if (mode === "nocard") {
    // 无卡消息发货：发货附言必填且不超过 800 字，不关联发卡组/卡种
    deliveryMessage = (input.deliveryMessage || "").trim();
    if (!deliveryMessage) {
      throw new Error("无卡发货模式必须填写发货附言");
    }
    if (deliveryMessage.length > 800) {
      throw new Error("发货附言不能超过 800 字");
    }
    targetName = "无卡消息发货";
  } else if (!targetName) {
    throw new Error("目标发卡组/卡种名称不能为空");
  }

  let productTitle = (input.productTitle || "").trim();
  if (!productTitle) {
    const prod = await prisma.product.findUnique({ where: { productId } });
    productTitle = prod?.title || "";
  }

  const task = await prisma.autoBindTask.upsert({
    where: { productId },
    update: {
      productTitle,
      mode: input.mode,
      targetId,
      targetName,
      deliveryMessage,
      templateName: (input.templateName || "卡密单发").trim() || "卡密单发",
      singleSend: Boolean(input.singleSend),
      autoPublish: input.autoPublish !== false,
      status: "PENDING",
      lockedAt: null,
      completedAt: null,
      message: "已加入本地浏览器绑定队列，等待扩展领取",
    },
    create: {
      productId,
      productTitle,
      mode: input.mode,
      targetId,
      targetName,
      deliveryMessage,
      templateName: (input.templateName || "卡密单发").trim() || "卡密单发",
      singleSend: Boolean(input.singleSend),
      autoPublish: input.autoPublish !== false,
      status: "PENDING",
      message: "已加入本地浏览器绑定队列，等待扩展领取",
    },
  });

  if (targetId && mode !== "nocard") {
    await prisma.product.updateMany({
      where: { productId },
      data:
        mode === "kind"
          ? { deliveryMode: mode, linkedKindId: targetId }
          : { deliveryMode: mode, linkedGroupId: targetId },
    });
  } else if (mode === "nocard") {
    await prisma.product.updateMany({
      where: { productId },
      data: { deliveryMode: mode, deliveryMessage },
    });
  } else {
    await prisma.product.updateMany({
      where: { productId },
      data: { deliveryMode: mode },
    });
  }

  return task;
}
