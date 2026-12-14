"use client";

import * as React from "react";
import { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader } from "@/components/image-uploader";
import { RegionSelector } from "@/components/region-selector";
import { toast } from "sonner";
import {
  RefreshCw,
  Pencil,
  ArrowDown,
  ArrowUp,
  Link2,
  Plus,
  Trash2,
  Zap,
  Sparkles,
  MoreHorizontal,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/page-header";
import { StatusBadge, type StatusTone } from "@/components/status-badge";
import {
  ExtBindStatus,
  useBindQueueState,
  BIND_STATUS_META,
  getDeliveryModeLabel,
  BindTaskTarget,
} from "@/components/ext-bind-status";
import {
  fenToYuan,
  getProductDisplayStatus,
  ITEM_BIZ_TYPE_OPTIONS,
  SERVICE_SUPPORT_OPTIONS,
  SP_BIZ_TYPE_OPTIONS,
  STUFF_STATUS_OPTIONS,
} from "@/lib/format";

interface ProductRow {
  id: number;
  productId: string;
  title: string;
  outerId: string;
  productStatus: number;
  publishStatus: number;
  itemBizType: number;
  spBizType: number;
  channelCatId: string;
  priceFen: number;
  originalPriceFen: number;
  expressFeeFen: number;
  stock: number;
  sold: number;
  stuffStatus: number;
  errorMsg: string;
  specifyPublishTime: string;
  linkedKindId: string | null;
  linkedGroupId: string | null;
  localCostFen: number | null;
  publishShopJson: string;
  skuItemsJson: string;
  channelPvJson: string;
  deliveryMode?: "nocard" | "group" | "kind" | "manual";
  deliveryMessage?: string;
}

interface ShopOption {
  authorizeId: string;
  userName: string;
  shopName: string;
}

interface CategoryOption {
  channel_cat_id: string;
  channel_cat_name: string;
}

interface PvOption {
  property_id: string;
  property_name: string;
  values?: Array<{ value_id: string; value_name: string }>;
}

interface SkuDraft {
  sku_id?: number;
  sku_text: string;
  priceYuan: string;
  stock: string;
  outer_id: string;
}

type DeliveryMode = "nocard" | "group" | "kind";

const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = {
  nocard: "无卡消息发货（直接发网盘链接）",
  group: "发卡组合",
  kind: "单卡种",
};

export default function ProductsPage() {
  const [list, setList] = React.useState<ProductRow[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [shops, setShops] = React.useState<ShopOption[]>([]);
  const [categories, setCategories] = React.useState<CategoryOption[]>([]);
  const [pvList, setPvList] = React.useState<PvOption[]>([]);
  const [syncing, setSyncing] = React.useState(false);
  const [statusTab, setStatusTab] = React.useState("ALL");

  // Stock & Cost dialogs
  const [stockOpen, setStockOpen] = React.useState(false);
  const [activeProd, setActiveProd] = React.useState<ProductRow | null>(null);
  const [newStock, setNewStock] = React.useState("0");

  const [costOpen, setCostOpen] = React.useState(false);
  const [linkedKindId, setLinkedKindId] = React.useState("");
  const [localCostYuan, setLocalCostYuan] = React.useState("0");

  // Auto-bind queue dialog & state
  const { tasks: bindTasks, refresh: refreshBindQueue } = useBindQueueState();
  const [kamiGroups, setKamiGroups] = React.useState<Array<{ groupId: string; groupName: string }>>([]);
  const [kamiKinds, setKamiKinds] = React.useState<Array<{ kindId: string; kindName: string }>>([]);
  const [bindOpen, setBindOpen] = React.useState(false);
  const [bindProd, setBindProd] = React.useState<ProductRow | null>(null);
  const [bindMode, setBindMode] = React.useState<DeliveryMode>("nocard");
  const [bindTargetName, setBindTargetName] = React.useState("");
  const [bindTargetId, setBindTargetId] = React.useState("");
  const [bindTemplate, setBindTemplate] = React.useState("卡密单发");
  const [bindDeliveryMessage, setBindDeliveryMessage] = React.useState("");
  const [defaultDeliveryTemplate, setDefaultDeliveryTemplate] = React.useState("");
  const [bindSingleSend, setBindSingleSend] = React.useState(false);
  const [bindAutoPublish, setBindAutoPublish] = React.useState(true);
  const [bindSubmitting, setBindSubmitting] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<ProductRow | null>(null);

  // Full Create / Edit Dialog
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editorMode, setEditorMode] = React.useState<"create" | "edit">("create");
  const [editingProductId, setEditingProductId] = React.useState<string>("");
  const [saving, setSaving] = React.useState(false);
  const [loadingDetail, setLoadingDetail] = React.useState(false);

  const [fUserName, setFUserName] = React.useState("");
  const [fItemBizType, setFItemBizType] = React.useState("2");
  const [fSpBizType, setFSpBizType] = React.useState("25");
  const [fCatId, setFCatId] = React.useState("");
  const [fSelectedPv, setFSelectedPv] = React.useState<
    Array<{ property_id: string; property_name: string; value_id: string; value_name: string }>
  >([]);
  const [fTitle, setFTitle] = React.useState("");
  const [fContent, setFContent] = React.useState("");
  const [fPriceYuan, setFPriceYuan] = React.useState("9.90");
  const [fOriginalPriceYuan, setFOriginalPriceYuan] = React.useState("9.90");
  const [fExpressFeeYuan, setFExpressFeeYuan] = React.useState("0");
  const [fStock, setFStock] = React.useState("99");
  const [fOuterId, setFOuterId] = React.useState("");
  const [fStuffStatus, setFStuffStatus] = React.useState("0");
  const [fServiceSupport, setFServiceSupport] = React.useState("NONE");
  const [fSpecifyTime, setFSpecifyTime] = React.useState("");
  const [fImages, setFImages] = React.useState<string[]>([]);
  const [fWhiteImages, setFWhiteImages] = React.useState<string[]>([]);
  const [fRegion, setFRegion] = React.useState({
    province: 110000,
    city: 110100,
    district: 110101,
  });
  const [fSkus, setFSkus] = React.useState<SkuDraft[]>([]);

  // 批量选择与操作
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkRunning, setBulkRunning] = React.useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);

  // AI 一键出稿上架
  const [aiOpen, setAiOpen] = React.useState(false);
  const [aiSubmitting, setAiSubmitting] = React.useState(false);
  const [aiGenerating, setAiGenerating] = React.useState(false);
  const [aiUserName, setAiUserName] = React.useState("");
  const [aiCatId, setAiCatId] = React.useState("");
  const [aiRegion, setAiRegion] = React.useState({
    province: 110000,
    city: 110100,
    district: 110101,
  });
  const [aiImages, setAiImages] = React.useState<string[]>([]);
  const [aiTopic, setAiTopic] = React.useState("");
  const [aiNetdiskUrl, setAiNetdiskUrl] = React.useState("");
  const [aiNetdiskCode, setAiNetdiskCode] = React.useState("");
  const [aiPriceYuan, setAiPriceYuan] = React.useState("9.90");
  const [aiStock, setAiStock] = React.useState("99");
  const [aiTitle, setAiTitle] = React.useState("");
  const [aiContent, setAiContent] = React.useState("");
  const [aiDeliveryMessage, setAiDeliveryMessage] = React.useState("");

  const load = React.useCallback(async () => {
    setError(null);
    try {
      const [pRes, sRes, kRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/shops"),
        fetch("/api/kami"),
      ]);
      const pJson = await pRes.json();
      const sJson = await sRes.json();
      const kJson = await kRes.json();
      if (pJson.ok) setList(pJson.data.list || []);
      else setError(pJson.error || "商品列表加载失败");
      if (sJson.ok) {
        const shopList = sJson.data.list || [];
        setShops(shopList);
        if (shopList.length > 0) {
          if (!fUserName) setFUserName(shopList[0].userName);
          if (!aiUserName) setAiUserName(shopList[0].userName);
        }
      }
      if (kJson.ok) {
        setKamiGroups(kJson.data.groups || []);
        setKamiKinds(kJson.data.kinds || []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "商品数据加载失败，请稍后重试");
    }
  }, [fUserName, aiUserName]);

  React.useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok) setDefaultDeliveryTemplate(json.data.defaultDeliveryTemplate || "");
      })
      .catch(() => {});
  }, []);

  const bindTaskMap = React.useMemo(() => {
    return new Map(bindTasks.map((t) => [t.productId, t]));
  }, [bindTasks]);

  React.useEffect(() => {
    load();
  }, [load]);

  const aiTriggerRef = React.useRef(false);
  React.useEffect(() => {
    if (aiTriggerRef.current) return;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("ai") === "1") {
        aiTriggerRef.current = true;
        openAiDialog();
        const url = new URL(window.location.href);
        url.searchParams.delete("ai");
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shops.length]);

  const counts = React.useMemo(() => {
    let draft = 0;
    let onSale = 0;
    let offShelf = 0;
    let error = 0;
    for (const p of list) {
      const st = getProductDisplayStatus(p.productStatus, p.publishStatus, p.errorMsg);
      if (st.bucket === "DRAFT") draft++;
      else if (st.bucket === "ON_SALE") onSale++;
      else if (st.bucket === "OFF_SHELF") offShelf++;
      else if (st.bucket === "ERROR") error++;
    }
    return { all: list.length, draft, onSale, offShelf, error };
  }, [list]);

  const filteredList = React.useMemo(() => {
    if (statusTab === "ALL") return list;
    return list.filter(
      (p) => getProductDisplayStatus(p.productStatus, p.publishStatus, p.errorMsg).bucket === statusTab
    );
  }, [list, statusTab]);

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success(`已同步 ${json.data.synced} 条商品`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "同步失败");
    } finally {
      setSyncing(false);
    }
  }

  function openCreateEditor() {
    setEditorMode("create");
    setEditingProductId("");
    setFTitle("");
    setFContent("");
    setFPriceYuan("9.90");
    setFOriginalPriceYuan("9.90");
    setFExpressFeeYuan("0");
    setFStock("99");
    setFOuterId("");
    setFStuffStatus("0");
    setFServiceSupport("NONE");
    setFSpecifyTime("");
    setFImages([]);
    setFWhiteImages([]);
    setFSelectedPv([]);
    setFSkus([]);
    setPvList([]);
    setEditorOpen(true);
  }

  async function openEditEditor(prod: ProductRow) {
    setEditorMode("edit");
    setEditingProductId(prod.productId);
    setEditorOpen(true);
    setLoadingDetail(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "detail", product_id: Number(prod.productId) }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      const d = json.data;
      setFItemBizType(String(d.item_biz_type ?? 2));
      setFSpBizType(String(d.sp_biz_type ?? 25));
      setFCatId(String(d.channel_cat_id ?? ""));
      setFSelectedPv(Array.isArray(d.channel_pv) ? d.channel_pv : []);
      setFTitle(String(d.title ?? ""));
      setFPriceYuan(((Number(d.price) || 0) / 100).toFixed(2));
      setFOriginalPriceYuan(((Number(d.original_price ?? d.price) || 0) / 100).toFixed(2));
      setFExpressFeeYuan(((Number(d.express_fee) || 0) / 100).toFixed(2));
      setFStock(String(d.stock ?? 1));
      setFOuterId(String(d.outer_id ?? ""));
      setFStuffStatus(String(d.stuff_status ?? 0));
      setFSpecifyTime(
        d.specify_publish_time && Number(d.specify_publish_time) !== 0
          ? String(d.specify_publish_time)
          : ""
      );

      const ps = Array.isArray(d.publish_shop) && d.publish_shop.length > 0 ? d.publish_shop[0] : null;
      if (ps) {
        if (ps.user_name) setFUserName(String(ps.user_name));
        setFTitle(String(ps.title ?? d.title ?? ""));
        setFContent(String(ps.content ?? ""));
        setFImages(Array.isArray(ps.images) ? ps.images : []);
        setFWhiteImages(ps.white_images ? [String(ps.white_images)] : []);
        setFServiceSupport(ps.service_support ? String(ps.service_support) : "NONE");
        setFRegion({
          province: Number(ps.province || 110000),
          city: Number(ps.city || 110100),
          district: Number(ps.district || 110101),
        });
      }

      if (Array.isArray(d.sku_items)) {
        setFSkus(
          d.sku_items.map((s: { sku_id?: number; sku_text?: string; price?: number; stock?: number; outer_id?: string }) => ({
            sku_id: s.sku_id,
            sku_text: s.sku_text || "",
            priceYuan: ((Number(s.price) || 0) / 100).toFixed(2),
            stock: String(s.stock ?? 0),
            outer_id: s.outer_id || "",
          }))
        );
      } else {
        setFSkus([]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "加载商品详情失败");
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleLoadCategories() {
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "categories",
          item_biz_type: Number(fItemBizType),
          sp_biz_type: Number(fSpBizType),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      const cats = (json.data.list ?? []) as CategoryOption[];
      setCategories(cats);
      if (cats.length > 0 && !fCatId) setFCatId(cats[0].channel_cat_id);
      toast.success(`已拉取 ${cats.length} 个类目`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "拉取类目失败");
    }
  }

  async function handleLoadPvs() {
    if (!fCatId) return;
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pvs",
          item_biz_type: Number(fItemBizType),
          sp_biz_type: Number(fSpBizType),
          channel_cat_id: fCatId,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      setPvList((json.data.list ?? []) as PvOption[]);
      toast.success(`已拉取 ${(json.data.list ?? []).length} 项属性`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "拉取属性失败");
    }
  }

  async function handleSubmitEditor(e: React.FormEvent) {
    e.preventDefault();
    if (!fUserName || !fCatId) {
      toast.error("请选择店铺与商品类目");
      return;
    }
    if (fImages.length === 0) {
      toast.error("请至少上传 1 张商品图片");
      return;
    }

    const skuPayload = fSkus
      .filter((s) => s.sku_text.trim())
      .map((s) => ({
        ...(s.sku_id ? { sku_id: s.sku_id } : {}),
        sku_text: s.sku_text.trim(),
        price: Math.round((Number(s.priceYuan) || 0) * 100),
        stock: Number(s.stock) || 0,
        outer_id: s.outer_id.trim(),
      }));

    const payload = {
      action: editorMode,
      ...(editorMode === "edit" ? { product_id: Number(editingProductId) } : {}),
      item_biz_type: Number(fItemBizType),
      sp_biz_type: Number(fSpBizType),
      channel_cat_id: fCatId,
      ...(fSelectedPv.length > 0 ? { channel_pv: fSelectedPv } : {}),
      price: Math.round((Number(fPriceYuan) || 0) * 100),
      original_price: Math.round((Number(fOriginalPriceYuan) || Number(fPriceYuan) || 0) * 100),
      express_fee: Math.round((Number(fExpressFeeYuan) || 0) * 100),
      stock: Number(fStock) || 1,
      outer_id: fOuterId.trim(),
      stuff_status: Number(fStuffStatus),
      ...(fSpecifyTime.trim() ? { specify_publish_time: fSpecifyTime.trim() } : {}),
      publish_shop: [
        {
          user_name: fUserName,
          province: fRegion.province,
          city: fRegion.city,
          district: fRegion.district,
          title: fTitle,
          content: fContent,
          images: fImages,
          ...(fWhiteImages[0] ? { white_images: fWhiteImages[0] } : {}),
          ...(fServiceSupport && fServiceSupport !== "NONE"
            ? { service_support: fServiceSupport }
            : {}),
          status: 1,
        },
      ],
      ...(skuPayload.length > 0 ? { sku_items: skuPayload } : {}),
      notify_url: `${window.location.origin}/api/webhooks/goofish/product`,
    };

    setSaving(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success(editorMode === "create" ? `已创建：${json.data.product_id}` : "已提交更新");
      setEditorOpen(false);
      await handleSync();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish(prod: ProductRow) {
    try {
      let userNames: string[] = [];
      try {
        const parsed = JSON.parse(prod.publishShopJson || "[]") as Array<{ user_name?: string }>;
        userNames = parsed.map((p) => p.user_name || "").filter(Boolean);
      } catch {
        // ignore
      }
      if (userNames.length === 0 && shops.length > 0) {
        userNames = [shops[0].userName];
      }
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          product_id: Number(prod.productId),
          user_name: userNames,
          notify_url: `${window.location.origin}/api/webhooks/goofish/product`,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已发起上架");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "上架失败");
    }
  }

  async function handleDownShelf(productId: string) {
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "downShelf", product_id: Number(productId) }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已下架");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "下架失败");
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", product_id: Number(deleteTarget.productId) }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已删除");
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "删除失败");
    }
  }

  async function handleBulkDownShelf() {
    const targets = list.filter((p) => {
      if (!selectedIds.has(p.productId)) return false;
      const st = getProductDisplayStatus(p.productStatus, p.publishStatus, p.errorMsg);
      return st.bucket === "ON_SALE";
    });
    if (targets.length === 0) {
      toast.info("所选商品中暂无在售商品");
      return;
    }
    setBulkRunning(true);
    let success = 0;
    let failed = 0;
    try {
      for (const p of targets) {
        try {
          const res = await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "downShelf", product_id: Number(p.productId) }),
          });
          const json = await res.json();
          if (json.ok) success++;
          else failed++;
        } catch {
          failed++;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (failed === 0) toast.success(`已批量下架 ${success} 个商品`);
      else toast.warning(`批量下架完成：成功 ${success}，失败 ${failed}`);
      setSelectedIds(new Set());
      await load();
    } finally {
      setBulkRunning(false);
    }
  }

  async function handleBulkDelete() {
    const targets = list.filter((p) => {
      if (!selectedIds.has(p.productId)) return false;
      const st = getProductDisplayStatus(p.productStatus, p.publishStatus, p.errorMsg);
      return st.bucket !== "ON_SALE";
    });
    if (targets.length === 0) {
      toast.info("在售商品无法直接删除，请先下架");
      setBulkDeleteOpen(false);
      return;
    }
    setBulkRunning(true);
    let success = 0;
    let failed = 0;
    try {
      for (const p of targets) {
        try {
          const res = await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "delete", product_id: Number(p.productId) }),
          });
          const json = await res.json();
          if (json.ok) success++;
          else failed++;
        } catch {
          failed++;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (failed === 0) toast.success(`已批量删除 ${success} 个商品`);
      else toast.warning(`批量删除完成：成功 ${success}，失败 ${failed}`);
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      await load();
    } finally {
      setBulkRunning(false);
    }
  }

  async function handleEditStock(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProd) return;
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "editStock",
          product_id: Number(activeProd.productId),
          stock: Number(newStock),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("库存已更新");
      setStockOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "更新失败");
    }
  }

  async function handleSaveLink(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProd) return;
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "linkKami",
          product_id: activeProd.productId,
          linked_kind_id: linkedKindId.trim() || null,
          local_cost_fen: localCostYuan ? Math.round(Number(localCostYuan) * 100) : null,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已绑定");
      setCostOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存失败");
    }
  }

  function openAutoBindDialog(prod: ProductRow) {
    setBindProd(prod);
    const existingTask = bindTaskMap.get(prod.productId);
    const st = getProductDisplayStatus(prod.productStatus, prod.publishStatus, prod.errorMsg);
    if (existingTask) {
      const mode: DeliveryMode =
        existingTask.mode === "kind" || existingTask.mode === "group"
          ? existingTask.mode
          : "nocard";
      setBindMode(mode);
      setBindTargetId(existingTask.targetId || "");
      setBindTargetName(existingTask.targetName || "");
      setBindDeliveryMessage(existingTask.deliveryMessage || "");
      setBindTemplate(existingTask.templateName || "卡密单发");
      setBindSingleSend(Boolean(existingTask.singleSend));
      setBindAutoPublish(Boolean(existingTask.autoPublish));
    } else if (prod.deliveryMode === "nocard") {
      setBindMode("nocard");
      setBindTargetId("");
      setBindTargetName("");
      setBindDeliveryMessage(prod.deliveryMessage || defaultDeliveryTemplate);
      setBindTemplate("卡密单发");
      setBindSingleSend(false);
      setBindAutoPublish(st.bucket !== "ON_SALE");
    } else if (prod.linkedGroupId) {
      setBindMode("group");
      setBindTargetId(prod.linkedGroupId);
      const found = kamiGroups.find((g) => g.groupId === prod.linkedGroupId);
      setBindTargetName(found?.groupName || "");
      setBindDeliveryMessage("");
      setBindTemplate("卡密单发");
      setBindSingleSend(false);
      setBindAutoPublish(st.bucket !== "ON_SALE");
    } else if (prod.linkedKindId) {
      const foundKind = kamiKinds.find((k) => k.kindId === prod.linkedKindId);
      setBindMode("kind");
      setBindTargetId(prod.linkedKindId);
      setBindTargetName(foundKind?.kindName || "");
      setBindDeliveryMessage("");
      setBindTemplate("卡密单发");
      setBindSingleSend(false);
      setBindAutoPublish(st.bucket !== "ON_SALE");
    } else {
      setBindMode("group");
      setBindTargetId("");
      setBindTargetName("");
      setBindDeliveryMessage(defaultDeliveryTemplate);
      setBindTemplate("卡密单发");
      setBindSingleSend(false);
      setBindAutoPublish(st.bucket !== "ON_SALE");
    }
    setBindOpen(true);
  }

  async function handleEnqueueBind(e: React.FormEvent) {
    e.preventDefault();
    if (!bindProd) return;
    if (bindMode === "nocard" && !bindDeliveryMessage.trim()) {
      toast.error("请填写发货附言");
      return;
    }
    if (bindMode !== "nocard" && !bindTargetName.trim()) {
      toast.error("请选择或填写目标发卡组合 / 卡种名称");
      return;
    }
    setBindSubmitting(true);
    try {
      const res = await fetch("/api/bind-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enqueue",
          productId: bindProd.productId,
          productTitle: bindProd.title,
          mode: bindMode,
          ...(bindMode === "nocard"
            ? {
                deliveryMessage: bindDeliveryMessage.trim(),
                targetName: "无卡消息",
              }
            : {
                targetId: bindTargetId,
                targetName: bindTargetName.trim(),
              }),
          templateName: bindTemplate.trim() || "卡密单发",
          singleSend: bindSingleSend,
          autoPublish: bindAutoPublish,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已加入 Chrome 扩展自动绑定队列");
      setBindOpen(false);
      await refreshBindQueue(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加入队列失败");
    } finally {
      setBindSubmitting(false);
    }
  }

  function openAiDialog() {
    if (shops.length > 0 && !aiUserName) setAiUserName(shops[0].userName);
    if (categories.length === 0) {
      fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "categories",
          item_biz_type: Number(fItemBizType),
          sp_biz_type: Number(fSpBizType),
        }),
      })
        .then((r) => r.json())
        .then((json) => {
          if (!json.ok) return;
          const cats = (json.data.list ?? []) as CategoryOption[];
          setCategories(cats);
          if (cats.length > 0 && !aiCatId) setAiCatId(cats[0].channel_cat_id);
        })
        .catch(() => {});
    } else if (!aiCatId && categories.length > 0) {
      setAiCatId(categories[0].channel_cat_id);
    }
    setAiOpen(true);
  }

  async function handleGenerateListing() {
    if (!aiTopic.trim()) {
      toast.error("请填写商品主题 / 卖点");
      return;
    }
    setAiGenerating(true);
    try {
      const res = await fetch("/api/ai/generate-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: aiTopic.trim(),
          ...(aiNetdiskUrl.trim() ? { netdiskUrl: aiNetdiskUrl.trim() } : {}),
          ...(aiNetdiskCode.trim() ? { netdiskCode: aiNetdiskCode.trim() } : {}),
          ...(aiPriceYuan.trim() ? { priceYuan: Number(aiPriceYuan) } : {}),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      const data = json.data as {
        title: string;
        content: string;
        deliveryMessage: string;
        suggestedPriceYuan: number;
      };
      setAiTitle(data.title || "");
      setAiContent(data.content || "");
      setAiDeliveryMessage(data.deliveryMessage || "");
      if (data.suggestedPriceYuan) setAiPriceYuan(String(data.suggestedPriceYuan));
      toast.success("已生成，内容可直接编辑");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI 生成失败");
    } finally {
      setAiGenerating(false);
    }
  }

  async function handleAutoPublish() {
    if (!aiUserName || !aiCatId) {
      toast.error("请选择店铺与商品类目");
      return;
    }
    if (aiImages.length === 0) {
      toast.error("请至少上传 1 张封面图片");
      return;
    }
    if (!aiTitle.trim() || !aiContent.trim() || !aiDeliveryMessage.trim()) {
      toast.error("请先生成或填写标题、详情与发货附言");
      return;
    }
    setAiSubmitting(true);
    try {
      const res = await fetch("/api/products/auto-publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName: aiUserName,
          channelCatId: aiCatId,
          itemBizType: Number(fItemBizType),
          spBizType: Number(fSpBizType),
          province: aiRegion.province,
          city: aiRegion.city,
          district: aiRegion.district,
          title: aiTitle.trim(),
          content: aiContent.trim(),
          images: aiImages,
          priceYuan: Number(aiPriceYuan) || 0,
          stock: Number(aiStock) || 99,
          deliveryMode: "nocard",
          deliveryMessage: aiDeliveryMessage.trim(),
          targetName: "无卡消息",
          templateName: bindTemplate.trim() || "卡密单发",
          autoPublish: true,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("已建品并入队，等待扩展自动上架");
      setAiOpen(false);
      await load();
      await refreshBindQueue(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "一键上架失败");
    } finally {
      setAiSubmitting(false);
    }
  }

  const columns: ColumnDef<ProductRow>[] = [
    {
      accessorKey: "productId",
      header: "管家 ID",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-500">{row.original.productId}</span>
      ),
    },
    {
      accessorKey: "title",
      header: "商品标题",
      cell: ({ row }) => (
        <div className="max-w-[260px] space-y-0.5">
          <div className="truncate font-medium text-slate-900" title={row.original.title}>
            {row.original.title}
          </div>
          {row.original.errorMsg ? (
            <div className="truncate text-xs text-rose-600">{row.original.errorMsg}</div>
          ) : row.original.outerId ? (
            <div className="truncate font-mono text-[11px] text-slate-400">
              编码 {row.original.outerId}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: "status",
      header: "状态",
      cell: ({ row }) => {
        const meta = getProductDisplayStatus(
          row.original.productStatus,
          row.original.publishStatus,
          row.original.errorMsg
        );
        const toneMap: Record<string, StatusTone> = {
          ON_SALE: "success",
          DRAFT: "info",
          OFF_SHELF: "neutral",
          ERROR: "danger",
          OTHER: "neutral",
        };
        return (
          <StatusBadge tone={toneMap[meta.bucket] ?? "neutral"} dot>
            {meta.label}
          </StatusBadge>
        );
      },
    },
    {
      accessorKey: "priceFen",
      header: "售价",
      cell: ({ row }) => (
        <span className="font-medium text-slate-900 tabular-nums">
          {fenToYuan(row.original.priceFen)}
        </span>
      ),
    },
    {
      id: "deliveryMode",
      header: "发货方式",
      cell: ({ row }) => {
        const prod = row.original;
        const mode = prod.deliveryMode;
        const task = bindTaskMap.get(prod.productId);
        const meta = mode
          ? getDeliveryModeLabel(mode)
          : { label: "未配置", tone: "neutral" as StatusTone };
        const preview =
          mode === "nocard"
            ? prod.deliveryMessage || task?.deliveryMessage || ""
            : task?.targetName || prod.linkedKindId || "";
        return (
          <div className="max-w-[180px] space-y-1">
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            {preview && (
              <div className="truncate text-[11px] text-muted-foreground" title={preview}>
                {preview.replace(/\s+/g, " ").slice(0, 48)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "localCostFen",
      header: "本地成本",
      cell: ({ row }) => (
        <span className="tabular-nums text-slate-600">
          {row.original.localCostFen !== null ? fenToYuan(row.original.localCostFen) : "-"}
        </span>
      ),
    },
    {
      accessorKey: "stock",
      header: "库存",
      cell: ({ row }) => <span className="tabular-nums">{row.original.stock}</span>,
    },
    {
      accessorKey: "sold",
      header: "销量",
      cell: ({ row }) => <span className="tabular-nums">{row.original.sold}</span>,
    },
    {
      id: "bindStatus",
      header: "自动发货绑定",
      cell: ({ row }) => {
        const task = bindTaskMap.get(row.original.productId);
        if (!task) return <span className="text-xs text-muted-foreground">-</span>;
        const meta = BIND_STATUS_META[task.status] ?? {
          label: task.status,
          tone: "neutral" as StatusTone,
        };
        const isErr = task.status === "ERROR" || task.status === "NEED_LOGIN";
        const subText = isErr ? task.message || task.targetName : "";
        return (
          <div className="max-w-[200px] space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <StatusBadge tone={meta.tone} dot>
                {meta.label}
              </StatusBadge>
            </div>
            <div
              className={`truncate text-[11px] ${isErr ? "text-rose-600" : "text-muted-foreground"}`}
              title={isErr ? task.message || task.targetName : undefined}
            >
              {isErr ? subText : <BindTaskTarget task={task} />}
            </div>
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => {
        const st = getProductDisplayStatus(
          row.original.productStatus,
          row.original.publishStatus,
          row.original.errorMsg
        );
        return (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => openAutoBindDialog(row.original)}>
              <Zap className="mr-1 h-3.5 w-3.5 text-primary" />
              绑定发货
            </Button>
            {st.bucket === "ON_SALE" ? (
              <Button
                size="sm"
                variant="ghost"
                title="下架商品"
                onClick={() => handleDownShelf(row.original.productId)}
              >
                <ArrowDown className="h-3.5 w-3.5 text-slate-600" />
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                title="上架商品"
                onClick={() => handlePublish(row.original)}
              >
                <ArrowUp className="h-3.5 w-3.5 text-emerald-600" />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button size="icon-sm" variant="ghost" aria-label="更多操作" />}
              >
                <MoreHorizontal className="h-4 w-4 text-slate-500" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem onClick={() => openEditEditor(row.original)}>
                  <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  编辑详情
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setActiveProd(row.original);
                    setNewStock(String(row.original.stock));
                    setStockOpen(true);
                  }}
                >
                  修改库存
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setActiveProd(row.original);
                    setLinkedKindId(row.original.linkedKindId || "");
                    setLocalCostYuan(
                      row.original.localCostFen !== null
                        ? (row.original.localCostFen / 100).toFixed(2)
                        : "0"
                    );
                    setCostOpen(true);
                  }}
                >
                  <Link2 className="mr-1.5 h-3.5 w-3.5" />
                  成本与卡种
                </DropdownMenuItem>
                {st.bucket !== "ON_SALE" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDeleteTarget(row.original)}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      删除商品
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const selectedCount = selectedIds.size;

  return (
    <div className="space-y-5">
      <PageHeader
        title="商品管理"
        description="支持 AI 一键出稿、无卡网盘自动发货绑定与批量上下架清理"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "同步中..." : "全量同步商品"}
            </Button>
            <Button variant="outline" size="sm" onClick={openCreateEditor}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              创建商品
            </Button>
            <Button size="sm" onClick={() => openAiDialog()}>
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              AI 一键出稿上架
            </Button>
          </>
        }
      />

      <Tabs value={statusTab} onValueChange={setStatusTab}>
        <TabsList>
          <TabsTrigger value="ALL">全部 ({counts.all})</TabsTrigger>
          <TabsTrigger value="DRAFT">待发布/草稿 ({counts.draft})</TabsTrigger>
          <TabsTrigger value="ON_SALE">销售中 ({counts.onSale})</TabsTrigger>
          <TabsTrigger value="OFF_SHELF">已下架/售罄 ({counts.offShelf})</TabsTrigger>
          <TabsTrigger value="ERROR">异常 ({counts.error})</TabsTrigger>
        </TabsList>
      </Tabs>

      <ExtBindStatus mode="compact" onQueueChanged={load} />

      <DataTable
        columns={columns}
        data={filteredList}
        searchKeys={["title", "productId", "outerId"]}
        searchPlaceholder="搜索商品标题 / 管家 ID / 商家编码..."
        error={error}
        selectable
        getRowId={(r) => r.productId}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        toolbarExtra={
          selectedCount > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50/70 px-2.5 py-1 text-xs">
              <span className="font-medium text-cyan-900 tabular-nums">
                已选 {selectedCount} 项
              </span>
              <Button
                size="xs"
                variant="outline"
                className="bg-white"
                disabled={bulkRunning}
                onClick={handleBulkDownShelf}
              >
                <ArrowDown className="mr-1 h-3 w-3" />
                批量下架
              </Button>
              <Button
                size="xs"
                variant="destructive"
                disabled={bulkRunning}
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="mr-1 h-3 w-3" />
                批量删除（非在售）
              </Button>
              <Button
                size="xs"
                variant="ghost"
                disabled={bulkRunning}
                onClick={() => setSelectedIds(new Set())}
              >
                取消
              </Button>
            </div>
          ) : null
        }
      />

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-5xl w-[95vw] max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <span>{editorMode === "create" ? "创建商品" : "编辑商品"}</span>
              {editorMode === "edit" && (
                <Badge variant="outline" className="font-mono text-xs">
                  {editingProductId}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {loadingDetail ? (
            <div className="p-10 text-center text-sm text-muted-foreground">加载中...</div>
          ) : (
            <form onSubmit={handleSubmitEditor} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* 左列：基础详情、图片、多规格 */}
                  <div className="lg:col-span-7 space-y-5">
                    <div className="rounded-xl border bg-card p-4 space-y-4">
                      <div className="text-sm font-medium">基础信息</div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>发布店铺</Label>
                          <Select value={fUserName} onValueChange={(v) => setFUserName(v ?? "")}>
                            <SelectTrigger>
                              <SelectValue placeholder="选择店铺" />
                            </SelectTrigger>
                            <SelectContent>
                              {shops.map((s) => (
                                <SelectItem key={s.authorizeId} value={s.userName}>
                                  {s.shopName || s.userName} ({s.userName})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>商家编码</Label>
                          <Input value={fOuterId} onChange={(e) => setFOuterId(e.target.value)} />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label>商品标题</Label>
                        <Input
                          value={fTitle}
                          onChange={(e) => setFTitle(e.target.value)}
                          maxLength={60}
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>商品描述</Label>
                        <Textarea
                          rows={7}
                          value={fContent}
                          onChange={(e) => setFContent(e.target.value)}
                          minLength={5}
                          required
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-4 space-y-4">
                      <div className="text-sm font-medium">商品图片</div>
                      <ImageUploader value={fImages} onChange={setFImages} multiple />
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">白底图</Label>
                        <ImageUploader value={fWhiteImages} onChange={setFWhiteImages} multiple={false} />
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">多规格 SKU ({fSkus.length})</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setFSkus((prev) => [
                              ...prev,
                              { sku_text: "", priceYuan: fPriceYuan, stock: "10", outer_id: "" },
                            ])
                          }
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          添加规格
                        </Button>
                      </div>

                      {fSkus.length > 0 && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-12 gap-2 px-1 text-xs text-muted-foreground">
                            <div className="col-span-5">规格名称</div>
                            <div className="col-span-2">售价(元)</div>
                            <div className="col-span-2">库存</div>
                            <div className="col-span-2">编码</div>
                            <div className="col-span-1" />
                          </div>
                          {fSkus.map((sku, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                              <Input
                                className="col-span-5 h-8 text-xs"
                                placeholder="规格:值"
                                value={sku.sku_text}
                                onChange={(e) =>
                                  setFSkus((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, sku_text: e.target.value } : item
                                    )
                                  )
                                }
                              />
                              <Input
                                className="col-span-2 h-8 text-xs"
                                type="number"
                                step="0.01"
                                value={sku.priceYuan}
                                onChange={(e) =>
                                  setFSkus((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, priceYuan: e.target.value } : item
                                    )
                                  )
                                }
                              />
                              <Input
                                className="col-span-2 h-8 text-xs"
                                type="number"
                                value={sku.stock}
                                onChange={(e) =>
                                  setFSkus((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, stock: e.target.value } : item
                                    )
                                  )
                                }
                              />
                              <Input
                                className="col-span-2 h-8 text-xs"
                                value={sku.outer_id}
                                onChange={(e) =>
                                  setFSkus((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, outer_id: e.target.value } : item
                                    )
                                  )
                                }
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="col-span-1 h-8 px-1 text-destructive"
                                onClick={() => setFSkus((prev) => prev.filter((_, i) => i !== idx))}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 右列：类目属性、价格库存、发货地 */}
                  <div className="lg:col-span-5 space-y-5">
                    <div className="rounded-xl border bg-card p-4 space-y-4">
                      <div className="text-sm font-medium">类目与属性</div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>商品类型</Label>
                          <Select value={fItemBizType} onValueChange={(v) => setFItemBizType(v ?? "2")}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {ITEM_BIZ_TYPE_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>行业类型</Label>
                          <Select value={fSpBizType} onValueChange={(v) => setFSpBizType(v ?? "25")}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SP_BIZ_TYPE_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>商品类目</Label>
                          <div className="flex gap-1.5">
                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={handleLoadCategories}>
                              拉取类目
                            </Button>
                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={handleLoadPvs}>
                              拉取属性
                            </Button>
                          </div>
                        </div>
                        {categories.length > 0 ? (
                          <Select value={fCatId} onValueChange={(v) => setFCatId(v ?? "")}>
                            <SelectTrigger>
                              <SelectValue placeholder="选择类目" />
                            </SelectTrigger>
                            <SelectContent>
                              {categories.map((c) => (
                                <SelectItem key={c.channel_cat_id} value={c.channel_cat_id}>
                                  {c.channel_cat_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input value={fCatId} onChange={(e) => setFCatId(e.target.value)} required />
                        )}
                      </div>

                      {pvList.length > 0 && (
                        <div className="grid grid-cols-2 gap-2.5 border-t pt-3">
                          {pvList.slice(0, 8).map((pv) => {
                            const current = fSelectedPv.find((x) => x.property_id === pv.property_id);
                            return (
                              <div key={pv.property_id} className="space-y-1">
                                <Label className="text-xs">{pv.property_name}</Label>
                                <Select
                                  value={current?.value_id || ""}
                                  onValueChange={(valId) => {
                                    const foundVal = pv.values?.find((v) => v.value_id === valId);
                                    if (!foundVal) return;
                                    setFSelectedPv((prev) => [
                                      ...prev.filter((x) => x.property_id !== pv.property_id),
                                      {
                                        property_id: pv.property_id,
                                        property_name: pv.property_name,
                                        value_id: foundVal.value_id,
                                        value_name: foundVal.value_name,
                                      },
                                    ]);
                                  }}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue placeholder="选择" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {(pv.values ?? []).map((v) => (
                                      <SelectItem key={v.value_id} value={v.value_id}>
                                        {v.value_name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border bg-card p-4 space-y-4">
                      <div className="text-sm font-medium">定价与设置</div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>售价（元）</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={fPriceYuan}
                            onChange={(e) => setFPriceYuan(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>原价（元）</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={fOriginalPriceYuan}
                            onChange={(e) => setFOriginalPriceYuan(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>运费（元）</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={fExpressFeeYuan}
                            onChange={(e) => setFExpressFeeYuan(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>总库存</Label>
                          <Input
                            type="number"
                            min={1}
                            value={fStock}
                            onChange={(e) => setFStock(e.target.value)}
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>成色</Label>
                          <Select value={fStuffStatus} onValueChange={(v) => setFStuffStatus(v ?? "0")}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STUFF_STATUS_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>服务项</Label>
                          <Select value={fServiceSupport} onValueChange={(v) => setFServiceSupport(v ?? "NONE")}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SERVICE_SUPPORT_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>
                                  {o.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label>定时上架</Label>
                        <Input
                          value={fSpecifyTime}
                          onChange={(e) => setFSpecifyTime(e.target.value)}
                          placeholder="YYYY-MM-DD HH:mm:ss"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border bg-card p-4 space-y-3">
                      <div className="text-sm font-medium">发货地区</div>
                      <RegionSelector
                        province={fRegion.province}
                        city={fRegion.city}
                        district={fRegion.district}
                        onChange={setFRegion}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <DialogFooter className="px-6 py-3.5 border-t bg-muted/30 shrink-0">
                <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                  取消
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "提交中..." : "保存"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={stockOpen} onOpenChange={setStockOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>修改库存：{activeProd?.title}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditStock} className="space-y-4">
            <div className="space-y-1.5">
              <Label>新库存</Label>
              <Input
                type="number"
                min={0}
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="submit">保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={costOpen} onOpenChange={setCostOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>绑定成本与卡种</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveLink} className="space-y-4">
            <div className="space-y-1.5">
              <Label>卡种 ID</Label>
              <Input value={linkedKindId} onChange={(e) => setLinkedKindId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>单件固定成本（元）</Label>
              <Input
                type="number"
                step="0.01"
                value={localCostYuan}
                onChange={(e) => setLocalCostYuan(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="submit">保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={aiOpen} onOpenChange={setAiOpen}>
        <DialogContent className="sm:max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              AI 一键出稿上架
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>店铺</Label>
                <Select value={aiUserName} onValueChange={(v) => setAiUserName(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="选择店铺" />
                  </SelectTrigger>
                  <SelectContent>
                    {shops.map((s) => (
                      <SelectItem key={s.authorizeId} value={s.userName}>
                        {s.shopName || s.userName} ({s.userName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>类目</Label>
                <Select value={aiCatId} onValueChange={(v) => setAiCatId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="选择类目" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.channel_cat_id} value={c.channel_cat_id}>
                        {c.channel_cat_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>发货地区</Label>
              <RegionSelector
                province={aiRegion.province}
                city={aiRegion.city}
                district={aiRegion.district}
                onChange={setAiRegion}
              />
            </div>

            <div className="space-y-1.5">
              <Label>封面图片</Label>
              <ImageUploader value={aiImages} onChange={setAiImages} multiple />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>商品主题 / 卖点</Label>
                <Textarea
                  rows={3}
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="例如：网盘会员年卡，稳定秒发，售后包换"
                />
              </div>
              <div className="grid content-start gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>网盘链接</Label>
                  <Input
                    value={aiNetdiskUrl}
                    onChange={(e) => setAiNetdiskUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>提取码</Label>
                  <Input
                    value={aiNetdiskCode}
                    onChange={(e) => setAiNetdiskCode(e.target.value)}
                    placeholder="abcd"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>售价（元）</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={aiPriceYuan}
                    onChange={(e) => setAiPriceYuan(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>库存</Label>
                  <Input
                    type="number"
                    min={1}
                    value={aiStock}
                    onChange={(e) => setAiStock(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleGenerateListing}
              disabled={aiGenerating}
            >
              <Sparkles className="mr-1.5 h-4 w-4" />
              {aiGenerating ? "生成中..." : "✨ AI 生成标题/详情/发货消息"}
            </Button>

            <div className="space-y-1.5">
              <Label>标题</Label>
              <Input
                maxLength={60}
                value={aiTitle}
                onChange={(e) => setAiTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>商品描述</Label>
              <Textarea
                rows={5}
                value={aiContent}
                onChange={(e) => setAiContent(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>发货附言</Label>
              <Textarea
                rows={5}
                maxLength={800}
                value={aiDeliveryMessage}
                onChange={(e) => setAiDeliveryMessage(e.target.value)}
              />
              <div className="text-right text-[11px] text-muted-foreground">
                {aiDeliveryMessage.length} / 800
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setAiOpen(false)}>
              取消
            </Button>
            <Button type="button" onClick={handleAutoPublish} disabled={aiSubmitting}>
              {aiSubmitting ? "提交中..." : "一键建品并入队自动配置上架"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bindOpen} onOpenChange={setBindOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>自动发货绑定队列</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEnqueueBind} className="space-y-4">
            <div className="text-xs text-muted-foreground">
              商品：{bindProd?.title}（<span className="font-mono">{bindProd?.productId}</span>）
            </div>
            <div className="space-y-1.5">
              <Label>内容方式</Label>
              <Select
                value={bindMode}
                onValueChange={(v) => {
                  const next: DeliveryMode =
                    v === "kind" || v === "group" ? v : "nocard";
                  setBindMode(next);
                  setBindTargetId("");
                  setBindTargetName("");
                  if (next === "nocard" && !bindDeliveryMessage) {
                    setBindDeliveryMessage(defaultDeliveryTemplate);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue>{DELIVERY_MODE_LABELS[bindMode]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="nocard">无卡消息发货（直接发网盘链接）</SelectItem>
                  <SelectItem value="group">发卡组合（推荐）</SelectItem>
                  <SelectItem value="kind">单卡种</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {bindMode === "nocard" ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>发货附言</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => setBindDeliveryMessage(defaultDeliveryTemplate)}
                  >
                    套用默认模板
                  </Button>
                </div>
                <Textarea
                  rows={6}
                  maxLength={800}
                  value={bindDeliveryMessage}
                  onChange={(e) => setBindDeliveryMessage(e.target.value)}
                  placeholder="网盘链接 + 提取码 + 买家使用说明"
                  required
                />
                <div className="text-right text-[11px] text-muted-foreground">
                  {bindDeliveryMessage.length} / 800
                </div>
              </div>
            ) : (
              <>
            <div className="space-y-1.5">
              <Label>{bindMode === "group" ? "选择已同步发卡组合" : "选择已同步卡种"}</Label>
              <Select
                value={bindTargetId || "__manual__"}
                onValueChange={(val) => {
                  if (!val || val === "__manual__") {
                    setBindTargetId("");
                    return;
                  }
                  setBindTargetId(val);
                  if (bindMode === "group") {
                    const g = kamiGroups.find((x) => x.groupId === val);
                    if (g) setBindTargetName(g.groupName);
                  } else {
                    const k = kamiKinds.find((x) => x.kindId === val);
                    if (k) setBindTargetName(k.kindName);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="请选择（或下方手填精确名称）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__manual__">-- 手动输入名称 --</SelectItem>
                  {bindMode === "group"
                    ? kamiGroups.map((g) => (
                        <SelectItem key={g.groupId} value={g.groupId}>
                          {g.groupName}
                        </SelectItem>
                      ))
                    : kamiKinds.map((k) => (
                        <SelectItem key={k.kindId} value={k.kindId}>
                          {k.kindName}
                        </SelectItem>
                      ))}
                </SelectContent>
              </Select>
              <Input
                value={bindTargetName}
                onChange={(e) => setBindTargetName(e.target.value)}
                placeholder={bindMode === "group" ? "输入精确发卡组合名称" : "输入精确卡种名称"}
                required
              />
            </div>
              </>
            )}
            {bindMode !== "nocard" && (
            <div className="space-y-1.5">
              <Label>内容模板名称</Label>
              <Input
                value={bindTemplate}
                onChange={(e) => setBindTemplate(e.target.value)}
                placeholder="卡密单发"
              />
            </div>
            )}
            <div className="space-y-2 pt-1">
              {bindMode !== "nocard" && (
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={bindSingleSend}
                  onCheckedChange={(c) => setBindSingleSend(Boolean(c))}
                />
                同时勾选「卡密单发」（独立消息再发一次卡密）
              </label>
              )}
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={bindAutoPublish}
                  onCheckedChange={(c) => setBindAutoPublish(Boolean(c))}
                />
                网页绑定成功后自动调 OpenAPI 上架商品
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBindOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={bindSubmitting}>
                {bindSubmitting ? "提交中..." : "加入自动绑定队列"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除商品？</AlertDialogTitle>
            <AlertDialogDescription>{deleteTarget?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认批量删除选中商品？</AlertDialogTitle>
            <AlertDialogDescription>
              将调用闲管家开放平台接口永久删除所选非在售商品（当前共选中 {selectedCount} 项），此操作不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkRunning}>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDelete} disabled={bulkRunning}>
              {bulkRunning ? "删除中..." : "确认批量删除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
