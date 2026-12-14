import { NextRequest } from "next/server";
import { getOrCreateExtToken } from "@/lib/bind-queue";
import { buildAutoBindExtensionZip } from "@/lib/chrome-extension-files";

function resolveOrigin(req: NextRequest): string {
  const paramOrigin = req.nextUrl.searchParams.get("origin")?.trim() || "";
  if (/^https?:\/\/[^/\s]+$/i.test(paramOrigin)) {
    return paramOrigin;
  }
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || "http";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const origin = resolveOrigin(req);
  const token = await getOrCreateExtToken();
  const zipBuf = buildAutoBindExtensionZip(origin, token);

  return new Response(new Uint8Array(zipBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="goofish-erp-auto-bind-ext.zip"',
      "Cache-Control": "no-store",
    },
  });
}
