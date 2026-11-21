// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {capturePageConsoleErrors} from '../../src/context-workspace/console.js';
const ports = vi.hoisted(() => ({read: vi.fn()}));
vi.mock('@dancingai/inspection/client', () => ({getActiveDebugTools: () => ({readConsoleErrors: ports.read})}));
afterEach(() => vi.clearAllMocks());
it('encodes the original bounded error facts and coverage as a local text material', async () => {
  ports.read.mockReturnValue({status: 'read', capturedAt: 1000, startedAt: 10, page: {url: 'http://original/', title: 'Fixture'}, records: [{timestamp: 20, source: 'console-error', name: 'Error', message: '异常 count=0 enabled=false', stack: 'Error: 异常 count=0 enabled=false\n    at original-source.ts:2:3'}], partial: true, truncated: false, evicted: 2, limitations: ['producer-redacted-and-bounded', 'page-url-is-acquisition-page', 'timeline-evicted']});
  const signal = new AbortController().signal, value = await capturePageConsoleErrors(document, signal);
  expect(ports.read).toHaveBeenCalledWith(document, 20);
  expect(value.source).toBe('console'); expect(value.mediaType).toBe('text/plain');
  const text = new TextDecoder().decode(Uint8Array.from(atob(value.base64), char => char.charCodeAt(0)));
  expect(text).toContain('异常 count=0 enabled=false'); expect(text).toContain('at original-source.ts:2:3');
  expect(text).toContain('partial: true; truncated: false; evicted: 2'); expect(text).toContain('http://original/');
  expect(text.indexOf('异常')).toBeLessThan(text.indexOf('Page:'));
  expect(text.match(/Error: 异常 count=0 enabled=false/g)).toHaveLength(1);
  expect(text).toContain('Limit: producer-redacted-and-bounded'); expect(text).toContain('Limit: page-url-is-acquisition-page');
  expect(value.gaps).toEqual(['timeline-evicted']);
});
it('keeps a nonmatching original stack header instead of assuming every first line is redundant', async () => {
  ports.read.mockReturnValue({status: 'read', capturedAt: 1000, page: {url: 'http://original/', title: 'Fixture'}, records: [{timestamp: 20, source: 'window-error', message: 'original message', stack: 'Different original stack heading\n    at original-source.ts:5:1'}], partial: false, truncated: false, evicted: 0, limitations: []});
  const value = await capturePageConsoleErrors(document, new AbortController().signal);
  const text = new TextDecoder().decode(Uint8Array.from(atob(value.base64), char => char.charCodeAt(0)));
  expect(text).toContain('Different original stack heading'); expect(text).toContain('original-source.ts:5:1');
  expect(text).toContain('Collection start time is unavailable.'); expect(text).toContain('partial: false; truncated: false; evicted: 0');
});
it('preserves unavailable/aborted reads without manufacturing an empty error history', async () => {
  ports.read.mockReturnValue({status: 'unavailable', reason: 'Original Document changed'});
  await expect(capturePageConsoleErrors(document, new AbortController().signal)).rejects.toThrow('Original Document changed');
  const abort = new AbortController(); abort.abort();
  await expect(capturePageConsoleErrors(document, abort.signal)).rejects.toThrow();
  expect(ports.read).toHaveBeenCalledOnce();
});
it('borrows the public ordinary-page reader without creating another collector', async () => {
  const read = vi.fn(() => ({status: 'read' as const, capturedAt: 1000, startedAt: 900, page: {url: 'http://html/', title: 'HTML'}, records: [], partial: false, truncated: false, evicted: 0, limitations: ['html-observation-after-activation', 'earlier-console-history-unavailable']}));
  const dispose = vi.fn();
  const value = await capturePageConsoleErrors(document, new AbortController().signal, {read, dispose});
  expect(read).toHaveBeenCalledWith(20); expect(ports.read).not.toHaveBeenCalled(); expect(dispose).not.toHaveBeenCalled();
  expect(value.gaps).toContain('earlier-console-history-unavailable');
});
