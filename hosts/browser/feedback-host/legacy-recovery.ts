/** @aiPurpose Show original intent facts separately from historical provider observations. */
import { createBrowserRecoveryPort } from "@dancingai/feedback-native";
import type { BrowserRecoverySession, BrowserProjectProfile } from "@dancingai/feedback-native";
import { nativeRuntime } from "./native-runtime.js";
import { configuration } from "../profiles/native/configuration.js";
const port = createBrowserRecoveryPort({ ...configuration, runtime: nativeRuntime() });
let profiles: readonly BrowserProjectProfile[] = [],
  session: BrowserRecoverySession | undefined,
  busy = false,
  disposed = false;
const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
const output = (id: string, text: string) => {
  document.getElementById(id)!.textContent = text;
};
function show(result: unknown) {
  output("result", JSON.stringify(result, null, 2) ?? "");
  output("status", typeof result === "string" ? result : "读取完成。");
  if (result && typeof result === "object" && "ok" in result && !result.ok) {
    output("status", "本次读取未完成；原记录保持不变。");
  }
}
function observation(result: Awaited<ReturnType<BrowserRecoverySession["call"]>>) {
  const panel = document.getElementById("observation")!;
  panel.hidden = true;
  if (
    !result.ok ||
    !result.value ||
    typeof result.value !== "object" ||
    !("record" in result.value) ||
    !("provider" in result.value)
  )
    return;
  const { record, provider } = result.value;
  if (!record || !("inspection" in record) || !provider || !("state" in provider)) return;
  panel.hidden = false;
  output("original-command", `${record.key.operation} · ${record.key.clientMutationId}`);
  output(
    "local-state",
    record.inspection.outcome?.status === "committed"
      ? "原本地记录已确认提交"
      : record.inspection.outcome?.status === "rejected"
        ? "原本地记录已拒绝"
        : record.inspection.dispatch === "dispatched"
          ? "已发出，原本地结果仍未确认"
          : "已有准备记录，未记录发出",
  );
  output(
    "provider-state",
    provider.state === "recorded"
      ? "在所选历史副本中找到原回执"
      : provider.state === "unknown"
        ? "所选副本未保留原回执"
        : "原历史副本不可用",
  );
  output(
    "meaning",
    provider.state === "recorded"
      ? "此回执与原命令键和请求一致。本地记录仍保留原状态；本次核对没有重新执行或写入恢复记录。"
      : "无法据此判断原操作未执行。请保留原引用与原资源，勿再次提交。",
  );
}
function controls() {
  for (const id of ["discover", "connect", "close", "pending", "recover", "receipt"]) {
    const button = document.getElementById(id) as HTMLButtonElement;
    button.disabled =
      busy ||
      disposed ||
      (["pending", "recover", "receipt", "close"].includes(id) && !session) ||
      (id === "connect" && !profiles.length);
  }
}
function action(id: string, run: () => Promise<unknown>) {
  document.getElementById(id)!.addEventListener("click", () => {
    if (busy || disposed) return;
    busy = true;
    controls();
    document.getElementById("observation")!.hidden = true;
    show("正在读取原记录…");
    void run()
      .then(
        (result) => {
          if (!disposed) show(result);
        },
        (error) => {
          if (!disposed) show(String(error));
        },
      )
      .finally(() => {
        busy = false;
        controls();
      });
  });
}
function family(): "registration" | "review" | "native" {
  const selected = value("operation");
  if (selected !== "registration" && selected !== "review" && selected !== "native")
    throw new Error("请明确选择原记录类别");
  return selected;
}
action("discover", async () => {
  const result = await port.listProfiles();
  if (result.ok) {
    profiles = result.value;
    document.getElementById("profiles")!.replaceChildren(
      ...profiles.map((profile) => {
        const option = document.createElement("option");
        option.value = profile.id;
        option.textContent = `${profile.label} · ${profile.target.dataDir}`;
        return option;
      }),
    );
  }
  return result;
});
action("connect", async () => {
  const original = session;
  session = undefined;
  document.getElementById("originals")!.replaceChildren();
  (document.getElementById("reference") as HTMLInputElement).value = "";
  await original?.close();
  const profile = profiles.find((profile) => profile.id === value("profiles"));
  if (!profile) throw new Error("请先读取原配置");
  const result = await port.acquire(profile);
  if (result.ok) {
    if (disposed) {
      await result.value.close();
      return;
    }
    session = result.value;
    output("connection", `${profile.label} · ${profile.target.dataDir}`);
    session.invalidated.addEventListener(
      "abort",
      () => {
        if (session === result.value) {
          session = undefined;
          output("connection", "连接已结束");
          controls();
        }
      },
      { once: true },
    );
  }
  return result.ok ? { ok: true, target: result.value.target } : result;
});
action("pending", async () => {
  const result = await session!.call("list", family());
  if (result.ok)
    document.getElementById("originals")!.replaceChildren(
      ...result.value.map((item) => {
        const button = document.createElement("button");
        button.textContent = `${item.record.key.operation} · ${item.reference}`;
        button.addEventListener("click", () => {
          (document.getElementById("reference") as HTMLInputElement).value = item.reference;
        });
        return button;
      }),
    );
  return result;
});
action("recover", async () => {
  const result = await session!.call("observe", family(), value("reference"));
  observation(result);
  return result;
});
action("receipt", async () => session!.call("lookupReceipt", JSON.parse(value("key"))));
action("close", async () => {
  const original = session;
  session = undefined;
  output("connection", "连接已关闭");
  return original?.close();
});
window.addEventListener("pagehide", () => {
  disposed = true;
  const original = session;
  session = undefined;
  void original?.close();
});
controls();

document.getElementById("operation")!.addEventListener("change", () => {
  document.getElementById("originals")!.replaceChildren();
  (document.getElementById("reference") as HTMLInputElement).value = "";
  document.getElementById("observation")!.hidden = true;
});
