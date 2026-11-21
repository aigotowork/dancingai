// @vitest-environment jsdom
/** Observer changes cannot invalidate their own screenshots; business changes still must. */
import {afterEach, expect, it, vi} from 'vitest';
import {createClientVisualFreshnessLifecycle} from '../../../src/client/evidence/visual-freshness-lifecycle.js';

const releases: Array<() => unknown> = [];
afterEach(() => {releases.splice(0).forEach(release => release()); document.body.replaceChildren();});
function mount() {
  const observer = document.createElement('aside'), subject = document.createElement('main');
  observer.setAttribute('data-dancingai-page-tools', '');
  subject.setAttribute('data-inspection-page-subject', ''); subject.setAttribute('data-dai-dom-surface', 'test');
  document.body.append(observer, subject);
  const bus = {invalidateAllComponentVisuals: vi.fn()};
  const freshness = createClientVisualFreshnessLifecycle({bus, document});
  expect(freshness.activate()).toBeUndefined(); releases.push(() => freshness.dispose());
  return {observer, subject, bus, freshness};
}
it('keeps visual currentness while observer controls hide, repaint and update text', async () => {
  const {observer, bus, freshness} = mount();
  const before = freshness.getVisualRevision();
  observer.hidden = true; observer.style.visibility = 'hidden'; observer.textContent = '正在采集…';
  await Promise.resolve(); freshness.ensureFresh();
  observer.hidden = false; observer.style.removeProperty('visibility'); observer.textContent = '已采集';
  freshness.ensureFresh(); await Promise.resolve();
  expect(freshness.getVisualRevision()).toBe(before);
  expect(bus.invalidateAllComponentVisuals).not.toHaveBeenCalled();
});
it('invalidates ordinary DOM subjects even when they present the same Page controls', async () => {
  const {subject, bus, freshness} = mount();
  const before = freshness.getVisualRevision();
  subject.style.width = '390px'; subject.textContent = '实际面板发生变化';
  await Promise.resolve(); freshness.ensureFresh();
  expect(freshness.getVisualRevision()).toBeGreaterThan(before);
  expect(bus.invalidateAllComponentVisuals).toHaveBeenCalled();
});
it('preserves business invalidation in a mixed observer and business insertion batch', () => {
  const {subject, bus, freshness} = mount();
  const overlay = document.createElement('div'); overlay.setAttribute('data-dancingai-overlay-root', '');
  const business = document.createElement('section');
  subject.append(overlay, business);
  freshness.ensureFresh();
  expect(bus.invalidateAllComponentVisuals).toHaveBeenCalled();
});
