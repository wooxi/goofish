"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { CheckCircle2, Save, PlugZap } from "lucide-react";
import { Sparkles, ShieldAlert } from "lucide-react";
import { ExtBindStatus } from "@/components/ext-bind-status";
import { Textarea } from "@/components/ui/textarea";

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
  const [origin, setOrigin] = React.useState("");
  const [aiApiBase, setAiApiBase] = React.useState("");
  const [aiApiKey, setAiApiKey] = React.useState("");
  const [aiApiKeyMasked, setAiApiKeyMasked] = React.useState("");
  const [aiModel, setAiModel] = React.useState("");
  const [defaultDeliveryTemplate, setDefaultDeliveryTemplate] = React.useState("");
  const [authEnabled, setAuthEnabled] = React.useState(true);
  const [aiTesting, setAiTesting] = React.useState(false);

  React.useEffect(() => {
    setOrigin(window.location.origin);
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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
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
      toast.success("已保存");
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

  return (
    <div className="max-w-2xl space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>闲管家开放平台</CardTitle>
              {maskedSecret && (
                <Badge variant="secondary" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已配置
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="appKey">AppKey</Label>
              <Input id="appKey" value={appKey} onChange={(e) => setAppKey(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="appSecret">
                AppSecret {maskedSecret && `(${maskedSecret})`}
              </Label>
              <Input
                id="appSecret"
                type="password"
                placeholder={maskedSecret ? "留空保持原密钥" : ""}
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="sellerId">seller_id</Label>
              <Input id="sellerId" value={sellerId} onChange={(e) => setSellerId(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="baseUrl">接口域名</Label>
              <Input id="baseUrl" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>图床配置</CardTitle>
              {hasImgbedAuth && (
                <Badge variant="secondary" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已配置
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="imgbedUrl">图床域名</Label>
              <Input
                id="imgbedUrl"
                value={imgbedUrl}
                onChange={(e) => setImgbedUrl(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="imgbedAuthCode">上传认证码 (authCode)</Label>
              <Input
                id="imgbedAuthCode"
                type="password"
                placeholder={hasImgbedAuth ? "留空保持原认证码" : ""}
                value={imgbedAuthCode}
                onChange={(e) => setImgbedAuthCode(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" disabled={saving}>
                <Save className="mr-1.5 h-4 w-4" />
                {saving ? "保存中..." : "保存配置"}
              </Button>
              <Button type="button" variant="outline" onClick={handleTest} disabled={testing}>
                <PlugZap className="mr-1.5 h-4 w-4" />
                {testing ? "测试中..." : "测试闲管家连通"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4" />
                AI 出稿模型配置
              </CardTitle>
              {aiApiKeyMasked && (
                <Badge variant="secondary" className="gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已配置
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="aiApiBase">OpenAI 兼容接口域名</Label>
              <Input
                id="aiApiBase"
                value={aiApiBase}
                onChange={(e) => setAiApiBase(e.target.value)}
                placeholder="https://api.openai.com/v1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aiApiKey">
                API Key {aiApiKeyMasked && `(${aiApiKeyMasked})`}
              </Label>
              <Input
                id="aiApiKey"
                type="password"
                autoComplete="off"
                placeholder={aiApiKeyMasked ? "留空保持原密钥" : ""}
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aiModel">模型名称</Label>
              <Input
                id="aiModel"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="gpt-4o-mini"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="defaultDeliveryTemplate">默认无卡发货附言模板</Label>
              <Textarea
                id="defaultDeliveryTemplate"
                rows={4}
                maxLength={800}
                value={defaultDeliveryTemplate}
                onChange={(e) => setDefaultDeliveryTemplate(e.target.value)}
                placeholder="网盘链接：\n提取码：\n下载后如有问题请留言..."
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" disabled={saving}>
                <Save className="mr-1.5 h-4 w-4" />
                保存配置
              </Button>
              <Button type="button" variant="outline" onClick={handleTestAi} disabled={aiTesting}>
                <PlugZap className="mr-1.5 h-4 w-4" />
                {aiTesting ? "测试中..." : "测试 AI 连通"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {!authEnabled && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>在 .env 中设置 ERP_ADMIN_PASSWORD 可启用登录保护，当前管理页面未开启鉴权。</span>
        </div>
      )}

      <ExtBindStatus mode="full" />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">推送回调地址</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">商品回调 / 推送</Label>
            <Input readOnly value={`${origin}/api/webhooks/goofish/product`} className="font-mono text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">订单推送</Label>
            <Input readOnly value={`${origin}/api/webhooks/goofish/order`} className="font-mono text-xs" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
