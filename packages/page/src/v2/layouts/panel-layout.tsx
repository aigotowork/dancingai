/** @aiPurpose Arrange the floating tool shell, workspace regions and independent dialogs. */
import type {CSSProperties, ReactNode, Ref} from "react";

export interface PanelLayoutProps {
  shellRef: Ref<HTMLDivElement>; className: string; style: CSSProperties;
  resizeControls: ReactNode; toolbar: ReactNode; selection: ReactNode;
  overlays: ReactNode; children: ReactNode;
}
/** @aiUsage Caller owns drag/resize state and events; this shell keeps dialogs outside the collapsible workspace. */
export function PanelLayout({shellRef, className, style, resizeControls, toolbar, selection, overlays, children}: PanelLayoutProps) {
  return <div ref={shellRef} className={className} style={style}>
    {resizeControls}{toolbar}{selection}{children}{overlays}
  </div>;
}

/** @aiPurpose Keep status, target tools and task navigation above the scrolling task; submission stays below it. */
export function PanelWorkspaceLayout({hidden, status, target, navigation, footer, children}: {
  hidden: boolean; status: ReactNode; target: ReactNode; navigation: ReactNode;
  footer: ReactNode; children: ReactNode;
}) {
  return <div hidden={hidden} className="dv-workspace" role="region" aria-label="页面反馈工作区">
    {status}{target}{navigation}
    <div className="dv-body">{children}</div>
    {footer}
  </div>;
}
