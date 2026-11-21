import * as TabsPrimitive from "@radix-ui/react-tabs";
import { AlertCircle, CheckCircle2, CircleHelp, LoaderCircle, type LucideIcon } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
} from "react";

/** @aiPurpose Share scoped modal surfaces with both scene owners.
 * @aiUsage Import Dialog or Sheet here; their contracts live in modal.tsx. */
export { Dialog, type DialogProps, Sheet } from "./modal.js";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLButtonElement>;
  readonly variant?: "default" | "primary" | "quiet" | "danger";
}

/**
 * @aiPurpose Provide the shared action control for every DevTools surface.
 * @aiUsage Use for text actions and select a semantic variant for emphasis.
 */
export function Button({
  className,
  ref,
  type = "button",
  variant = "default",
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={joinClasses("dai-button", `dai-button--${variant}`, className)}
      ref={ref}
      type={type}
    />
  );
}

/**
 * @aiPurpose Communicate an in-flight request without shifting layout.
 * @aiUsage Render beside a loading label inside a resource or action; keep the label visible.
 */
export function Spinner({ label = "Loading" }: { readonly label?: string }) {
  return (
    <LoaderCircle
      aria-label={label}
      aria-hidden={label.length === 0 ? true : undefined}
      className="dai-spinner"
      role={label.length > 0 ? "status" : undefined}
      size={14}
      strokeWidth={2}
    />
  );
}

export interface IconButtonProps extends Omit<ButtonProps, "children"> {
  readonly icon: LucideIcon;
  readonly label: string;
}

/**
 * @aiPurpose Render a compact icon-only action with an accessible name.
 * @aiUsage Pass a Lucide icon and a human-readable label; the label is exposed as tooltip and aria-label.
 */
export function IconButton({ icon: Icon, label, className, ...props }: IconButtonProps) {
  return (
    <Button
      {...props}
      aria-label={label}
      className={joinClasses("dai-icon-button", className)}
      title={label}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
    </Button>
  );
}

export type StatusTone = "neutral" | "positive" | "warning" | "negative";

/**
 * @aiPurpose Show live connection or resource state using a consistent badge treatment.
 * @aiUsage Place beside the resource it describes and provide a short status phrase.
 */
export function Status({
  children,
  tone = "neutral",
}: {
  readonly children: ReactNode;
  readonly tone?: StatusTone;
}) {
  const Icon = tone === "positive" ? CheckCircle2 : tone === "negative" ? AlertCircle : CircleHelp;
  return (
    <output aria-atomic="true" aria-live="polite" className={`dai-status dai-status--${tone}`}>
      <Icon aria-hidden="true" size={14} strokeWidth={1.8} />
      {children}
    </output>
  );
}

/**
 * @aiPurpose Group a feature heading and its supporting content into a reusable panel.
 * @aiUsage Wrap a focused diagnostic section inside a workbench detail view.
 */
export function Panel({
  children,
  className,
  title,
  description,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly title?: string;
  readonly description?: string;
}) {
  return (
    <section className={joinClasses("dai-panel", className)}>
      {(title !== undefined || description !== undefined) && (
        <header className="dai-panel__header">
          <div>
            {title !== undefined && <h3 className="dai-panel__title">{title}</h3>}
            {description !== undefined && <p className="dai-panel__description">{description}</p>}
          </div>
        </header>
      )}
      <div className="dai-panel__content">{children}</div>
    </section>
  );
}

/**
 * @aiPurpose Display a compact semantic label for capabilities and counts.
 * @aiUsage Use for metadata that should scan independently from body copy.
 */
export function Badge({
  children,
  tone = "neutral",
}: {
  readonly children: ReactNode;
  readonly tone?: StatusTone;
}) {
  return <span className={`dai-badge dai-badge--${tone}`}>{children}</span>;
}

/** @aiPurpose Supply accessible controlled task navigation using the installed Radix contract.
 * @aiUsage Compose TabsList/Trigger/Content; onValueChange belongs to the scene and never performs implicit reads here. */
export function Tabs({ className, ...props }: ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root className={joinClasses("dai-tabs", className)} {...props} />;
}

/** @aiPurpose Group task choices with Radix roving keyboard focus.
 * @aiUsage Provide an aria-label and keep all TabsTrigger children inside the list. */
export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={joinClasses("dai-tabs-list", className)} {...props} />;
}

/** @aiPurpose Select one named panel with native button semantics and arrow-key navigation.
 * @aiUsage Use a stable value matching TabsContent and keep domain transitions in Tabs.onValueChange. */
export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger className={joinClasses("dai-tabs-trigger", className)} {...props} />
  );
}

/** @aiPurpose Preserve local draft and scroll state while switching related panels.
 * @aiUsage Match a TabsTrigger value; inactive content stays mounted and is hidden by scoped CSS. */
export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      forceMount
      {...props}
      className={joinClasses("dai-tabs-content", className)}
    />
  );
}

/** @aiPurpose Make deliberate task/result changes perceptible while preserving the child tree.
 * @aiUsage Change motionKey only on selection or confirmed outcomes, never typing; no provider or React key required.
 * @aiBehavior Cancels obsolete animation and stops immediately when reduced motion is requested. */
export function TaskTransition({
  motionKey,
  children,
  className,
}: {
  readonly motionKey: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = element.current;
    const media = node?.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!node?.animate || media?.matches) return;
    const animation = node.animate(
      [
        { opacity: 0.7, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { id: `dai-task-${motionKey}`, duration: 160, easing: "ease-out" },
    );
    const stop = () => animation.cancel();
    media?.addEventListener("change", stop);
    return () => {
      stop();
      media?.removeEventListener("change", stop);
    };
  }, [motionKey]);
  return (
    <div className={className} ref={element}>
      {children}
    </div>
  );
}

function joinClasses(...values: readonly (string | undefined)[]): string {
  return values
    .filter((value): value is string => value !== undefined && value.length > 0)
    .join(" ");
}
