/** @aiPurpose Compose canonical compact controls into prototype-specific semantic regions and code-native evidence illustrations. */
import type { ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Search,
  SlidersHorizontal,
  PanelRightClose,
  MessageSquare,
  CheckCircle2,
  Clock3,
  CircleDot,
  Code2,
  Layers,
  Image,
  FileCode2,
  ExternalLink,
} from "lucide-react";
import { Button, IconButton, StatusIndicator } from "@dancingai/ui";
import { statuses, type FeedbackStatus } from "./model";
export { Button, IconButton };
/** @aiPurpose Render a named task heading with its primary actions. @aiUsage Supply short task context, not help copy. */
export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{actions}</div>
    </header>
  );
}
/** @aiPurpose Keep task facts aligned within a compact panel. @aiUsage Action is contextual to the named panel. */
export function Panel({
  title,
  meta,
  action,
  children,
  className = "",
  "data-ui-block": blockId,
}: {
  "data-ui-block"?: string;
  title: string;
  meta?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`} data-ui-block={blockId}>
      <header className="panel-heading">
        <h2>
          {title}
          {meta && <span>{meta}</span>}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}
/** @aiPurpose Display text-supported status semantics. @aiUsage Ordinary status and human verification remain distinct facts. */
export function Status({ status }: { status: FeedbackStatus }) {
  const Icon =
    status === "open"
      ? CircleDot
      : status === "addressed"
        ? Clock3
        : CheckCircle2;
  return <StatusIndicator className="status" label={statuses[status]} icon={<Icon />}
    tone={status === "open" ? "info" : status === "addressed" ? "warning" : "success"} />;
}
/** @aiPurpose Show concise metadata with a consistent alignment. @aiUsage Children provide exact identity or value. */
export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
/** @aiPurpose Provide a labeled local search control. @aiUsage State and collection scope belong to the caller. */
export function SearchField({
  value,
  onChange,
  placeholder = "搜索当前范围",
  label = "搜索",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <label className="search-field">
      <Search />
      <input
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <kbd>⌕</kbd>
    </label>
  );
}
/** @aiPurpose Provide representative, explicitly reconstructed visual context without claiming captured browser pixels. @aiUsage Use compact for evidence rails. */
export function EvidencePreview({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`evidence-preview ${compact ? "compact" : ""}`}
      aria-label="Reading Room 页面示意，非真实截图"
    >
      <div className="preview-browser">
        <span />
        <span />
        <span />
        <small>reading-room / library</small>
        <ExternalLink />
      </div>
      <div className="preview-app">
        <div className="preview-brand">
          <span className="preview-mark">r.</span> reading room{" "}
          <span className="preview-menu">Library　 Collections　 About</span>
        </div>
        <div className="preview-content">
          <small>YOUR NEXT CHAPTER</small>
          <h3>
            A little room
            <br />
            for a good book.
          </h3>
          <p>慢一点，读进生活里。</p>
          <div className="preview-filter">
            <span>Search your library...</span>
            <SlidersHorizontal />
          </div>
          <div className="preview-covers">
            <div className="book-cover cover-sage">
              <small>THE ART OF</small>
              <strong>
                Slow
                <br />
                Living
              </strong>
              <span>quiet moments, everyday</span>
            </div>
            <div className="book-cover cover-sand">
              <small>NOTES ON</small>
              <strong>
                Ordinary
                <br />
                Days
              </strong>
              <span>a collection of small things</span>
            </div>
            <div className="book-cover cover-rose">
              <small>A FIELD GUIDE TO</small>
              <strong>
                Finding
                <br />
                Wonder
              </strong>
              <span>look a little closer</span>
            </div>
          </div>
        </div>
        <div className="preview-selection">
          <span>FilterToolbar</span>
        </div>
      </div>
      <div className="preview-caption">
        <Image /> 重建示意 · 采集样本 390 × 844
      </div>
    </div>
  );
}
/** @aiPurpose Keep object relations readable as labeled links rather than a misleading containment tree. @aiUsage Each relation identifies its own navigation handler. */
export function RelationLink({
  icon: Icon = Layers,
  label,
  meta,
  onClick,
}: {
  icon?: typeof Layers;
  label: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button className="relation-link" onClick={onClick}>
      <span className="relation-icon">
        <Icon />
      </span>
      <span>
        <strong>{label}</strong>
        <small>{meta}</small>
      </span>
      <ChevronRight />
    </button>
  );
}
/** @aiPurpose Display scoped empty results with a real recovery control. @aiUsage Do not use missing-result UI for a failed read. */
export function EmptyResult({ clear }: { clear: () => void }) {
  return (
    <div className="empty-result">
      <Search />
      <strong>没有匹配的结果</strong>
      <p>试试其他关键词，或清除当前条件。</p>
      <Button onClick={clear}>清除筛选</Button>
    </div>
  );
}
