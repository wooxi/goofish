import zlib from "node:zlib";
import { buildZipBuffer } from "./zip";

function crc32Raw(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32Raw(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createSolidPng(size: number, r: number, g: number, b: number): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: "闲管家ERP自动发货绑定助手",
    version: "1.1.2",
    description: "连接本地闲管家ERP任务队列，在已登录的Chrome会话中自动完成无卡消息自动发货（取消内容模板并粘贴发货附言）与卡种/发卡组合绑定。",
    permissions: ["alarms", "storage", "tabs", "scripting"],
    host_permissions: ["https://www.goofish.pro/*", "http://*/*", "https://*/*"],
    action: {
      default_title: "闲管家ERP自动绑定助手",
      default_popup: "popup.html",
    },
    icons: {
      "48": "icon48.png",
      "128": "icon128.png",
    },
    background: {
      service_worker: "background.js",
    },
  },
  null,
  2
);

const BACKGROUND_JS = `const EXT_VERSION = "1.1.2";
const DEFAULT_POLL_SEC = 5;
let isBusy = false;
let busySince = 0;
let workerTabId = null;
let previousActiveTabId = null;

function withHardTimeout(promise, ms, msg) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      t = setTimeout(() => reject(new Error(msg)), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

async function getConfig() {
  const stored = await chrome.storage.local.get(["erpUrl", "token", "enabled", "lastStatus"]);
  if (stored.erpUrl && stored.token) {
    return {
      erpUrl: String(stored.erpUrl).replace(/\\/+$/, ""),
      token: String(stored.token),
      enabled: stored.enabled !== false,
      lastStatus: stored.lastStatus || null,
    };
  }
  try {
    const res = await fetch(chrome.runtime.getURL("config.json"));
    const bundled = await res.json();
    const cfg = {
      erpUrl: String(stored.erpUrl || bundled.erpUrl || "").replace(/\\/+$/, ""),
      token: String(stored.token || bundled.token || ""),
      enabled: stored.enabled !== undefined ? stored.enabled !== false : bundled.enabled !== false,
    };
    await chrome.storage.local.set(cfg);
    return { ...cfg, lastStatus: stored.lastStatus || null };
  } catch {
    return { erpUrl: "", token: "", enabled: true, lastStatus: stored.lastStatus || null };
  }
}

async function callErp(cfg, payload) {
  const res = await fetch(\`\${cfg.erpUrl}/api/bind-queue/worker\`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: \`Bearer \${cfg.token}\`,
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({ ok: false, error: \`HTTP \${res.status}\` }));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || \`HTTP \${res.status}\`);
  }
  return json.data;
}

function waitForTabComplete(tabId, expectedSubstring, timeoutMs = 25000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(async () => {
      try {
        const tab = await chrome.tabs.get(tabId);
        const url = tab.url || "";
        const matched = !expectedSubstring || url.includes(expectedSubstring) || url.includes("/login");
        if (tab.status === "complete" && matched) {
          clearInterval(timer);
          resolve(tab);
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(\`页面加载超时 (status=\${tab.status}, url=\${url})\`));
        }
      } catch (e) {
        clearInterval(timer);
        reject(e);
      }
    }, 350);
  });
}

async function ensureWorkerTab(url) {
  // 每次任务前先关闭旧 workerTabId，避免在上一页跳 /list 时复用标签引发 SPA 状态冲突或 executeScript 挂死
  if (workerTabId !== null) {
    try {
      await chrome.tabs.remove(workerTabId);
    } catch {
      // ignore
    }
    workerTabId = null;
    await new Promise((r) => setTimeout(r, 300));
  }
  if (previousActiveTabId === null) {
    try {
      const [cur] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (cur && cur.id) previousActiveTabId = cur.id;
    } catch {
      previousActiveTabId = null;
    }
  }
  // 使用前台可见标签页打开，避免闲管家 WASM 安全校验因后台节流/不可见状态报「安全验证失败-1」
  const created = await chrome.tabs.create({ url, active: true });
  workerTabId = created.id;
  return workerTabId;
}

async function closeWorkerTabIfIdle() {
  if (workerTabId !== null) {
    try {
      await chrome.tabs.remove(workerTabId);
    } catch {
      // ignore
    }
    workerTabId = null;
  }
  if (previousActiveTabId !== null) {
    try {
      await chrome.tabs.update(previousActiveTabId, { active: true });
    } catch {
      // ignore
    }
    previousActiveTabId = null;
  }
}

async function runBindInPage(task, pageType) {
  const targetUrl = \`https://www.goofish.pro/kam/send/consign-setting/edit?type=\${pageType}&pid=\${encodeURIComponent(task.productId)}&send_type=1\`;
  const activeTabId = await ensureWorkerTab(targetUrl);
  await new Promise((r) => setTimeout(r, 500));

  for (let attempt = 0; attempt < 2; attempt++) {
    await waitForTabComplete(activeTabId, String(task.productId), 25000);

    const execRes = await chrome.scripting
      .executeScript({
        target: { tabId: activeTabId },
        args: [{ task, pageType }],
        func: async ({ task, pageType }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitFor = async (fn, timeoutMs = 15000, stepMs = 300) => {
        const end = Date.now() + timeoutMs;
        while (Date.now() < end) {
          try {
            const val = fn();
            if (val) return val;
          } catch {
            // ignore
          }
          await sleep(stepMs);
        }
        return null;
      };

      try {
        await sleep(500);
        // 1. 等待跳转登录或当前 pid 对应表单渲染完成
        const ready = await waitFor(() => {
          if (window.location.pathname.includes("/login") || document.querySelector("#wechat-bind-code")) {
            return "LOGIN";
          }
          const errToast = document.querySelector(".el-message--error");
          if (errToast && (errToast.textContent || "").includes("安全验证")) {
            return "RISK_FAIL:" + errToast.textContent.trim();
          }
          if (!window.location.href.includes(String(task.productId))) return null;
          const targetForm = Array.from(document.querySelectorAll("form")).find((f) =>
            (f.innerText || "").includes("内容方式")
          );
          if (!targetForm) return null;
          const visibleLoading = Array.from(document.querySelectorAll(".el-loading-mask")).some(
            (m) => m.offsetParent !== null && getComputedStyle(m).display !== "none"
          );
          if (!visibleLoading) return "FORM";
          return null;
        }, 25000, 350);

        if (!ready) {
          const formsCount = document.querySelectorAll("form").length;
          const hasText = (document.body?.innerText || "").includes("内容方式");
          const snippet = (document.body?.innerText || "").replace(/\\s+/g, " ").slice(0, 120);
          return {
            ok: false,
            status: "ERROR",
            message: \`等待闲管家发货设置页渲染超时 (url=\${window.location.href}, forms=\${formsCount}, hasText=\${hasText}, snippet=\${snippet})\`,
          };
        }
        if (typeof ready === "string" && ready.startsWith("RISK_FAIL:")) {
          return {
            ok: false,
            status: "ERROR",
            message: \`闲管家页面提示：\${ready.slice("RISK_FAIL:".length)}\`,
          };
        }
        if (ready === "LOGIN") {
          return {
            ok: false,
            status: "NEED_LOGIN",
            loggedIn: false,
            accountName: "",
            message: "闲管家未登录，请在 Chrome 中扫码登录后自动恢复队列",
          };
        }
        if (pageType === "edit") {
          await sleep(800);
        }

        const accountName =
          document.querySelector(".top-header .advanced-info .user-info span")?.textContent?.trim() || "";

        // 定位包含「内容方式」的表单，避免误命中页面其它 form
        const targetForm = Array.from(document.querySelectorAll("form")).find((f) =>
          (f.innerText || "").includes("内容方式")
        );
        const wantedModeText = task.mode === "nocard" ? "无卡" : task.mode === "kind" ? "单卡种" : "发卡组合";
        const firstFormItem = targetForm
          ? Array.from(targetForm.querySelectorAll(".el-form-item")).find((el) =>
              (el.innerText || "").includes("内容方式")
            )
          : null;
        if (!firstFormItem) {
          return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未找到内容方式表单项" };
        }

        const modeRadios = Array.from(firstFormItem.querySelectorAll("label.el-radio"));
        let modeRadio = modeRadios.find((el) => (el.textContent || "").trim() === wantedModeText);
        if (!modeRadio) {
          modeRadio = modeRadios.find((el) => (el.textContent || "").includes(wantedModeText));
        }
        if (!modeRadio) {
          return {
            ok: false,
            status: "ERROR",
            loggedIn: true,
            accountName,
            message: \`未找到内容方式选项：\${wantedModeText}\`,
          };
        }
        if (!modeRadio.classList.contains("is-checked")) {
          (modeRadio.querySelector(".el-radio__label") || modeRadio).click();
          await sleep(450);
          if (!modeRadio.classList.contains("is-checked")) {
            modeRadio.click();
            await sleep(500);
          }
        }

        // 2. 无卡模式：发货方式复选框 + 发货附言；其他模式：发卡组合/卡种下拉 + 内容模板
        const getFormItems = () => Array.from(targetForm.querySelectorAll(".el-form-item"));
        if (task.mode === "nocard") {
          const msg = String(task.deliveryMessage || "").trim().slice(0, 800);
          if (!msg) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "任务缺少发货附言，无法执行无卡发货设置" };
          }

          const shipMethodItem = await waitFor(
            () =>
              getFormItems().find(
                (el) => (el.querySelector(".el-form-item__label")?.textContent || "").includes("发货方式")
              ),
            5000
          );
          if (!shipMethodItem) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未找到发货方式表单项" };
          }
          const shipChecks = Array.from(shipMethodItem.querySelectorAll("label.el-checkbox"));
          const shipOptions = () =>
            shipChecks.map((el) => (el.textContent || "").trim()).filter(Boolean).join(" / ");

          const xianyuCb = shipChecks.find((el) => (el.textContent || "").includes("闲鱼消息"));
          if (!xianyuCb) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: \`发货方式中未找到「闲鱼消息」选项（可选：\${shipOptions()}）\` };
          }
          if (!xianyuCb.classList.contains("is-checked")) {
            xianyuCb.click();
            await sleep(200);
          }

          const autoExecCb = shipChecks.find((el) => (el.textContent || "").includes("自动执行无需物流发货"));
          if (!autoExecCb) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: \`发货方式中未找到「自动执行无需物流发货」选项（可选：\${shipOptions()}）\` };
          }
          if (!autoExecCb.classList.contains("is-checked")) {
            autoExecCb.click();
            await sleep(200);
          }

          const manualCb = shipChecks.find((el) => (el.textContent || "").includes("手动操作无需物流发货"));
          if (manualCb && manualCb.classList.contains("is-checked")) {
            manualCb.click();
            await sleep(200);
          }

          const msgFormItem = await waitFor(
            () =>
              getFormItems().find(
                (el) => (el.querySelector(".el-form-item__label")?.textContent || "").includes("发货附言")
              ),
            6000
          );
          if (!msgFormItem) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未找到发货附言输入框" };
          }
          const textarea =
            msgFormItem.querySelector("textarea.el-textarea__inner") || msgFormItem.querySelector("textarea");
          if (!textarea) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未定位到发货附言 textarea" };
          }
          textarea.focus();
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
          if (setter) setter.call(textarea, msg);
          else textarea.value = msg;
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
          textarea.dispatchEvent(new Event("change", { bubbles: true }));
          textarea.dispatchEvent(new Event("blur", { bubbles: true }));
          await sleep(300);
          if (!(textarea.value || "").trim()) {
            return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "发货附言写入失败，请确认页面已切换为无卡模式" };
          }

          // 无卡模式默认勾选了「内容模板」单选圆圈但未选模板，需点击取消勾选，否则确定按钮会被前端校验静默拦截
          const tplRadio =
            targetForm.querySelector(".contentTemplate label.el-radio") ||
            targetForm.querySelector("label.el-radio.radio-content");
          if (tplRadio && tplRadio.classList.contains("is-checked")) {
            tplRadio.click();
            await sleep(300);
            if (tplRadio.classList.contains("is-checked")) {
              return {
                ok: false,
                status: "ERROR",
                loggedIn: true,
                accountName,
                message: "未能取消勾选「内容模板」，请检查页面表单状态",
              };
            }
          }
        }

        if (task.mode !== "nocard") {
        // 2a. 等待并选择 发卡组合 / 发货卡种
        const labelFor = task.mode === "kind" ? "kind_id" : "group_id";
        const selectLabel = await waitFor(
          () => targetForm.querySelector(\`label.el-form-item__label[for="\${labelFor}"]\`),
          8000
        );
        if (!selectLabel) {
          return {
            ok: false,
            status: "ERROR",
            loggedIn: true,
            accountName,
            message: \`未出现 \${wantedModeText} 下拉选择框\`,
          };
        }
        const targetItem = selectLabel.closest(".el-form-item");
        const targetInput = targetItem?.querySelector(".el-select input.el-input__inner");
        if (!targetInput) {
          return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未定位到目标下拉输入框" };
        }

        async function pickDropdownValue(inputEl, itemEl, wantedValue) {
          let lastOptions = [];
          const selectRoot = inputEl.closest(".el-select") || inputEl;

          function getVisiblePoppers() {
            // 部分组件(如内容模板)设置了 popper-append-to-body=false，弹层挂载在 selectRoot 内而非 body 直接子节点
            const localDrops = Array.from(selectRoot.querySelectorAll(".el-select-dropdown"));
            const globalDrops = Array.from(document.querySelectorAll(".el-select-dropdown"));
            const allDrops = Array.from(new Set([...localDrops, ...globalDrops]));
            return allDrops
              .filter((p) => {
                const st = getComputedStyle(p);
                const rect = p.getBoundingClientRect();
                return (
                  st.display !== "none" &&
                  st.visibility !== "hidden" &&
                  Number(st.opacity || "1") > 0.05 &&
                  rect.height > 10 &&
                  p.querySelectorAll(".el-select-dropdown__item").length > 0
                );
              })
              .sort((a, b) => {
                const aLocal = selectRoot.contains(a) ? 1 : 0;
                const bLocal = selectRoot.contains(b) ? 1 : 0;
                if (aLocal !== bLocal) return bLocal - aLocal;
                return Number(getComputedStyle(b).zIndex || 0) - Number(getComputedStyle(a).zIndex || 0);
              });
          }

          for (let round = 0; round < 2; round++) {
            // 等待上一个正在淡出的下拉弹层彻底隐藏，防止误命中旧弹层
            await waitFor(() => getVisiblePoppers().length === 0, 1500, 100);
            inputEl.scrollIntoView({ block: "center" });
            await sleep(150);
            // 仅当当前没有展开中的下拉弹层时点击触发，避免二次点击把弹层关闭
            if (getVisiblePoppers().length === 0) {
              inputEl.click();
            }
            await sleep(350);

            const matchRes = await waitFor(() => {
              const visiblePops = getVisiblePoppers();
              for (const pop of visiblePops) {
                const opts = Array.from(pop.querySelectorAll(".el-select-dropdown__item"));
                lastOptions = opts.map((o) => (o.textContent || "").trim()).filter(Boolean);
                const exact = opts.find((o) => (o.textContent || "").trim() === wantedValue);
                if (exact) return exact;
                const partial = opts.find((o) => (o.textContent || "").trim().includes(wantedValue));
                if (partial) return partial;
              }
              return null;
            }, 4500, 200);

            if (matchRes) {
              matchRes.scrollIntoView({ block: "nearest" });
              matchRes.click();
              await sleep(500);
              return { ok: true, options: lastOptions };
            }

            // 关闭可能误开的弹层，然后点旁边“刷新”再试一轮
            document.body.click();
            await sleep(300);
            if (round === 0 && itemEl) {
              const refreshEl = Array.from(itemEl.querySelectorAll("span, a, button, p")).find(
                (el) => (el.textContent || "").trim() === "刷新"
              );
              if (refreshEl) {
                refreshEl.click();
                await sleep(1600);
              }
            }
          }
          return { ok: false, options: lastOptions };
        }

        if (targetInput.value.trim() !== task.targetName) {
          const picked = await pickDropdownValue(targetInput, targetItem, task.targetName);
          if (!picked.ok) {
            return {
              ok: false,
              status: "ERROR",
              loggedIn: true,
              accountName,
              message: \`在闲管家下拉列表中未找到「\${task.targetName}」（可选：\${picked.options.join(" / ") || "无"}）\`,
            };
          }
        }

        // 3. 可选勾选 卡密单发
        const singleSendItem = getFormItems().find(
          (el) => (el.querySelector(".el-form-item__label")?.textContent || "").trim() === "卡密单发"
        );
        if (singleSendItem) {
          const cbLabel = singleSendItem.querySelector("label.el-checkbox");
          const checked = cbLabel?.classList.contains("is-checked");
          if (cbLabel && Boolean(task.singleSend) !== Boolean(checked)) {
            cbLabel.click();
            await sleep(200);
          }
        }

        // 4. 确保选择内容模板（如 卡密单发）
        const templateRadio = targetForm.querySelector("label.el-radio.radio-content");
        if (templateRadio && !templateRadio.classList.contains("is-checked")) {
          templateRadio.click();
          await sleep(250);
        }
        const templateInput = await waitFor(
          () => targetForm.querySelector('input.el-input__inner[placeholder="请选择内容模板"]'),
          5000
        );
        if (!templateInput) {
          return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未找到内容模板输入框" };
        }
        const templateItem = templateInput.closest(".el-form-item");
        const wantedTemplate = (task.templateName || "卡密单发").trim();
        if (templateInput.value.trim() !== wantedTemplate) {
          const pickedTpl = await pickDropdownValue(templateInput, templateItem, wantedTemplate);
          if (!pickedTpl.ok) {
            return {
              ok: false,
              status: "ERROR",
              loggedIn: true,
              accountName,
              message: \`未找到内容模板「\${wantedTemplate}」（可选：\${pickedTpl.options.join(" / ") || "无"}）\`,
            };
          }
        }

        }

        // 5. 确保启用状态为启用中
        const enableItem = getFormItems().find(
          (el) => (el.querySelector(".el-form-item__label")?.textContent || "").trim() === "启用状态"
        );
        const enableSwitch = enableItem?.querySelector('div[role="switch"].el-switch');
        if (enableSwitch && enableSwitch.getAttribute("aria-checked") !== "true") {
          enableSwitch.click();
          await sleep(200);
        }

        // 6. 提交确定并等待结果
        await sleep(300);
        const submitBtn = Array.from(document.querySelectorAll("button.el-button.el-button--primary")).find(
          (b) => (b.textContent || "").trim() === "确定"
        );
        if (!submitBtn) {
          return { ok: false, status: "ERROR", loggedIn: true, accountName, message: "未找到确定提交按钮" };
        }
        submitBtn.scrollIntoView({ block: "center" });
        await sleep(150);
        submitBtn.click();

        const outcome = await waitFor(() => {
          if (window.location.pathname.includes("/kam/send/consign-setting/list")) {
            return { ok: true, msg: "发货设置成功" };
          }
          const okMsg = document.querySelector(".el-message--success");
          if (okMsg && (okMsg.textContent || "").trim()) {
            return { ok: true, msg: okMsg.textContent.trim() };
          }
          const errMsg = document.querySelector(".el-message--error");
          if (errMsg && (errMsg.textContent || "").trim()) {
            return { ok: false, msg: errMsg.textContent.trim() };
          }
          const boxMsg = document.querySelector(".el-message-box__message");
          if (boxMsg && (boxMsg.textContent || "").trim()) {
            return { ok: false, msg: boxMsg.textContent.trim() };
          }
          const formErrs = Array.from(document.querySelectorAll(".el-form-item__error"))
            .map((el) => (el.textContent || "").trim())
            .filter(Boolean);
          if (formErrs.length > 0) {
            return { ok: false, msg: formErrs.join("；") };
          }
          return null;
        }, 12000, 250);

        if (!outcome) {
          const fieldErrs = Array.from(document.querySelectorAll(".el-form-item__error"))
            .map((el) => (el.textContent || "").trim())
            .filter(Boolean)
            .join("；");
          return {
            ok: false,
            status: "ERROR",
            loggedIn: true,
            accountName,
            message: \`点击确定后未检测到保存结果(\${pageType}, url=\${window.location.href}\${fieldErrs ? ", 表单校验=" + fieldErrs : ""})\`,
          };
        }
        if (!outcome.ok) {
          return { ok: false, status: "ERROR", loggedIn: true, accountName, message: outcome.msg };
        }
        const doneLabel = task.mode === "nocard" ? "网页后台无卡发货设置完成" : "网页后台绑定完成";
        return {
          ok: true,
          status: "DONE",
          loggedIn: true,
          accountName,
          message: \`\${doneLabel}（\${pageType}）：\${outcome.msg}\`,
        };
      } catch (err) {
        return {
          ok: false,
          status: "ERROR",
          message: \`页面脚本异常: \${err && err.message ? err.message : String(err)}\`,
        };
      }
    },
      })
      .catch(() => null);

    const scriptResult = execRes?.[0]?.result;
    if (scriptResult) {
      return scriptResult;
    }

    const tabNow = await chrome.tabs.get(activeTabId).catch(() => null);
    const nowUrl = tabNow?.url || "";
    if (nowUrl.includes("/login")) {
      return {
        ok: false,
        status: "NEED_LOGIN",
        loggedIn: false,
        accountName: "",
        message: "闲管家登录已失效（可能在其他端登录被顶掉），请在当前 Chrome 重新登录",
      };
    }
    if (attempt === 0 && (nowUrl.includes(String(task.productId)) || tabNow?.status === "loading")) {
      await new Promise((r) => setTimeout(r, 900));
      continue;
    }
    return {
      ok: false,
      status: "ERROR",
      message: \`脚本未返回执行结果 (status=\${tabNow?.status || "?"}, url=\${nowUrl || "?"})\`,
    };
  }
  return { ok: false, status: "ERROR", message: "脚本未返回执行结果" };
}

async function checkLoginStatusNow(cfg) {
  const activeTabId = await ensureWorkerTab("https://www.goofish.pro/sale/statistics");
  await new Promise((r) => setTimeout(r, 400));
  await waitForTabComplete(activeTabId, "goofish.pro", 20000);
  const execRes = await chrome.scripting.executeScript({
    target: { tabId: activeTabId },
    func: async () => {
      const end = Date.now() + 12000;
      while (Date.now() < end) {
        if (window.location.pathname.includes("/login")) {
          return { loggedIn: false, accountName: "", note: "未登录" };
        }
        const errToast = document.querySelector(".el-message--error");
        if (errToast && (errToast.textContent || "").includes("安全验证")) {
          return { loggedIn: false, accountName: "", note: errToast.textContent.trim() };
        }
        const span = document.querySelector(".top-header .advanced-info .user-info span");
        if (span && span.textContent.trim()) {
          return { loggedIn: true, accountName: span.textContent.trim(), note: "" };
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      return { loggedIn: false, accountName: "", note: "检测超时" };
    },
  });
  const info = execRes?.[0]?.result || { loggedIn: false, accountName: "", note: "未返回结果" };
  await closeWorkerTabIfIdle();
  await callErp(cfg, {
    action: "heartbeat",
    loggedIn: Boolean(info.loggedIn),
    accountName: info.accountName || "",
    version: EXT_VERSION,
  });
  await chrome.storage.local.set({
    lastStatus: {
      checkedAt: new Date().toISOString(),
      loggedIn: Boolean(info.loggedIn),
      accountName: info.accountName || "",
      note: info.loggedIn ? \`已登录：\${info.accountName}\` : \`检测失败：\${info.note || "闲管家未登录"}\`,
    },
  });
  return info;
}

async function pollOnce(forceActiveCheck = false) {
  if (isBusy) {
    if (busySince && Date.now() - busySince > 65000) {
      isBusy = false;
      busySince = 0;
      await closeWorkerTabIfIdle();
    } else {
      return { skipped: true };
    }
  }
  isBusy = true;
  busySince = Date.now();
  try {
    const cfg = await getConfig();
    if (!cfg.erpUrl || !cfg.token) {
      return { ok: false, error: "未配置 ERP 地址或密钥" };
    }
    if (forceActiveCheck) {
      await withHardTimeout(checkLoginStatusNow(cfg), 45000, "检测闲管家登录状态超时");
    }
    if (!cfg.enabled) {
      await callErp(cfg, { action: "heartbeat", version: EXT_VERSION });
      return { ok: true, paused: true };
    }

    let processed = 0;
    while (processed < 20) {
      busySince = Date.now();
      const claim = await callErp(cfg, { action: "claim", version: EXT_VERSION });
      const task = claim?.task;
      if (!task) {
        if (processed > 0) await closeWorkerTabIfIdle();
        break;
      }

      processed += 1;
      let result;
      try {
        result = await withHardTimeout(runBindInPage(task, "add"), 55000, "单任务绑定执行超时(55s)");

        // 如果 type=add 因已有记录报错，则自动回退到 type=edit 覆盖保存一次
        if (
          !result.ok &&
          result.status !== "NEED_LOGIN" &&
          /已存在|重复|已经设置|已设置/.test(result.message || "")
        ) {
          result = await withHardTimeout(runBindInPage(task, "edit"), 55000, "覆盖修改执行超时(55s)");
        }
      } catch (taskErr) {
        result = {
          ok: false,
          status: "ERROR",
          message: \`扩展执行异常：\${taskErr instanceof Error ? taskErr.message : String(taskErr)}\`,
        };
      }

      const reportData = await callErp(cfg, {
        action: "report",
        taskId: task.id,
        productId: task.productId,
        status: result.status,
        message: result.message,
        loggedIn: result.loggedIn,
        accountName: result.accountName,
        version: EXT_VERSION,
      });

      await chrome.storage.local.set({
        lastStatus: {
          checkedAt: new Date().toISOString(),
          loggedIn: typeof result.loggedIn === "boolean" ? result.loggedIn : null,
          accountName: result.accountName || "",
          note: reportData?.finalMessage || result.message,
        },
      });

      if (result.status === "NEED_LOGIN") {
        await closeWorkerTabIfIdle();
        break;
      }
    }

    return { ok: true, processed };
  } catch (e) {
    await chrome.storage.local.set({
      lastStatus: {
        checkedAt: new Date().toISOString(),
        loggedIn: null,
        accountName: "",
        note: \`通信错误：\${e instanceof Error ? e.message : String(e)}\`,
      },
    });
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    await closeWorkerTabIfIdle();
    isBusy = false;
    busySince = 0;
  }
}

chrome.alarms.get("erpBindPoll", (existing) => {
  if (!existing) {
    chrome.alarms.create("erpBindPoll", { periodInMinutes: 0.5 });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("erpBindPoll", { periodInMinutes: 0.5 });
  getConfig().then(() => pollOnce(false));
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("erpBindPoll", { periodInMinutes: 0.5 });
  pollOnce(false);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "erpBindPoll") {
    pollOnce(false);
  }
});

// 每次重启后补设 6 秒短循环定时器（Service Worker 活跃期间快速响应）
setInterval(() => {
  pollOnce(false);
}, DEFAULT_POLL_SEC * 1000);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "getState") {
    getConfig().then((cfg) => sendResponse({ ok: true, cfg }));
    return true;
  }
  if (msg?.type === "saveConfig") {
    chrome.storage.local
      .set({
        erpUrl: String(msg.erpUrl || "").replace(/\\/+$/, ""),
        token: String(msg.token || "").trim(),
        enabled: Boolean(msg.enabled),
      })
      .then(() => pollOnce(false))
      .then((res) => sendResponse({ ok: true, res }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg?.type === "pollNow") {
    pollOnce(Boolean(msg.checkLogin))
      .then((res) => getConfig().then((cfg) => sendResponse({ ok: true, res, cfg })))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
});
`;

