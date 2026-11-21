import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Surface, Button } from "@dancingai/ui";
import { installStyles } from "@dancingai/ui/styles";
import { createBrowserDevtoolsTransport } from "@dancingai/inspection-client-transport";
import { ObservationViewer, INSPECTION_EXPERIENCE_STYLES } from "@dancingai/inspection-page-ui/experience";
import { createInspectionInvestigation } from "@dancingai/inspection-workspace/investigation";
import { InvestigationWorkspace, INVESTIGATION_WORKSPACE_STYLES } from "@dancingai/inspection-workspace/react/experience";
import input from "./input.json";

const requests = [];
const transport = createBrowserDevtoolsTransport({ url: input.url });
const request = transport.request.bind(transport);
const fixture = { hold: false, release: null, visible: null, ready: false };
transport.request = async (value) => {
  requests.push(value);
  const result = await request(value);
  if (fixture.hold && value.method === "invoke_component_operation") {
    await new Promise((resolve) => { fixture.release = resolve; });
  }
  return result;
};
await transport.connect();
let current = true;
const investigation = createInspectionInvestigation({
  transport, session: input.session, runtimeInfo: input.info, isCurrent: () => current,
});
const pageTarget = { key: input.session.id, kind: "page", label: "计数器演示页面", location: "自有临时 React Runtime", identity: [{ label: "Session", value: input.session.id }, { label: "Project", value: input.session.projectId }] };
const shadow = new URLSearchParams(location.search).has("shadow");
const mount = document.getElementById("root");
const styleRoot = shadow ? mount.attachShadow({ mode: "closed" }) : document;
const styleLease = installStyles(styleRoot);
const style = document.createElement("style");
style.textContent = INSPECTION_EXPERIENCE_STYLES + INVESTIGATION_WORKSPACE_STYLES;
(shadow ? styleRoot : document.head).append(style);
const container = shadow ? styleRoot.appendChild(document.createElement("div")) : mount;
const root = createRoot(container);
function App() {
  const [visible, setVisible] = useState(true);
  const [narrow, setNarrow] = useState(false);
  const [dark, setDark] = useState(false);
  const [observation, setObservation] = useState(null);
  fixture.visible = setVisible;
  fixture.narrow = setNarrow;
  fixture.dark = setDark;
  fixture.retain = () => {
    const snapshot = investigation.getSnapshot();
    const state = snapshot.components.componentState;
    if (state.status !== "ready") throw new Error("Read a real state before retaining it");
    setObservation({ key: "original-state", title: "原状态观察", target: pageTarget,
      capturedAt: new Date().toISOString(), provenance: "本次对原 Runtime 的显式状态读取；副本仅留在这个演示宿主内存。",
      retention: "temporary", content: { status: "ready", kind: "text", text: JSON.stringify(state.data, null, 2) }, gaps: ["没有采集截图；没有保存用户反馈。"] });
  };
  return <Surface theme={dark ? "dark" : "light"} style={{ padding: 20, minHeight: "100vh" }}>
    <header><h1>独立组件调查</h1><p>实际 React Runtime · 临时测试数据</p></header>
    <Button onClick={() => setVisible(!visible)}>{visible ? "暂时离开调查" : "返回调查"}</Button>
    {visible && <InvestigationWorkspace investigation={investigation} pageTarget={pageTarget} narrow={narrow}
      copyIdentity={(text) => { fixture.copied = text; return Promise.resolve(); }}
      originalScene={observation && <ObservationViewer observation={observation} />} />}
  </Surface>;
}
root.render(<App />);
const off = transport.subscribeConnection((snapshot) => {
  if (snapshot.status !== "connected") { current = false; investigation.dispose(); }
});
Object.assign(fixture, { requests, investigation, styleRoot, ready: true,
  revoke() { current = false; investigation.dispose(); },
  dispose() { root.unmount(); off(); investigation.dispose(); transport.dispose(); styleLease.release(); style.remove(); },
});
window.fixture = fixture;
addEventListener("pagehide", fixture.dispose, { once: true });
