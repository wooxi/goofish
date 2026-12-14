import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail, ok } from "@/lib/api-helper";

/** 单张图片上限 10MB */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/** 图床上传超时（毫秒） */
const UPLOAD_TIMEOUT_MS = 20_000;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return fail("请选择图片文件", 400);
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return fail(`图片过大（最大 ${MAX_UPLOAD_BYTES / 1024 / 1024}MB）`, 413);
    }

    const mime = (file.type || "").toLowerCase();
    if (!mime.startsWith("image/")) {
      return fail("仅支持上传图片文件（image/*）", 400);
    }

    const rows = await prisma.appSetting.findMany({
      where: { key: { in: ["imgbed_url", "imgbed_auth_code"] } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const baseUrl = (map.get("imgbed_url") || "https://imgbed.chongyaa.top").replace(/\/$/, "");
    const authCode = map.get("imgbed_auth_code") || "";

    if (!authCode) {
      return fail("请先在「系统设置」配置图床认证码", 400);
    }

    const params = new URLSearchParams({
      authCode,
      returnFormat: "full",
      responseFormat: "object",
    });

    const uploadBody = new FormData();
    uploadBody.append("file", file, file.name);

    let resp: Response;
    try {
      resp = await fetch(`${baseUrl}/upload?${params.toString()}`, {
        method: "POST",
        body: uploadBody,
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        return fail(`图床上传超时（${UPLOAD_TIMEOUT_MS / 1000}s）`, 504);
      }
      throw err;
    }

    const text = await resp.text();
    if (!resp.ok) {
      return fail(`图床上传失败 (${resp.status}): ${text}`, 400);
    }

    let json: { src?: string; publicUrl?: string; error?: string };
    try {
      json = JSON.parse(text) as { src?: string; publicUrl?: string; error?: string };
    } catch {
      return fail(`图床返回非 JSON 响应: ${text.slice(0, 200)}`, 502);
    }
    let url = json.publicUrl || json.src || "";
    if (!url) {
      return fail(json.error || "图床未返回图片地址", 400);
    }

    if (url.startsWith("/")) {
      url = `${baseUrl}${url}`;
    } else if (baseUrl.startsWith("https://") && url.startsWith("http://")) {
      url = `https://${url.slice("http://".length)}`;
    }

    return ok({ url });
  } catch (e) {
    return fail(e, 400);
  }
}
