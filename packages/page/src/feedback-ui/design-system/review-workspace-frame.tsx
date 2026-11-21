/** @aiPurpose Provide the shared review layout without owning domain selection or data. */
import { useEffect, useRef, type ReactNode, type RefObject, type UIEventHandler } from "react";
import {Surface} from '@dancingai/ui';
import { ArrowLeftIcon } from "lucide-react";
import { Button } from "./ui/button.js";

export interface ReviewWorkspaceFrameProps {
  header: ReactNode;
  navigation: ReactNode;
  queue: ReactNode;
  detail: ReactNode;
  notice?: ReactNode;
  activePane: 'queue' | 'detail';
  onBackToQueue: () => void;
  queueLabel?: string;
  detailLabel?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  detailFocusRef?: RefObject<HTMLElement | null>;
  queueRegionRef?: RefObject<HTMLElement | null>;
  onQueueScroll?: UIEventHandler<HTMLElement>;
}

/**
 * @aiPurpose Arrange stable header, navigation, queue and detail regions for review.
 * @aiUsage Pass business Blocks as slots; control activePane in the Page and import tokens.css once.
 * @aiBehavior Narrow explicit pane changes move focus; resize never moves it. Hidden panels remain mounted.
 * @aiLayout Queue and detail scroll independently; below 60rem only the active pane is exposed.
 */
export function ReviewWorkspaceFrame({ header, navigation, queue, detail, notice, activePane, onBackToQueue, queueLabel = '批注列表', detailLabel = '批注详情', returnFocusRef, detailFocusRef, queueRegionRef, onQueueScroll }: ReviewWorkspaceFrameProps) {
  const internalQueueRegion = useRef<HTMLElement>(null);
  const queueRegion = queueRegionRef ?? internalQueueRegion;
  const detailRegion = useRef<HTMLElement>(null);
  const lastQueueFocus = useRef<HTMLElement | null>(null);
  const previousPane = useRef(activePane);

  useEffect(() => {
    if (previousPane.current === activePane) return;
    previousPane.current = activePane;
    if (!window.matchMedia('(max-width: 59.999rem)').matches) return;
    if (activePane === 'detail') {
      (detailFocusRef?.current ?? detailRegion.current)?.focus({ preventScroll: true });
      return;
    }
    const trigger = returnFocusRef?.current ?? lastQueueFocus.current;
    const destination = trigger?.isConnected ? trigger : queueRegion.current;
    destination?.focus({ preventScroll: true });
  }, [activePane, returnFocusRef, detailFocusRef, queueRegion]);

  return (
    <Surface variant="workbench" density="compact" className="wb-frame" data-active-pane={activePane}>
      <header className="wb-frame-header">{header}</header>
      {notice && <div className="wb-frame-notice">{notice}</div>}
      <div className="wb-frame-body">
        <nav className="wb-frame-navigation" aria-label="工作区导航">{navigation}</nav>
        <section ref={queueRegion} className="wb-frame-queue" aria-label={queueLabel} tabIndex={-1} onScroll={onQueueScroll} onFocusCapture={(event) => { lastQueueFocus.current = event.target; }}>
          {queue}
        </section>
        <section ref={detailRegion} className="wb-frame-detail" aria-label={detailLabel} tabIndex={-1}>
          <Button className="wb-frame-back" variant="ghost" onClick={onBackToQueue}><ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />返回列表</Button>
          {detail}
        </section>
      </div>
    </Surface>
  );
}
