import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { fail, ok, writeSyncLog } from "@/lib/api-helper";
import { goofishApi } from "@/lib/goofish/client";

export async function GET() {
  try {
    const [categories, kinds, groups] = await Promise.all([
      prisma.kamiCategory.findMany({ orderBy: { id: "desc" } }),
      prisma.kamiKind.findMany({ orderBy: [{ sort: "desc" }, { id: "desc" }] }),
      prisma.kamiGroup.findMany({ orderBy: { id: "desc" } }),
    ]);
    return ok({ categories, kinds, groups });
  } catch (e) {
    return fail(e, 500);
  }
}

/** 分页上限：官方 page_size 最大 100，最多翻 20 页（2000 条） */
const KAMI_PAGE_SIZE = 100;
const KAMI_MAX_PAGES = 20;

type KamiKindRow = Awaited<ReturnType<typeof goofishApi.listKamiKinds>>["list"][number];
type KamiGroupRow = Awaited<ReturnType<typeof goofishApi.listKamiGroups>>["list"][number];

/** 拉全量卡种（按 count 计算总页数，超过 100 条也能完整同步） */
async function fetchAllKamiKinds(): Promise<{ list: KamiKindRow[]; count: number }> {
  const all: KamiKindRow[] = [];
  let count = 0;
  for (let pageNo = 1; pageNo <= KAMI_MAX_PAGES; pageNo++) {
    const resp = await goofishApi.listKamiKinds({ page_no: pageNo, page_size: KAMI_PAGE_SIZE });
    const list = resp.list ?? [];
    count = Math.max(count, resp.count ?? 0);
    all.push(...list);
    const totalPages = Math.min(KAMI_MAX_PAGES, Math.ceil((resp.count ?? 0) / KAMI_PAGE_SIZE));
    if (list.length < KAMI_PAGE_SIZE || pageNo >= totalPages || pageNo >= KAMI_MAX_PAGES) break;
  }
  return { list: all, count };
}

