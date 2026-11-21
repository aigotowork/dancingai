/** @aiPurpose Read original retained material with visible provenance, coverage and bitmap failures. */

import { Button } from "@dancingai/ui";
import { useState } from "react";
import type { InspectionObservationContent, ObservationViewerProps } from "./contracts.js";

/** @aiPurpose Keep the original observation readable independently of current Document availability.
 * @aiUsage Supply already-read content and host-owned URLs; the host owns URL release, retained access and any original-source navigation. */
export function ObservationViewer({ observation, openOriginal }: ObservationViewerProps) {
  const retention = {
    runtime: "仅由原 Runtime 暂存",
    saved: "已保存的原材料",
    temporary: "临时材料，尚未保存",
  }[observation.retention];
  const content = observation.content;
  return (
    <section className="ifx-observation" aria-label="原现场资料">
      <header>
        <h3>{observation.title}</h3>
        <span className="ifx-caption">{retention}</span>
      </header>
      <p>
        <strong>{observation.target.label}</strong> · {observation.capturedAt ?? "采集时间未提供"}
      </p>
      <p>{observation.provenance}</p>
      <ObservationContent
        key={`${observation.key}:${content.status === "ready" && content.kind === "image" ? content.url : content.status}`}
        content={content}
      />
      {observation.gaps.length > 0 && (
        <aside aria-label="资料缺口">
          <strong>资料缺口</strong>
          <ul>
            {Array.from(new Set(observation.gaps)).map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </aside>
      )}
      <p className="ifx-caption">
        这是原现场记录，不代表当前页面状态。查看资料不会重新采集，也不会改变反馈处理状态。
      </p>
      {openOriginal && (
        <div>
          <Button disabled={openOriginal.disabledReason !== undefined} onClick={openOriginal.run}>
            {openOriginal.label}
          </Button>
          {openOriginal.disabledReason && <p>{openOriginal.disabledReason}</p>}
        </div>
      )}
    </section>
  );
}

function ObservationContent({ content }: { readonly content: InspectionObservationContent }) {
  const [failed, setFailed] = useState(false);
  if (content.status !== "ready")
    return <p role={content.status === "error" ? "alert" : "status"}>{content.message}</p>;
  if (content.kind === "text") return <pre>{content.text}</pre>;
  if (failed) return <output>原图片无法读取；保留的来源与缺口仍可查看。</output>;
  return (
    <figure>
      <img src={content.url} alt={content.alt} onError={() => setFailed(true)} />
    </figure>
  );
}
