import {describe, expect, it} from 'vitest';
import {referenceFiles, validateLocalReference, validateReferenceCapture} from '@dancingai/inspection-page/local-reference/contract';

const candidate = {
  page: {url: 'https://example.test/reference?key=private#state', title: 'Reference'},
  capturedAt: '2026-11-28T00:00:00.000Z',
  element: {tag: 'button', id: 'source', text: 'Selected element'},
  image: {mediaType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7hoAAAAASUVORK5CYII='},
};

describe('local reference originals', () => {
  it('projects the bounded frozen data without adopting project or executable fields', () => {
    const capture = validateReferenceCapture({
      ...candidate, credential: 'private', feedbackAnchor: {domId: 'project-target'},
      element: {...candidate.element, outerHTML: '<script>malicious()</script>'},
    });
    expect(capture.page.url).toBe('https://example.test/reference');
    expect(capture.element).toEqual(candidate.element);
    expect(Object.keys(capture)).toEqual(['page', 'capturedAt', 'element', 'image']);
    const id = 'ba4aa7cd-89d5-45eb-9b87-8e1f15f6aa22';
    const files = referenceFiles(validateLocalReference({id, capture}));
    expect(JSON.parse(files.metadata.text)).toEqual({
      kind: 'local-reference', version: 1, id, page: capture.page, capturedAt: capture.capturedAt, element: capture.element,
    });
    expect(files.image).toMatchObject({...candidate.image, name: 'local-reference-' + id + '.png'});
  });

  it('rejects malformed, oversized or non-raster data before it can reach a review', () => {
    expect(() => validateReferenceCapture({...candidate, page: {...candidate.page, url: 'data:text/html,hello'}})).toThrow();
    expect(() => validateReferenceCapture({...candidate, capturedAt: 'bad'})).toThrow();
    expect(() => validateReferenceCapture({...candidate, image: {...candidate.image, base64: 'ZGF0YQ=='}})).toThrow();
    expect(() => validateReferenceCapture({...candidate, image: {...candidate.image, mediaType: 'image/svg+xml'}})).toThrow();
    expect(() => validateReferenceCapture({...candidate, image: {...candidate.image, base64: 'a'.repeat(700_001)}})).toThrow();
    expect(() => validateLocalReference({id: '../path', capture: candidate})).toThrow();
  });
});
