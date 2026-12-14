import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaWalInit?: Promise<void>;
};

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/**
 * SQLite 高并发（Next.js 多路由 + 后台 worker 并行写）时，默认的 journal 模式容易
 * 直接抛 "database is locked"。这里开启 WAL 并设置 busy_timeout，只在本进程内执行一次。
 *
 * 关键点：不 await、不向调用方抛出异常。`next build` 阶段会 import 本模块做页面数据
 * 收集，此时数据库文件可能不存在 / 不可写，绝不能因此让构建失败。
 */
function initSqlitePragmas(client: PrismaClient, retriesLeft = 3): Promise<void> {
  return Promise.all([
    client.$queryRawUnsafe("PRAGMA journal_mode = WAL;"),
    client.$queryRawUnsafe("PRAGMA busy_timeout = 5000;"),
  ])
    .then(() => undefined)
    .catch((err: unknown) => {
      if (retriesLeft > 0) {
        return new Promise((resolve) => setTimeout(resolve, 300)).then(() =>
          initSqlitePragmas(client, retriesLeft - 1)
        );
      }
      if (process.env.NODE_ENV === "development") {
        console.warn(
          "[db] SQLite WAL/busy_timeout 初始化失败（构建期或无库文件时属正常）：",
          err instanceof Error ? err.message : String(err)
        );
      }
    });
}

if (!globalForPrisma.prismaWalInit) {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (databaseUrl.startsWith("file:")) {
    globalForPrisma.prismaWalInit = initSqlitePragmas(prisma);
  } else {
    globalForPrisma.prismaWalInit = Promise.resolve();
  }
}
