"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/status-badge";
import { ExtBindStatus } from "@/components/ext-bind-status";
import { toast } from "sonner";
import { Copy, PlugZap, Save } from "lucide-react";

const emptySubscribe = () => () => {};

export default function SettingsPage() {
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

  return (
    <form onSubmit={saveAllConfig} className="w-full space-y-5">
      {/* 紧凑顶栏：标题 + 安全状态 + 唯一保存主按钮 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">系统设置</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          {authEnabled ? (
            <StatusBadge tone="success" dot>
              已启用密码保护
            </StatusBadge>
          ) : (
            <span title="可在服务器 .env 设置 ERP_ADMIN_PASSWORD 启用登录保护">
              <StatusBadge tone="warning" dot>
                未设密码 · ERP_ADMIN_PASSWORD
              </StatusBadge>
            </span>
          )}
          <Button type="submit" size="sm" disabled={saving}>
            <Save className="mr-1.5 h-3.5 w-3.5" />
            {saving ? "保存中..." : "保存配置"}
          </Button>
        </div>
      </div>

      {/* 第一行：3 列核心配置 Bento 网格 */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-stretch">
        {/* 卡 1：闲管家开放平台 */}
        <Card className="flex flex-col border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-semibold text-slate-900">闲管家开放平台</CardTitle>
              <StatusBadge tone={maskedSecret ? "success" : "warning"} dot>
                {maskedSecret ? "已配置" : "待填写"}
              </StatusBadge>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleTest}
              disabled={testing}
            >
              <PlugZap className="mr-1 h-3 w-3" />
              {testing ? "测试中" : "测试连通"}
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3.5 p-5 sm:grid-cols-2">
            <div className="space-y-1">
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
            <div className="space-y-1">
              <Label htmlFor="appSecret" className="text-xs text-slate-600">
                AppSecret {maskedSecret && <span className="text-muted-foreground">({maskedSecret})</span>}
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
            <div className="space-y-1">
              <Label htmlFor="sellerId" className="text-xs text-slate-600">
                seller_id
              </Label>
              <Input
                id="sellerId"
                className="h-9 font-mono text-xs"
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="baseUrl" className="text-xs text-slate-600">
                接口域名
              </Label>
              <Input
                id="baseUrl"
                className="h-9 font-mono text-xs"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* 卡 2：AI 出稿模型 */}
        <Card className="flex flex-col border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-semibold text-slate-900">AI 出稿模型</CardTitle>
              <StatusBadge tone={aiApiKeyMasked ? "success" : "warning"} dot>
                {aiApiKeyMasked ? "已就绪" : "待配置"}
              </StatusBadge>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={handleTestAi}
              disabled={aiTesting}
            >
              <PlugZap className="mr-1 h-3 w-3" />
              {aiTesting ? "测试中" : "测试 AI"}
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3.5 p-5 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="aiApiBase" className="text-xs text-slate-600">
                接口地址
              </Label>
              <Input
                id="aiApiBase"
                className="h-9 font-mono text-xs"
                value={aiApiBase}
                onChange={(e) => setAiApiBase(e.target.value)}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="aiApiKey" className="text-xs text-slate-600">
                API Key {aiApiKeyMasked && <span className="text-muted-foreground">({aiApiKeyMasked})</span>}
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
            <div className="space-y-1">
              <Label htmlFor="aiModel" className="text-xs text-slate-600">
                模型名称
              </Label>
              <Input
                id="aiModel"
                className="h-9 font-mono text-xs"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="deepseek-chat"
              />
            </div>
          </CardContent>
        </Card>

        {/* 卡 3：图床与 Webhook 回调 */}
        <Card className="flex flex-col border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] md:col-span-2 xl:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <CardTitle className="text-sm font-semibold text-slate-900">图床与 Webhook 回调</CardTitle>
              <StatusBadge tone={hasImgbedAuth ? "success" : "warning"} dot>
                {hasImgbedAuth ? "图床已配置" : "图床未授权"}
              </StatusBadge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3.5 p-5 sm:grid-cols-2">
            <div className="space-y-1">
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
            <div className="space-y-1">
              <Label htmlFor="imgbedAuthCode" className="text-xs text-slate-600">
                authCode
              </Label>
              <Input
                id="imgbedAuthCode"
                type="password"
                className="h-9 font-mono text-xs"
                placeholder={hasImgbedAuth ? "留空保持" : "输入认证码"}
                value={imgbedAuthCode}
                onChange={(e) => setImgbedAuthCode(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">商品回调</Label>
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
                  title="复制商品回调"
                  onClick={() => handleCopyUrl(productWebhook, "商品回调")}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-600">订单回调</Label>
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
                  title="复制订单回调"
                  onClick={() => handleCopyUrl(orderWebhook, "订单回调")}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 第二行：5:7 发货附言与浏览器助手 */}
      <div className="grid gap-4 xl:grid-cols-12 items-stretch">
        <Card className="xl:col-span-5 flex flex-col border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/60 px-5 py-3.5">
            <CardTitle className="text-sm font-semibold text-slate-900">默认无卡发货附言</CardTitle>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => insertPlaceholder("{{netdiskUrl}}")}
              >
                + 网盘链接
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => insertPlaceholder("{{netdiskCode}}")}
              >
                + 提取码
              </Button>
              <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                {defaultDeliveryTemplate.length} / 800
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col p-5">
            <Textarea
              id="defaultDeliveryTemplate"
              maxLength={800}
              className="min-h-[240px] flex-1 resize-y text-sm leading-relaxed"
              value={defaultDeliveryTemplate}
              onChange={(e) => setDefaultDeliveryTemplate(e.target.value)}
              placeholder="网盘链接：{{netdiskUrl}}&#10;提取码：{{netdiskCode}}"
            />
          </CardContent>
        </Card>

        <div className="xl:col-span-7">
          <ExtBindStatus mode="full" />
        </div>
      </div>
    </form>
  );
}
