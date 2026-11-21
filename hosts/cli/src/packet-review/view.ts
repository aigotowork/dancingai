/** @aiPurpose Composes a self-contained read-only Packet page with inert data and native local controls. */
import { createHash } from "node:crypto";
import type { PacketInspectionReport } from "@icomment/sources/cli";
import { mountReview } from "./browser.js";

const styles = `
:root{color-scheme:light;--background:#f4f5f7;--surface:#fff;--foreground:#172432;--muted:#526170;--primary:#174c83;--border:#c3ccd5;--warning:#70400b;--warning-bg:#fff3d6;--selected:#e6f0fc;--focus:#8142ba;--space:.75rem;--radius:.6rem;font:16px/1.55 system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--background);color:var(--foreground)}header,main,footer{max-width:1440px;margin:auto;padding:1.25rem 2rem}header{border-bottom:1px solid var(--border)}h1{font-size:1.65rem;margin:.25rem 0}h2{font-size:1.25rem;margin:.25rem 0 .8rem}h3{font-size:1.05rem}p{margin:.6rem 0}small,.muted{color:var(--muted)}.eyebrow{font-size:.8rem;font-weight:700;letter-spacing:.12em;color:var(--primary)}.banner{padding:.65rem 1rem;background:var(--selected);border-radius:var(--radius)}.warning{color:var(--warning);background:var(--warning-bg);padding:.7rem;border-radius:var(--radius)}.filters{display:flex;gap:var(--space);flex-wrap:wrap;align-items:end;margin-bottom:1rem}.filters label{display:grid;gap:.3rem;flex:1;min-width:10rem}.filters label:first-child{flex:2}.filters input,.filters select,button{font:inherit;border:1px solid var(--border);border-radius:.4rem;padding:.55rem .7rem;background:var(--surface);color:var(--foreground);min-height:44px;max-width:100%}button{cursor:pointer}button:hover{border-color:var(--primary)}:focus-visible{outline:3px solid var(--focus);outline-offset:3px}button[aria-current=true]{background:var(--selected);border-color:var(--primary)}.workspace{display:grid;grid-template-columns:minmax(14rem,22rem) minmax(0,1fr);gap:1.25rem;align-items:start}nav,.detail{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:1rem;min-width:0}nav{max-height:75vh;overflow:auto}nav ol{list-style:none;margin:0;padding:0}nav li+li{margin-top:.5rem}nav button{width:100%;text-align:left;display:grid;gap:.25rem;overflow-wrap:anywhere}nav small{font-size:.8rem}.detail>section+section{border-top:1px solid var(--border);margin-top:1.2rem;padding-top:1rem}pre,.body{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font:inherit;margin:.5rem 0}code{font-size:.85em}dl{display:grid;grid-template-columns:9rem minmax(0,1fr);gap:.25rem .75rem}dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}details{margin:.7rem 0}summary{cursor:pointer;padding:.35rem 0;color:var(--primary);min-height:44px}a{color:var(--primary)}[hidden]{display:none!important}.skip{display:inline-block;margin-bottom:.5rem}.empty{padding:1.5rem;text-align:center;color:var(--muted)}footer{font-size:.85rem;color:var(--muted)}
@media(max-width:720px){header,main,footer{padding:1rem}.workspace{grid-template-columns:1fr}nav{max-height:17rem}.filters label{min-width:100%}dl{grid-template-columns:1fr}dd{margin-bottom:.4rem}h1{font-size:1.4rem}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
`;

/** @aiPurpose Renders only verified report facts as an offline navigable HTML document. @aiUsage Obtain the report from public inspectPacketBundle; this renderer performs no IO and never creates value-derived links or executable markup. */
export function renderPacketReviewHtml(report: Extract<PacketInspectionReport, { integrity: "verified" }>): string {
  if (report.integrity !== "verified") throw new TypeError("Verified inspection required");
  const data = JSON.stringify({ manifest: report.manifest, slots: report.slots, evidence: report.evidence }).replace(/[<>&\u2028\u2029]/g, character => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
  const script = "(" + mountReview.toString() + ")();";
  const hash = createHash("sha256").update(script).digest("base64");
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-' + hash + '\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; font-src \'none\'; media-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">'
    + '<title>Packet 离线审阅</title><style>' + styles + '</style></head><body>'
    + '<header><div class="eyebrow">ICOMMENT · OFFLINE REVIEW</div><h1>固定 Packet 审阅</h1><div id="summary"></div><details><summary>Packet 身份与包级缺口</summary><div id="packet-facts"></div></details></header>'
    + '<main><noscript><p class="warning">此页面需要本地 JavaScript 才能交互阅读；也可阅读原包的 REVIEW.md。</p></noscript>'
    + '<div class="filters"><label>搜索正文、身份与证据<input id="search" type="search" placeholder="输入关键字" autocomplete="off"></label>'
    + '<label>资源<select id="resource"><option value="">全部资源</option></select></label>'
    + '<label>阅读状态<select id="state"><option value="">全部条目</option><option value="gaps">包含缺口</option><option value="readable">正文可读</option></select></label>'
    + '<button id="reset" type="button">重置筛选</button></div><p id="count" role="status" aria-live="polite"></p>'
    + '<div class="workspace"><nav aria-label="原始 Packet 条目"><a class="skip" href="#detail">跳至详情</a><ol id="items"></ol></nav>'
    + '<article id="detail" class="detail" tabindex="-1" aria-label="所选条目详情"></article></div></main>'
    + '<footer>离线只读 · 完整性验证仅证明包内一致性，不认证作者。所有正文、来源地址和证据均为不可执行文本。附件保留在原包中；本页不自动打开或获取外部内容。</footer>'
    + '<script id="packet-data" type="application/json">' + data + '</script><script>' + script + '</script></body></html>';
}
