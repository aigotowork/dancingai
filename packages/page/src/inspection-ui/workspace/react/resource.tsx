import { Button, IconButton, Spinner } from "../../presentation/foundation/index.js";
import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

type DevtoolsCapabilityId = string;

import type {
  IssueCapabilityView as DevtoolsCapabilityViewModel,
  IssueWorkspaceView as DevtoolsViewModel,
} from "../model.js";

export function ResourceState({
  action,
  actionLabel,
  children,
  message,
  status,
}: {
  readonly action?: () => void;
  readonly actionLabel?: string;
  readonly children?: ReactNode;
  readonly message: string;
  readonly status: string;
}) {
  return (
    <div
      className="dai-standalone-resource dai-standalone-resource--workbench"
      data-state={status}
      role={status === "error" ? "alert" : "status"}
    >
      {status === "loading" ? (
        <Spinner label="Loading" />
      ) : (
        <span aria-hidden="true" className="dai-standalone-resource__mark" />
      )}
      <div>
        <p>{message}</p>
        {children}
        {action !== undefined && actionLabel !== undefined && (
          <Button className="dai-standalone-inline-action" onClick={action}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

export function CapabilityState({
  capability,
  label,
}: {
  readonly capability: DevtoolsCapabilityViewModel;
  readonly label: string;
}) {
  const missing = capability.missingRuntimeCapabilities.join(", ");
  const message =
    capability.status === "disconnected"
      ? `${label} is disconnected.`
      : capability.status === "requires-session"
        ? `Choose a runtime to use ${label.toLocaleLowerCase()}.`
        : capability.status === "runtime-pending"
          ? `Runtime support for ${label.toLocaleLowerCase()} is still loading.`
          : `${label} is unavailable${missing ? `: ${missing}` : "."}`;
  return <ResourceState message={message} status="unavailable" />;
}

export function capability(
  viewModel: Pick<DevtoolsViewModel, "capabilities">,
  id: DevtoolsCapabilityId,
): DevtoolsCapabilityViewModel {
  const result = viewModel.capabilities.find((item) => item.id === id);
  if (result === undefined) throw new Error(`Missing DevTools capability projection: ${id}`);
  return result;
}

export function FeatureSection({
  children,
  title,
}: {
  readonly children: ReactNode;
  readonly title: string;
}) {
  return (
    <section className="dai-standalone-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function FeatureToolbar({
  label,
  onRefresh,
}: {
  readonly label: string;
  readonly onRefresh: () => void;
}) {
  return (
    <div className="dai-standalone-feature-toolbar">
      <span>{label}</span>
      <IconButton icon={RefreshCw} label="Refresh" onClick={onRefresh} />
    </div>
  );
}

export function formatTimestamp(value: number): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export function formatValue(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

export function formatSource(source: { readonly file: string; readonly line: number }): string {
  const separator = Math.max(source.file.lastIndexOf("/"), source.file.lastIndexOf("\\"));
  const file = separator < 0 ? source.file : source.file.slice(separator + 1);
  return `${file}:${source.line}`;
}
