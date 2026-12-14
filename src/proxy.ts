import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * 可选的管理后台访问保护。
 *
 * Next.js 16 已把 `middleware.ts` 重命名为 `proxy.ts`（middleware 仅作为废弃别名保留），
 * 因此保护逻辑放在本文件中；它默认以 Node.js 运行时执行，但这里刻意只用 Web 标准 API
 * （globalThis.atob），不依赖 node:crypto / Buffer，任何运行时下都能工作。
 *
 * 行为：
 * - 未配置 ERP_ADMIN_PASSWORD 时完全放行（opt-in，不影响现有部署）。
 * - 配置后，除以下豁免路径外全部要求 HTTP Basic Auth：
 *   - /api/webhooks/goofish/*   （闲管家推送，自带 MD5 签名 + 时间戳校验）
 *   - /api/bind-queue/worker    （扩展 worker，使用 Bearer / x-rpa-token 鉴权）
 *   - /_next/static、/_next/image、/favicon.ico 等静态资源
 * - 用户名任意，只校验密码；失败返回 401 + WWW-Authenticate。
 */

const REALM = 'Basic realm="Goofish ERP"';

const EXEMPT_PATHS = ["/api/webhooks/goofish", "/api/bind-queue/worker"];

const EXEMPT_PREFIXES = ["/_next/static", "/_next/image", "/favicon.ico"];

function isExempt(pathname: string): boolean {
  if (EXEMPT_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }
  return EXEMPT_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p)
  );
}

function unauthorized(): NextResponse {
  return new NextResponse("Unauthorized", {
    status: 401,
    headers: { "WWW-Authenticate": REALM },
  });
}

/** 解析 Basic Auth 的 user:pass，密码部分允许包含冒号 */
function parseBasic(header: string | null): { user: string; pass: string } | null {
  if (!header) return null;
  const [scheme, encoded] = header.split(" ");
  if (!scheme || !encoded || scheme.toLowerCase() !== "basic") return null;

  let decoded: string;
  try {
    decoded = globalThis.atob(encoded.trim());
  } catch {
    return null;
  }

  const sep = decoded.indexOf(":");
  if (sep < 0) return null;
  return { user: decoded.slice(0, sep), pass: decoded.slice(sep + 1) };
}

/** 常量时间字符串比较（避免逐字符短路带来的时序差异） */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function proxy(request: NextRequest) {
  const expected = process.env.ERP_ADMIN_PASSWORD || "";
  if (!expected) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (isExempt(pathname)) return NextResponse.next();

  const creds = parseBasic(request.headers.get("authorization"));
  if (!creds || !safeEqual(creds.pass, expected)) {
    return unauthorized();
  }

  return NextResponse.next();
}

export const config = {
  // 排除静态资源与构建产物，其余（含页面与 API）都经过鉴权
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
