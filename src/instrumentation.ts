/**
 * 进程启动钩子：在服务端实例就绪前完成 SQLite 初始化（WAL + busy_timeout），
 * 避免首个请求前多次并发写入直接撞上 "database is locked"。
 *
 * 仅在 Node.js 运行时执行；`next build` 期间不会触发 register，因此构建安全。
 * 任何异常都被吞掉——数据库不可用时由各路由自身的错误处理兜底。
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!(process.env.DATABASE_URL ?? "").startsWith("file:")) return;

  try {
    const { prisma } = await import("@/lib/db");
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
  } catch (err) {
    console.warn(
      "[instrumentation] SQLite 初始化跳过：",
      err instanceof Error ? err.message : String(err)
    );
  }
}
