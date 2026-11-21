/** Present the local owner's existing editor; no persistence, mount or disposal of another composer. */
import { useLayoutEffect, useRef, type MutableRefObject } from "react";
import type {
  ContextComposer,
  ContextComposerOptions,
} from "../feedback-ui/context-composer/index.js";
import {ContextComposerSurface} from "../context-workspace/composer.js";
import {useToolPanelHeading} from '../v2/layouts/two-panel-layout.js';
import type { PageEditorPresentation } from "./presentation.js";

export function BorrowedContextComposerPanel({
  port,
  presentation,
  composer,
  quickActions,
  onMounted,
}: {
  port: PageEditorPresentation;
  presentation: "standard" | "inline";
  composer: MutableRefObject<ContextComposer | null>;
  quickActions?: ContextComposerOptions["quickActions"];
  onMounted(value: ContextComposer | null): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const onHeading = useToolPanelHeading();
  useLayoutEffect(() => onHeading ? port.bindHeading?.(onHeading) : undefined, [port, onHeading]);
  useLayoutEffect(() => {
    const detach = port.attach(container.current!);
    composer.current = port.composer;
    onMounted(port.composer);
    return () => {
      onMounted(null);
      if (composer.current === port.composer) composer.current = null;
      detach();
    };
  }, [port, composer, onMounted]);
  useLayoutEffect(() => {
    port.update(presentation, quickActions);
  }, [port, presentation, quickActions]);
  return <ContextComposerSurface container={container}/>;
}