/** 拉全量发卡组合 */
async function fetchAllKamiGroups(): Promise<{ list: KamiGroupRow[]; count: number }> {
  const all: KamiGroupRow[] = [];
  let count = 0;
  for (let pageNo = 1; pageNo <= KAMI_MAX_PAGES; pageNo++) {
    const resp = await goofishApi.listKamiGroups({ page_no: pageNo, page_size: KAMI_PAGE_SIZE });
    const list = resp.list ?? [];
    count = Math.max(count, resp.count ?? 0);
    all.push(...list);
    const totalPages = Math.min(KAMI_MAX_PAGES, Math.ceil((resp.count ?? 0) / KAMI_PAGE_SIZE));
    if (list.length < KAMI_PAGE_SIZE || pageNo >= totalPages || pageNo >= KAMI_MAX_PAGES) break;
  }
  return { list: all, count };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "sync") {
      const catResp = await goofishApi.listKamiCategories();
      const kindsResult = await fetchAllKamiKinds();
      const groupsResult = await fetchAllKamiGroups();
      const allKinds = kindsResult.list;
      const allGroups = groupsResult.list;

      for (const c of catResp.list ?? []) {
        await prisma.kamiCategory.upsert({
          where: { categoryId: String(c.category_id) },
          update: {
            categoryName: c.category_name,
            remark: c.remark ?? "",
            createTime: c.create_time ?? "",
            updateTime: c.update_time ?? "",
            syncedAt: new Date(),
          },
          create: {
            categoryId: String(c.category_id),
            categoryName: c.category_name,
            remark: c.remark ?? "",
            createTime: c.create_time ?? "",
            updateTime: c.update_time ?? "",
          },
        });
      }

      for (const k of allKinds) {
        await prisma.kamiKind.upsert({
          where: { kindId: String(k.kind_id) },
          update: {
            kindName: k.kind_name,
            kindAlias: k.kind_alias ?? "",
            kindCategory: String(k.kind_category ?? 0),
            kindCategoryName: k.kind_category_name ?? "",
            kindType: k.kind_type ?? 1,
            cost: k.cost ?? "0.00",
            avgCost: k.avg_cost ?? "0.00",
            stock: k.stock ?? 0,
            sold: k.sold ?? 0,
            totalCost: k.total_cost ?? "0.00",
            totalStock: k.total_stock ?? 0,
            cardType: k.card_type ?? 1,
            pwdType: k.pwd_type ?? 1,
            cardPrefix: k.card_prefix ?? "",
            pwdPrefix: k.pwd_prefix ?? "",
            prioritySale: k.priority_sale ?? 1,
            separator: k.separator ?? 0,
            stockWarning: k.stock_warning ?? 0,
            sort: k.sort ?? 0,
            modifyTime: k.modify_time ?? "",
            createTime: k.create_time ?? "",
            syncedAt: new Date(),
          },
          create: {
            kindId: String(k.kind_id),
            kindName: k.kind_name,
            kindAlias: k.kind_alias ?? "",
            kindCategory: String(k.kind_category ?? 0),
            kindCategoryName: k.kind_category_name ?? "",
            kindType: k.kind_type ?? 1,
            cost: k.cost ?? "0.00",
            avgCost: k.avg_cost ?? "0.00",
            stock: k.stock ?? 0,
            sold: k.sold ?? 0,
            totalCost: k.total_cost ?? "0.00",
            totalStock: k.total_stock ?? 0,
            cardType: k.card_type ?? 1,
            pwdType: k.pwd_type ?? 1,
            cardPrefix: k.card_prefix ?? "",
            pwdPrefix: k.pwd_prefix ?? "",
            prioritySale: k.priority_sale ?? 1,
            separator: k.separator ?? 0,
            stockWarning: k.stock_warning ?? 0,
            sort: k.sort ?? 0,
            modifyTime: k.modify_time ?? "",
            createTime: k.create_time ?? "",
          },
        });
      }

      for (const g of allGroups) {
        await prisma.kamiGroup.upsert({
          where: { groupId: String(g.group_id) },
          update: {
            groupName: g.group_name,
            groupType: g.group_type ?? 1,
            status: g.status ?? 1,
            kindGroupJson: JSON.stringify(g.kind_group ?? []),
            modifyTime: g.modify_time ?? "",
            createTime: g.create_time ?? "",
            syncedAt: new Date(),
          },
          create: {
            groupId: String(g.group_id),
            groupName: g.group_name,
            groupType: g.group_type ?? 1,
            status: g.status ?? 1,
            kindGroupJson: JSON.stringify(g.kind_group ?? []),
            modifyTime: g.modify_time ?? "",
            createTime: g.create_time ?? "",
          },
        });
      }

      // 空列表保护：任一接口异常返回空数组时，绝不能把本地数据全删光
      const catIds = (catResp.list ?? []).map((c) => String(c.category_id));
      if (catIds.length > 0) {
        await prisma.kamiCategory.deleteMany({
          where: { categoryId: { notIn: catIds } },
        });
      }

      const kindIds = Array.from(new Set(allKinds.map((k) => String(k.kind_id))));
      if (kindIds.length > 0) {
        await prisma.kamiKind.deleteMany({
          where: { kindId: { notIn: kindIds } },
        });
      }

      const groupIds = Array.from(new Set(allGroups.map((g) => String(g.group_id))));
      if (groupIds.length > 0) {
        await prisma.kamiGroup.deleteMany({
          where: { groupId: { notIn: groupIds } },
        });
      }

      await writeSyncLog(
        "SYNC_KAMI",
        "Kami",
        "SUCCESS",
        `同步分类 ${(catResp.list ?? []).length} 个、卡种 ${kindIds.length} 个、发卡组合 ${groupIds.length} 个`
      );
      return ok({
        categories: catIds.length,
        kinds: kindIds.length,
        groups: groupIds.length,
        count: { categories: catResp.count ?? catIds.length, kinds: kindsResult.count, groups: groupsResult.count },
      });
    }

    if (action === "createCategory") {
      const resp = await goofishApi.createKamiCategory(
        String(body.category_name),
        String(body.remark ?? "")
      );
      await prisma.kamiCategory.create({
        data: {
          categoryId: String(resp.category_id),
          categoryName: String(body.category_name),
          remark: String(body.remark ?? ""),
        },
      });
      return ok(resp);
    }

    if (action === "deleteCategory") {
      const ids = (body.category_ids as number[]).map(Number);
      await goofishApi.deleteKamiCategory(ids);
      await prisma.kamiCategory.deleteMany({
        where: { categoryId: { in: ids.map(String) } },
      });
      return ok({ deleted: ids.length });
    }

    if (action === "createKind") {
      const resp = await goofishApi.createKamiKind({
        kind_name: String(body.kind_name),
        kind_alias: body.kind_alias ? String(body.kind_alias) : "",
        kind_category: body.kind_category ? Number(body.kind_category) : undefined,
        kind_type: (Number(body.kind_type) === 2 ? 2 : 1) as 1 | 2,
        card_type: (Number(body.card_type) || 1) as 1 | 2 | 3 | 4 | 5,
        pwd_type: (Number(body.pwd_type) || 1) as 1 | 2 | 3,
        card_prefix: body.card_prefix ? String(body.card_prefix) : "",
        pwd_prefix: body.pwd_prefix ? String(body.pwd_prefix) : "",
        separator: (Number(body.separator) || 0) as 0 | 1 | 2 | 3 | 4,
        stock_warning: body.stock_warning ? Number(body.stock_warning) : 0,
        sort: body.sort ? Number(body.sort) : 0,
        cost: body.cost_fen ? Number(body.cost_fen) : 0,
      });
      return ok(resp);
    }

    if (action === "deleteKind") {
      const ids = (body.kind_ids as number[]).map(Number);
      await goofishApi.deleteKamiKind(ids);
      await prisma.kamiKind.deleteMany({
        where: { kindId: { in: ids.map(String) } },
      });
      return ok({ deleted: ids.length });
    }

    if (action === "editCategory") {
      await goofishApi.editKamiCategory(
        Number(body.category_id),
        String(body.category_name),
        String(body.remark ?? "")
      );
      await prisma.kamiCategory.updateMany({
        where: { categoryId: String(body.category_id) },
        data: {
          categoryName: String(body.category_name),
          remark: String(body.remark ?? ""),
        },
      });
      return ok({ updated: true });
    }

    if (action === "editKind") {
      const resp = await goofishApi.editKamiKind({
        kind_id: Number(body.kind_id),
        kind_name: String(body.kind_name),
        kind_alias: body.kind_alias ? String(body.kind_alias) : "",
        kind_category: body.kind_category ? Number(body.kind_category) : undefined,
        card_type: (Number(body.card_type) || 1) as 1 | 2 | 3 | 4 | 5,
        pwd_type: (Number(body.pwd_type) || 1) as 1 | 2 | 3,
        card_prefix: body.card_prefix ? String(body.card_prefix) : "",
        pwd_prefix: body.pwd_prefix ? String(body.pwd_prefix) : "",
        separator: (Number(body.separator) || 0) as 0 | 1 | 2 | 3 | 4,
        stock_warning: body.stock_warning ? Number(body.stock_warning) : 0,
        sort: body.sort ? Number(body.sort) : 0,
        cost: body.cost_fen ? Number(body.cost_fen) : 0,
      });
      return ok(resp);
    }

    if (action === "createGroup") {
      const resp = await goofishApi.createKamiGroup({
        group_name: String(body.group_name),
        group_type: (Number(body.group_type) === 2 ? 2 : 1) as 1 | 2,
        kind_group: body.kind_group,
      });
      return ok(resp);
    }

    if (action === "editGroup") {
      const resp = await goofishApi.editKamiGroup({
        group_id: Number(body.group_id),
        group_name: String(body.group_name),
        group_type: (Number(body.group_type) === 2 ? 2 : 1) as 1 | 2,
        kind_group: body.kind_group,
      });
      return ok(resp);
    }

    if (action === "updateGroupStatus") {
      const groupIds = (body.group_ids as number[]).map(Number);
      const status = (Number(body.status) === 2 ? 2 : 1) as 1 | 2;
      await goofishApi.updateKamiGroupStatus(groupIds, status);
      await prisma.kamiGroup.updateMany({
        where: { groupId: { in: groupIds.map(String) } },
        data: { status },
      });
      return ok({ updated: true });
    }

    if (action === "deleteGroup") {
      const groupIds = (body.group_ids as number[]).map(Number);
      await goofishApi.deleteKamiGroup(groupIds);
      await prisma.kamiGroup.deleteMany({
        where: { groupId: { in: groupIds.map(String) } },
      });
      return ok({ deleted: groupIds.length });
    }

    return fail("不支持的操作类型", 400);
  } catch (e) {
    return fail(e, 400);
  }
}
