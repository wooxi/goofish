"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function PurchasesRedirectPage() {
  const router = useRouter();

  React.useEffect(() => {
    router.replace("/products");
  }, [router]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-sm text-muted-foreground">
        采购与供应商模块已下线，正在前往无卡消息自动发货「商品管理」…
      </p>
      <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/products" />}>
        立即前往商品管理
      </Button>
    </div>
  );
}
