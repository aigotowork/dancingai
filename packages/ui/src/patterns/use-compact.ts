/** @aiPurpose Measure canonical breakpoints against the owning layout container. */
import { useLayoutEffect, useState, type RefObject } from 'react';

/** @aiPurpose Read canonical breakpoint tokens against the owning container.
 * @aiUsage Internal layout hook; observes size and disconnects on unmount. */
export function useCompact(root: RefObject<HTMLDivElement | null>, token: string, axis: 'inline' | 'block' = 'inline', measure: 'container' | 'viewport' = 'container') {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const view = node.ownerDocument.defaultView!;
    const update = () => {
      const size = measure === 'viewport' ? (axis === 'block' ? view.innerHeight : view.innerWidth) : node.getBoundingClientRect()[axis === 'block' ? 'height' : 'width'];
      setCompact(size <= Number.parseFloat(view.getComputedStyle(node).getPropertyValue(token)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (node.parentElement) observer.observe(node.parentElement);
    view.addEventListener('resize', update);
    return () => {observer.disconnect(); view.removeEventListener('resize', update);};
  }, [root, token, axis, measure]);
  return compact;
}

