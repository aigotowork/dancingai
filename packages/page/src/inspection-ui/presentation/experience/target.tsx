/** @aiPurpose Explain an original target separately from host-verified current availability. */

import { Badge, Button, Disclosure } from "@dancingai/ui";
import { useEffect, useRef, useState } from "react";
import type { TargetSummaryProps } from "./contracts.js";

const kindLabels = {
  page: "页面",
  component: "组件",
  region: "区域",
  text: "文字",
  file: "文件",
  resource: "资源",
};

/** @aiPurpose Present human-readable target context and discoverable exact identity.
 * @aiUsage Host supplies availability and optional current locate/clipboard actions; no reads, selection or access acquisition occur on mount. */
export function TargetSummary(props: TargetSummaryProps) {
  return <TargetDetails key={props.target.key} {...props} />;
}

function TargetDetails({
  target,
  availability,
  availabilityLabel,
  locate,
  copyIdentity,
}: TargetSummaryProps) {
  const [copy, setCopy] = useState<"idle" | "pending" | "copied" | "failed">("idle");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const copyText = () => {
    if (!copyIdentity || copy === "pending") return;
    setCopy("pending");
    const text = target.identity.map(({ label, value }) => `${label}: ${value}`).join("\n");
    void Promise.resolve()
      .then(() => copyIdentity(text))
      .then(
        () => {
          if (active.current) setCopy("copied");
        },
        () => {
          if (active.current) setCopy("failed");
        },
      );
  };
  const disabled = availability.status !== "current" || locate?.disabledReason !== undefined;
  return (
    <section className="ifx-target" aria-label="目标">
      <header>
        <div>
          <span className="ifx-caption">{kindLabels[target.kind]}</span>
          <h3>{target.label}</h3>
        </div>
        <Badge tone={availability.status === "current" ? "success" : "warning"}>
          {availabilityLabel ??
            (availability.status === "current"
              ? "当前可检查"
              : availability.status === "unavailable"
                ? "当前不可检查"
                : "待核实当前对象")}
        </Badge>
      </header>
      {target.location && <p className="ifx-location">{target.location}</p>}
      <p>{availability.message}</p>
      {locate && (
        <div>
          <Button
            disabled={disabled}
            onClick={() => {
              if (!disabled) locate.run();
            }}
          >
            {locate.label}
          </Button>
          {locate.disabledReason && <p>{locate.disabledReason}</p>}
        </div>
      )}
      <Disclosure summary="技术身份与来源">
        <dl>
          {target.identity.map(({ label, value }, index) => (
            <div key={`${index}:${label}`}>
              <dt>{label}</dt>
              <dd>
                <code>{value}</code>
              </dd>
            </div>
          ))}
        </dl>
        {copyIdentity && (
          <Button disabled={copy === "pending"} onClick={copyText}>
            复制技术身份
          </Button>
        )}
        {copy !== "idle" && (
          <output>
            {copy === "copied"
              ? "已复制"
              : copy === "failed"
                ? "未能复制，可选择上方文字复制。"
                : "正在复制…"}
          </output>
        )}
      </Disclosure>
    </section>
  );
}
