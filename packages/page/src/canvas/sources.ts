/** @aiPurpose Discover actual React and Canvas subjects for source selection. */
import {useEffect, useState} from 'react';
import {createBrowserReactObserver} from '@dancingai/inspection/react';
import type {CanvasScene} from '@dancingai/inspection/browser';

/** Capability installation alone is not evidence of a business component. */
export function useInspectionSources(document: Document, scenes: readonly CanvasScene[], inspectReact: boolean) {
  const [available, setAvailable] = useState<{react: boolean; scenes: readonly CanvasScene[]}>({react: false, scenes: []});
  useEffect(() => {
    // Source admission must not depend on rendering the development subject's own inspector.
    // This filter belongs only to this probe; selection observers still inspect the subject.
    const observer = inspectReact ? createBrowserReactObserver(document, {excludeRoot: container => !!container.closest('[data-inspection-page-subject]')}) : undefined;
    function refresh() {
      const react = !!observer?.refresh().components.length;
      const current = scenes.filter(scene => {
        if (!scene.isCurrent()) return false;
        try {const value = scene.adapter.inventory(); return value.nodes.length > (scene.adapter.kind === 'fabric' ? 0 : 1);} catch {return false;}
      });
      setAvailable(previous => previous.react === react && previous.scenes.length === current.length && previous.scenes.every((scene, index) => scene === current[index]) ? previous : {react, scenes: current});
    }
    refresh();
    const timer = document.defaultView!.setInterval(() => {if (document.visibilityState !== 'hidden') refresh();}, 1000);
    return () => {observer?.dispose(); document.defaultView!.clearInterval(timer);};
  }, [document, scenes, inspectReact]);
  return available;
}
