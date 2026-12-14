"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ExtBindStatus } from "@/components/ext-bind-status";
import { toast } from "sonner";
import {
  Copy,
  Image as ImageIcon,
  PlugZap,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Webhook,
} from "lucide-react";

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

  async function saveAllConfig() {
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await saveAllConfig();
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

  const productWebhook = origin ? `${origin}/api/webhooks/goofish/product` : "";
  const orderWebhook = origin ? `${origin}/api/webhooks/goofish/order` : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="系统设置"
        description="统一配置闲管家开放平台、图床、AI 出稿模型与浏览器自动发货助手"
        actions={
          <Button type="button" onClick={saveAllConfig} disabled={saving}>
            <Save className="mr-1.5 h-4 w-4" />
            {saving ? "保存中..." : "保存全部配置"}
          </Button>
        }
      />

      {/* 4 项配置健康状态概览 */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-primary">
              <Store className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">闲管家开放平台</div>
              <div className="text-sm font-medium text-slate-800">
                {sellerId ? `ID ${sellerId}` : "核心接口"}
              </div>
            </div>
          </div>
          <StatusBadge tone={maskedSecret ? "success" : "warning"} dot>
            {maskedSecret ? "已配置" : "待配置"}
          </StatusBadge>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">商品主图图床</div>
              <div className="text-sm font-medium text-slate-800">外链托管</div>
            </div>
          </div>
          <StatusBadge tone={hasImgbedAuth ? "success" : "warning"} dot>
            {hasImgbedAuth ? "已配置" : "未授权"}
          </StatusBadge>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">AI 一键出稿</div>
              <div className="max-w-[110px] truncate text-sm font-medium text-slate-800">
                {aiModel || "未选模型"}
              </div>
            </div>
          </div>
          <StatusBadge tone={aiApiKeyMasked ? "success" : "warning"} dot>
            {aiApiKeyMasked ? "已就绪" : "待配置"}
          </StatusBadge>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                authEnabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              {authEnabled ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
            </div>
            <div>
              <div className="text-xs text-muted-foreground">后台访问保护</div>
              <div className="text-sm font-medium text-slate-800">
                {authEnabled ? "密码鉴权已开启" : "未设管理员密码"}
              </div>
            </div>
          </div>
          <StatusBadge tone={authEnabled ? "success" : "warning"} dot>
            {authEnabled ? "安全" : "建议配置"}
          </StatusBadge>
        </div>
      </div>

      {!authEnabled && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="leading-relaxed">
            当前仅在局域网免密运行。如需对外开放访问，请在服务器 <code className="font-mono">.env</code> 中设置{" "}
            <code className="font-mono">ERP_ADMIN_PASSWORD</code> 并重启容器即可启用登录保护。
          </div>
        </div>
      )}

      {/* 主体 7:5 双栏中控布局 */}
      <div className="grid gap-6 xl:grid-cols-12 items-start">
        <form onSubmit={handleSave} className="xl:col-span-7 space-y-6">
          <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base text-slate-900">闲管家开放平台与图床</CardTitle>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    用于商品创建、上下架同步、订单拉取及封面图片上传
                  </p>
                </div>
                {maskedSecret && <StatusBadge tone="success" dot>凭证已配置</StatusBadge>}
              </div>
            </CardHeader>
            <CardContent className="space-y-5 pt-4">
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
                    图床上传认证码 (authCode)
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

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
                <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing}>
                  <PlugZap className="mr-1.5 h-3.5 w-3.5" />
                  {testing ? "测试中..." : "测试闲管家连通"}
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  {saving ? "保存中..." : "保存配置"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <div>
                    <CardTitle className="text-base text-slate-900">AI 出稿模型与无卡附言模板</CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      自动生成标题、详情文案以及买家拍下后的网盘自动发货消息
                    </p>
                  </div>
                </div>
                {aiApiKeyMasked && <StatusBadge tone="success" dot>模型已接入</StatusBadge>}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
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

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="defaultDeliveryTemplate" className="text-xs text-slate-600">
                    默认无卡发货附言模板
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {defaultDeliveryTemplate.length} / 800
                  </span>
                </div>
                <Textarea
                  id="defaultDeliveryTemplate"
                  rows={5}
                  maxLength={800}
                  className="min-h-[112px] resize-y text-sm leading-relaxed"
                  value={defaultDeliveryTemplate}
                  onChange={(e) => setDefaultDeliveryTemplate(e.target.value)}
                  placeholder="网盘链接：{{netdiskUrl}}&#10;提取码：{{netdiskCode}}&#10;下载后如有问题请留言..."
                />
                <p className="text-[11px] text-muted-foreground">
                  支持占位符 <code className="font-mono text-slate-700">{"{{netdiskUrl}}"}</code> 与{" "}
                  <code className="font-mono text-slate-700">{"{{netdiskCode}}"}</code>，会在 AI 出稿与无卡绑定时自动套用。
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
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
                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  {saving ? "保存中..." : "保存配置"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>

        <div className="xl:col-span-5 space-y-6">
          <ExtBindStatus mode="full" />

          <Card className="border-border/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                  <Webhook className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-base text-slate-900">推送回调地址</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    填入闲管家开放平台开发者设置，用于实时同步商品与订单状态
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-4">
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
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
