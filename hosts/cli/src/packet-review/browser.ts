/// <reference lib="dom" />
/** @aiPurpose Owns filter, selection and detail composition for the generated local Packet review. */
import type { PacketInspectionReport } from "@icomment/sources/cli";

/** @aiPurpose Mounts native review controls using text-only DOM operations. @aiUsage Serialize this self-contained function into the generated HTML; it reads only embedded verified data and performs no IO. */
export function mountReview(): void {
  type Verified = Extract<PacketInspectionReport, { integrity: "verified" }>;
  const data = JSON.parse(document.getElementById("packet-data")!.textContent!) as Pick<Verified, "manifest" | "slots" | "evidence">;
  const get = (id: string) => document.getElementById(id)!;
  const search = get("search") as HTMLInputElement, resource = get("resource") as HTMLSelectElement, state = get("state") as HTMLSelectElement;
  const detail = get("detail"), list = get("items"), packet = data.manifest.packet;
  const node = (tag: string, text?: string, className?: string) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const raw = (value: unknown) => node("pre", JSON.stringify(value, null, 2));
  const disclosure = (title: string, value: unknown) => { const element = node("details"); element.append(node("summary", title), raw(value)); return element; };
  const facts = (entries: readonly (readonly [string, unknown])[]) => {
    const element = node("dl");
    for (const [label, value] of entries) element.append(node("dt", label), node("dd", value === undefined ? "未记录" : String(value)));
    return element;
  };
  const evidenceByItem = new Map<string, Verified["evidence"][number][]>();
  for (const evidence of data.evidence) { const entries = evidenceByItem.get(evidence.itemId) ?? []; entries.push(evidence); evidenceByItem.set(evidence.itemId, entries); }
  const rows = data.slots.map((slot, index) => {
    const evidence = evidenceByItem.get(slot.itemId) ?? [];
    const item = slot.status === "item" ? slot.item : undefined;
    return { slot, index, evidence, item, resource: item?.target.resourceId ?? "(资源不可用)",
      gaps: slot.gaps.length > 0 || evidence.some(value => !["available-content", "available-bytes"].includes(value.status)),
      searchable: JSON.stringify([slot, evidence]).toLocaleLowerCase() };
  });
  let selected = rows[0]?.index;
  get("summary").append(node("p", data.manifest.scopeCompleteness === "complete" ? "已核验 · 完整 read-view" : "已核验 · 部分可读，保留缺口", data.manifest.scopeCompleteness === "partial" ? "warning" : "banner"),
    facts([["Packet", packet.packetId], ["固定时间", packet.createdAt], ["导出观察时间", data.manifest.observedAt], ["条目数", rows.length]]));
  get("packet-facts").append(raw(packet));
  for (const value of new Set(rows.map(row => row.resource))) { const option = document.createElement("option"); option.value = value; option.textContent = value; resource.append(option); }
  function show(row: typeof rows[number]): void {
    detail.replaceChildren(node("h2", "条目 " + (row.index + 1)));
    detail.append(facts([["Item", row.slot.itemId]]));
    const frozen = packet.sourceSnapshot[row.index]!;
    detail.append(facts([["固定 Annotation", frozen.annotationId], ["固定版本", frozen.version], ["固定目标 revision", frozen.targetRevisionId]]));
    if (row.slot.gaps.length) { const gaps = node("section", undefined, "warning"); gaps.append(node("h3", "原位缺口")); for (const gap of row.slot.gaps) gaps.append(node("p", gap.code + " · " + gap.description), disclosure("缺口完整记录", gap)); detail.append(gaps); }
    if (!row.item) { detail.append(node("p", "该位置正文不可用；未使用当前 annotation 替换。", "warning")); return; }
    const item = row.item, annotation = item.annotation;
    const body = node("section"); body.append(node("h3", "固定历史正文"), node("div", annotation.body.text, "body"));
    if (annotation.body.template) body.append(disclosure("历史模板与字段", annotation.body.template));
    const identity = node("section"); identity.append(node("h3", "精确历史身份"), facts([
      ["Annotation", annotation.annotationId], ["版本", annotation.version], ["Body version", annotation.body.bodyVersionId], ["目标 revision", item.target.revisionId],
      ["Resource", item.target.resourceId], ["Thread", annotation.threadId], ["Workflow", annotation.workflow], ["Priority", annotation.priority],
    ]), disclosure("目标与定位记录", item.target), disclosure("完整历史条目", item));
    const thread = node("section"); thread.append(node("h3", "固定历史线程"), node("p", "来自本包的冻结内容；未查询当前线程。", "muted"));
    if (!item.thread.length) thread.append(node("p", "没有打包的历史消息。")); else for (const message of item.thread) thread.append(raw(message));
    const evidence = node("section"); evidence.append(node("h3", "历史证据"));
    if (!row.evidence.length) evidence.append(node("p", "此条目未记录证据。"));
    for (const entry of row.evidence) {
      const card = node("details"); card.setAttribute("open", "");
      card.append(node("summary", entry.summary.evidenceId + " · " + entry.status), facts([["Evidence revision", entry.summary.revisionId], ["捕获完整度", entry.summary.completeness], ["Media type", entry.summary.mediaType]]));
      if (entry.status === "available-content") card.append(entry.content.kind === "inline-text" ? node("pre", entry.content.text) : raw(entry.content.value));
      else if (entry.status === "available-bytes") card.append(node("p", "字节已归档于原包：" + entry.path + "（本页面仅展示元数据）"));
      else card.append(node("p", "证据缺口：" + entry.status, "warning"));
      card.append(disclosure("完整证据记录与独立 revision", entry)); evidence.append(card);
    }
    detail.append(body, identity, thread, evidence);
  }
  function refresh(): void {
    const query = search.value.toLocaleLowerCase().trim();
    const visible = rows.filter(row => (!resource.value || row.resource === resource.value) && (!query || row.searchable.includes(query))
      && (!state.value || (state.value === "gaps" ? row.gaps : row.item !== undefined)));
    if (!visible.some(row => row.index === selected)) selected = visible[0]?.index;
    get("count").textContent = "显示 " + visible.length + " / " + rows.length + " 个条目 · 保留原始顺序";
    list.replaceChildren();
    if (!visible.length) {
      list.append(node("li", rows.length ? "没有匹配条目。" : "空 Packet。", "empty"));
      detail.replaceChildren(node("h2", rows.length ? "没有匹配条目" : "此 Packet 没有条目"), node("p", rows.length ? "修改关键字、资源或状态；也可重置筛选。" : "包已核验，原始 slot 列表为空。", "empty"));
      return;
    }
    for (const row of visible) {
      const button = document.createElement("button"); button.type = "button";
      button.dataset.index = String(row.index); button.setAttribute("aria-current", String(row.index === selected));
      button.append(node("span", (row.index + 1) + ". " + (row.item?.annotation.body.text.slice(0, 100) || row.slot.itemId)),
        node("small", row.resource), node("small", row.gaps ? "包含缺口" : "正文可读"));
      button.addEventListener("click", () => {
        selected = row.index;
        for (const sibling of Array.from(list.querySelectorAll("button"))) sibling.setAttribute("aria-current", String(sibling === button));
        show(row);
      });
      const li = node("li"); li.append(button); list.append(li);
    }
    show(visible.find(row => row.index === selected)!);
  }
  search.addEventListener("input", refresh); resource.addEventListener("change", refresh); state.addEventListener("change", refresh);
  get("reset").addEventListener("click", () => { search.value = ""; resource.value = ""; state.value = ""; refresh(); search.focus(); });
  refresh();
}
