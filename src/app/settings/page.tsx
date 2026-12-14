"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ExtBindStatus, useBindQueueState } from "@/components/ext-bind-status";
import { toast } from "sonner";
import { Copy, PlugZap, Save, ShieldAlert, ShieldCheck } from "lucide-react";

const emptySubscribe = () => () => {};

type SettingsTab = "connection" | "ai" | "extension";

export default function SettingsPage() {
  const [activeTab, setActiveTab] = React.useState<SettingsTab>("connection");
  const bindState = useBindQueueState();

  const [appKey, setAppKey] = React.useState("");
  const [appSecret, setAppSecret] = React.useState("");
  const [maskedSecret, setMaskedSecret] = React.useState("");
  const [sellerId, setSellerId] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("https://open.goofish.pro");
  const [imgbedUrl, setImgbedUrl] = React.useState("");
  const [imgbedAuthCode, setImgbedAuthCode] = React.useState("");
  const [hasImgbedAuth, setHasImgbedAuth] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const [aiApiBase, setAiApiBase] = React.useState("");
  const [aiApiKey, setAiApiKey] = React.useState("");
  const [aiApiKeyMasked, setAiApiKeyMasked] = React.useState("");
  const [aiModel, setAiModel] = React.useState("");
  const [defaultDeliveryTemplate, setDefaultDeliveryTemplate] = React.useState("");
  const [authEnabled, setAuthEnabled] = React.useState(true);
  const [aiTesting, setAiTesting] = React.useState(false);

  const origin = React.useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => ""
  );

  React.useEffect(() => {
    const syncFromUrl = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "ai" || tab === "extension" || tab === "connection") {
        setActiveTab(tab);
      }
    };
    const onCustomTab = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === "ai" || detail === "extension" || detail === "connection") {
        setActiveTab(detail);
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    window.addEventListener("erp:settings-tab", onCustomTab);
    return () => {
      window.removeEventListener("popstate", syncFromUrl);
      window.removeEventListener("erp:settings-tab", onCustomTab);
    };
  }, []);

  React.useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((res) => {
        if (res.ok) {
          setAppKey(res.data.appKey || "");
          setMaskedSecret(res.data.appSecretMasked || "");
          setSellerId(res.data.sellerId || "");
          setBaseUrl(res.data.baseUrl || "https://open.goofish.pro");
          setImgbedUrl(res.data.imgbedUrl || "");
          setHasImgbedAuth(Boolean(res.data.hasImgbedAuth));
          setAiApiBase(res.data.aiApiBase || "");
          setAiApiKeyMasked(res.data.aiApiKeyMasked || "");
          setAiModel(res.data.aiModel || "");
          setDefaultDeliveryTemplate(res.data.defaultDeliveryTemplate || "");
          setAuthEnabled(Boolean(res.data.authEnabled));
        }
      });
  }, []);

  function handleTabChange(val: string | null) {
    const next: SettingsTab =
      val === "ai" || val === "extension" ? val : "connection";
    setActiveTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "connection") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }

  async function saveAllConfig(e?: React.FormEvent) {
    e?.preventDefault();
    if (!appKey.trim() || (!appSecret.trim() && !maskedSecret)) {
      toast.error("请填写 AppKey 与 AppSecret");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appKey,
          appSecret,
          sellerId,
          baseUrl,
          imgbedUrl,
          imgbedAuthCode,
          aiApiBase,
          aiApiKey,
          aiModel,
          defaultDeliveryTemplate,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("配置已保存");
      if (appSecret) {
        setMaskedSecret(`${appSecret.slice(0, 4)}****${appSecret.slice(-4)}`);
        setAppSecret("");
      }
      if (imgbedAuthCode) {
        setHasImgbedAuth(true);
        setImgbedAuthCode("");
      }
      if (aiApiKey) {
        setAiApiKeyMasked(`${aiApiKey.slice(0, 4)}****${aiApiKey.slice(-4)}`);
        setAiApiKey("");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(appKey && appSecret ? { appKey, appSecret, sellerId, baseUrl } : {}),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success(`连通成功：${json.data.shopCount} 个店铺`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "连通失败");
    } finally {
      setTesting(false);
    }
  }

  async function handleTestAi() {
    setAiTesting(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "ai",
          ...(aiApiBase ? { aiApiBase } : {}),
          ...(aiApiKey ? { aiApiKey } : {}),
          ...(aiModel ? { aiModel } : {}),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      toast.success("AI 接口连通正常");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI 连通失败");
    } finally {
      setAiTesting(false);
    }
  }

  async function handleCopyUrl(value: string, label: string) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    toast.success(`已复制${label}`);
  }

  function insertPlaceholder(token: string) {
    setDefaultDeliveryTemplate((prev) => {
      if (prev.includes(token)) return prev;
      return prev ? `${prev}\n${token}` : token;
    });
  }

  const productWebhook = origin ? `${origin}/api/webhooks/goofish/product` : "";
  const orderWebhook = origin ? `${origin}/api/webhooks/goofish/order` : "";

  const extPendingOrError = bindState.tasks.filter(
    (t) => t.status !== "DONE"
  ).length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title="系统设置"
        description="按业务域集中管理接口凭证、AI 发品模板与浏览器自动配置助手"
      />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-5">
        <div className="border-b border-border/80">
          <TabsList variant="line" className="h-10 gap-6 p-0">
            <TabsTrigger value="connection" className="px-1 pb-2.5 text-sm">
              基础连接
            </TabsTrigger>
            <TabsTrigger value="ai" className="px-1 pb-2.5 text-sm">
              AI 与发货模板
            </TabsTrigger>
            <TabsTrigger value="extension" className="px-1 pb-2.5 text-sm">
              <span className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    bindState.heartbeat.online
                      ? bindState.heartbeat.loggedIn === false
                        ? "bg-rose-500"
                        : "bg-emerald-500"
                      : "bg-slate-300"
                  }`}
                />
                浏览器助手
                {extPendingOrError > 0 && (
                  <span className="rounded-full bg-cyan-50 px-1.5 py-0.5 text-[11px] font-medium text-cyan-800 border border-cyan-200/80 tabular-nums">
                    {extPendingOrError}
                  </span>
                )}
              </span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: 基础连接 */}
        <TabsContent value="connection" className="mt-0">
          <form
            onSubmit={saveAllConfig}
            className="rounded-xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
          >
            <div className="divide-y divide-border/70">
              {/* Row 1: 闲管家开放平台 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12">
                <div className="lg:col-span-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">闲管家开放平台</h3>
                    <StatusBadge tone={maskedSecret ? "success" : "warning"} dot>
                      {maskedSecret ? "已配置" : "待填写"}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    用于官方建品、上下架同步与订单/退款拉取。
                  </p>
                </div>
                <div className="lg:col-span-8 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="appKey" className="text-xs text-slate-600">
                        AppKey
                      </Label>
                      <Input
                        id="appKey"
                        className="h-9 font-mono text-xs"
                        value={appKey}
                        onChange={(e) => setAppKey(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="appSecret" className="text-xs text-slate-600">
                        AppSecret{" "}
                        {maskedSecret && (
                          <span className="text-muted-foreground">({maskedSecret})</span>
                        )}
                      </Label>
                      <Input
                        id="appSecret"
                        type="password"
                        className="h-9 font-mono text-xs"
                        placeholder={maskedSecret ? "留空保持原密钥" : "输入 AppSecret"}
                        value={appSecret}
                        onChange={(e) => setAppSecret(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="sellerId" className="text-xs text-slate-600">
                        seller_id（商户编号）
                      </Label>
                      <Input
                        id="sellerId"
                        className="h-9 font-mono text-xs"
                        value={sellerId}
                        onChange={(e) => setSellerId(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="baseUrl" className="text-xs text-slate-600">
                        开放平台接口域名
                      </Label>
                      <Input
                        id="baseUrl"
                        className="h-9 font-mono text-xs"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleTest}
                      disabled={testing}
                    >
                      <PlugZap className="mr-1.5 h-3.5 w-3.5" />
                      {testing ? "测试中..." : "测试闲管家连通"}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Row 2: 商品主图图床 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12">
                <div className="lg:col-span-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">商品主图图床</h3>
                    <StatusBadge tone={hasImgbedAuth ? "success" : "warning"} dot>
                      {hasImgbedAuth ? "已配置" : "未授权"}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    用于将本地上传的商品封面图转为闲管家可读取的公网图片链接。
                  </p>
                </div>
                <div className="lg:col-span-8 grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="imgbedUrl" className="text-xs text-slate-600">
                      图床域名
                    </Label>
                    <Input
                      id="imgbedUrl"
                      className="h-9 font-mono text-xs"
                      value={imgbedUrl}
                      onChange={(e) => setImgbedUrl(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="imgbedAuthCode" className="text-xs text-slate-600">
                      上传认证码 (authCode)
                    </Label>
                    <Input
                      id="imgbedAuthCode"
                      type="password"
                      className="h-9 font-mono text-xs"
                      placeholder={hasImgbedAuth ? "留空保持原认证码" : "输入认证码"}
                      value={imgbedAuthCode}
                      onChange={(e) => setImgbedAuthCode(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Webhook 推送回调 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12">
                <div className="lg:col-span-4 space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900">Webhook 推送回调</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    复制并填入闲管家开放平台开发者设置，用于接收商品与订单实时事件。
                  </p>
                </div>
                <div className="lg:col-span-8 grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-600">商品状态变更推送</Label>
                    <div className="flex gap-1.5">
                      <Input
                        readOnly
                        value={productWebhook}
                        className="h-9 bg-slate-50/70 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-9 w-9 shrink-0"
                        title="复制商品回调地址"
                        onClick={() => handleCopyUrl(productWebhook, "商品回调地址")}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-600">订单与自动发货推送</Label>
                    <div className="flex gap-1.5">
                      <Input
                        readOnly
                        value={orderWebhook}
                        className="h-9 bg-slate-50/70 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        className="h-9 w-9 shrink-0"
                        title="复制订单回调地址"
                        onClick={() => handleCopyUrl(orderWebhook, "订单回调地址")}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 4: 后台访问保护 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12 items-center">
                <div className="lg:col-span-4 space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900">后台访问保护</h3>
                  <p className="text-xs text-muted-foreground">通过服务端环境变量控制登录鉴权。</p>
                </div>
                <div className="lg:col-span-8">
                  {authEnabled ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-700">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>已开启管理员密码登录保护。</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-amber-800">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        当前局域网免密运行；如需对外暴露，请在服务器{" "}
                        <code className="font-mono text-slate-800">.env</code> 配置{" "}
                        <code className="font-mono text-slate-800">ERP_ADMIN_PASSWORD</code> 并重启容器。
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border/70 bg-slate-50/70 px-6 py-3.5">
              <Button type="submit" size="sm" disabled={saving}>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {saving ? "保存中..." : "保存更改"}
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* Tab 2: AI 与发货模板 */}
        <TabsContent value="ai" className="mt-0">
          <form
            onSubmit={saveAllConfig}
            className="rounded-xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
          >
            <div className="divide-y divide-border/70">
              {/* Row 1: AI 出稿模型 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12">
                <div className="lg:col-span-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">AI 出稿模型</h3>
                    <StatusBadge tone={aiApiKeyMasked ? "success" : "warning"} dot>
                      {aiApiKeyMasked ? "已就绪" : "待配置"}
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    支持任何 OpenAI 兼容接口（如 DeepSeek、New-API、硅基流动等），用于生成标题、详情与发货消息。
                  </p>
                </div>
                <div className="lg:col-span-8 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="aiApiBase" className="text-xs text-slate-600">
                        OpenAI 兼容接口地址
                      </Label>
                      <Input
                        id="aiApiBase"
                        className="h-9 font-mono text-xs"
                        value={aiApiBase}
                        onChange={(e) => setAiApiBase(e.target.value)}
                        placeholder="https://api.openai.com/v1"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="aiApiKey" className="text-xs text-slate-600">
                        API Key{" "}
                        {aiApiKeyMasked && (
                          <span className="text-muted-foreground">({aiApiKeyMasked})</span>
                        )}
                      </Label>
                      <Input
                        id="aiApiKey"
                        type="password"
                        autoComplete="off"
                        className="h-9 font-mono text-xs"
                        placeholder={aiApiKeyMasked ? "留空保持原密钥" : "sk-..."}
                        value={aiApiKey}
                        onChange={(e) => setAiApiKey(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="aiModel" className="text-xs text-slate-600">
                        模型名称
                      </Label>
                      <Input
                        id="aiModel"
                        className="h-9 font-mono text-xs"
                        value={aiModel}
                        onChange={(e) => setAiModel(e.target.value)}
                        placeholder="deepseek-chat / gpt-4o-mini"
                      />
                    </div>
                  </div>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleTestAi}
                      disabled={aiTesting}
                    >
                      <PlugZap className="mr-1.5 h-3.5 w-3.5" />
                      {aiTesting ? "测试中..." : "测试 AI 连通"}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Row 2: 默认无卡发货附言模板 */}
              <div className="grid gap-4 p-6 lg:grid-cols-12">
                <div className="lg:col-span-4 space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-900">默认无卡发货附言</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    买家付款后闲鱼自动发出的网盘提货话术。可在「配置发货」或「AI 出稿」中一键套用。
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => insertPlaceholder("{{netdiskUrl}}")}
                    >
                      + 插入网盘链接
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => insertPlaceholder("{{netdiskCode}}")}
                    >
                      + 插入提取码
                    </Button>
                  </div>
                </div>
                <div className="lg:col-span-8 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="defaultDeliveryTemplate" className="text-xs text-slate-600">
                      附言内容（上限 800 字）
                    </Label>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {defaultDeliveryTemplate.length} / 800
                    </span>
                  </div>
                  <Textarea
                    id="defaultDeliveryTemplate"
                    rows={6}
                    maxLength={800}
                    className="min-h-[140px] resize-y text-sm leading-relaxed"
                    value={defaultDeliveryTemplate}
                    onChange={(e) => setDefaultDeliveryTemplate(e.target.value)}
                    placeholder="亲，感谢拍下！以下是您的网盘资源链接：&#10;网盘链接：{{netdiskUrl}}&#10;提取码：{{netdiskCode}}&#10;请及时转存保存，如有使用问题请随时留言！"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-border/70 bg-slate-50/70 px-6 py-3.5">
              <Button type="submit" size="sm" disabled={saving}>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {saving ? "保存中..." : "保存更改"}
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* Tab 3: 浏览器助手 */}
        <TabsContent value="extension" className="mt-0">
          <ExtBindStatus mode="full" externalState={bindState} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