const POPUP_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>闲管家ERP自动绑定助手</title>
  <style>
    body { width: 320px; font-family: system-ui, -apple-system, sans-serif; padding: 14px; margin: 0; color: #111827; font-size: 13px; }
    h3 { margin: 0 0 10px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
    .badge { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: #eef2ff; color: #3730a3; }
    .field { margin-bottom: 9px; }
    label { display: block; font-size: 11px; color: #4b5563; margin-bottom: 3px; }
    input[type="text"], input[type="password"] { width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 12px; }
    .row { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
    button { flex: 1; padding: 7px 8px; border: 1px solid #d1d5db; border-radius: 6px; background: #fff; cursor: pointer; font-size: 12px; font-weight: 500; }
    button.primary { background: #111827; color: #fff; border-color: #111827; }
    .status { margin-top: 10px; padding: 8px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 12px; line-height: 1.45; }
    .check { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; }
  </style>
</head>
<body>
  <h3>闲管家自动绑定助手 <span id="badge" class="badge">就绪</span></h3>
  <div class="field">
    <label>ERP 服务地址</label>
    <input id="erpUrl" type="text" placeholder="http://192.168.100.4:3000" />
  </div>
  <div class="field">
    <label>配对密钥 Token</label>
    <input id="token" type="password" />
  </div>
  <label class="check">
    <input id="enabled" type="checkbox" checked />
    自动轮询并绑定 ERP 队列
  </label>
  <div class="row">
    <button id="saveBtn" class="primary">保存</button>
    <button id="pollBtn">检测登录/执行</button>
  </div>
  <div class="row">
    <button id="openGoofishBtn">打开闲管家</button>
    <button id="openErpBtn">打开 ERP</button>
  </div>
  <div id="statusBox" class="status">正在读取状态...</div>
  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `function renderState(cfg) {
  document.getElementById("erpUrl").value = cfg.erpUrl || "";
  document.getElementById("token").value = cfg.token || "";
  document.getElementById("enabled").checked = cfg.enabled !== false;
  const badge = document.getElementById("badge");
  const st = cfg.lastStatus;
  if (st?.loggedIn === true) {
    badge.textContent = st.accountName ? \`已登录 \${st.accountName}\` : "已登录";
    badge.style.background = "#dcfce7";
    badge.style.color = "#166534";
  } else if (st?.loggedIn === false) {
    badge.textContent = "未登录闲管家";
    badge.style.background = "#fee2e2";
    badge.style.color = "#991b1b";
  } else {
    badge.textContent = cfg.enabled ? "运行中" : "已暂停";
  }
  document.getElementById("statusBox").textContent = st
    ? \`[\${new Date(st.checkedAt).toLocaleTimeString()}] \${st.note}\`
    : "点击「检测登录/执行」可立即检查闲管家登录并跑队列";
}

chrome.runtime.sendMessage({ type: "getState" }, (res) => {
  if (res?.ok) renderState(res.cfg);
});

document.getElementById("saveBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage(
    {
      type: "saveConfig",
      erpUrl: document.getElementById("erpUrl").value.trim(),
      token: document.getElementById("token").value.trim(),
      enabled: document.getElementById("enabled").checked,
    },
    () => chrome.runtime.sendMessage({ type: "getState" }, (r) => r?.ok && renderState(r.cfg))
  );
});

document.getElementById("pollBtn").addEventListener("click", () => {
  document.getElementById("statusBox").textContent = "正在检测登录并处理任务...";
  chrome.runtime.sendMessage({ type: "pollNow", checkLogin: true }, (res) => {
    if (res?.cfg) renderState(res.cfg);
  });
});

document.getElementById("openGoofishBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: "https://www.goofish.pro/login" });
});

document.getElementById("openErpBtn").addEventListener("click", () => {
  const u = document.getElementById("erpUrl").value.trim();
  if (u) chrome.tabs.create({ url: \`\${u}/products\` });
});
`;

export function buildAutoBindExtensionZip(erpOrigin: string, token: string): Buffer {
  const cleanOrigin = erpOrigin.replace(/\/+$/, "");
  const configJson = JSON.stringify(
    {
      erpUrl: cleanOrigin,
      token,
      pollIntervalSec: 5,
      enabled: true,
    },
    null,
    2
  );

  const readme = `闲管家 ERP 自动绑定助手（Chrome 扩展安装步骤）
====================================================
1. 将本压缩包完整解压到一个固定文件夹（如 D:\\goofish-ext）。
2. 在 Chrome 浏览器地址栏打开 chrome://extensions 。
3. 打开右上角「开发者模式」开关。
4. 点击「加载已解压的扩展程序」，选择刚才解压出来的文件夹。
5. 本压缩包已预配置好：
   - ERP 地址：${cleanOrigin}
   - 配对密钥：已自动内置
6. 只要你的 Chrome 里正常微信扫码登录过 https://www.goofish.pro ，
   你在 ERP 商品页面点击「绑定发卡并上架」，扩展就会自动完成网页后台绑定并回传触发上架。

支持两种自动发货模式：
- 无卡消息自动发货：自动勾选「无卡」+「闲鱼消息」+「自动执行无需物流发货」，并把发货附言粘贴到「发货附言」输入框后保存。
- 卡种/发卡组合绑定：自动选择「单卡种」或「发卡组合」并绑定对应内容模板后保存。
`;

  const icon48 = createSolidPng(48, 17, 24, 39);
  const icon128 = createSolidPng(128, 17, 24, 39);

  return buildZipBuffer([
    { name: "goofish-erp-auto-bind/manifest.json", content: MANIFEST_JSON },
    { name: "goofish-erp-auto-bind/config.json", content: configJson },
    { name: "goofish-erp-auto-bind/background.js", content: BACKGROUND_JS },
    { name: "goofish-erp-auto-bind/popup.html", content: POPUP_HTML },
    { name: "goofish-erp-auto-bind/popup.js", content: POPUP_JS },
    { name: "goofish-erp-auto-bind/icon48.png", content: icon48 },
    { name: "goofish-erp-auto-bind/icon128.png", content: icon128 },
    { name: "goofish-erp-auto-bind/安装说明.txt", content: readme },
  ]);
}
