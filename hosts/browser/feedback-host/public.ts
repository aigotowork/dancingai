/** @aiPurpose Publish independent page capture, frozen preview and explicit navigation without a Project session. */
export {
  describeBrowserSource, createBrowserSource, createBrowserNavigation, createBrowserHistory,
  screenshotTransform, imageOverlay, readBrowserWebIdentity, BROWSER_IDENTITY_POLICY,
  selectViewportRegion, combineBrowserCaptureScreenshot,
} from '@icomment/sources/browser';
export type {
  BrowserSelection, BrowserSourceOptions, BrowserSource, BrowserSession, BrowserSessionOptions,
  ScreenshotSelection, ScreenshotHost, ScreenshotFacts, ViewportRect, ScreenshotGeometry, ScreenshotTransform,
  BrowserNavigation, BrowserNavigationOptions, BrowserAssociation, BrowserHistory, BrowserHistoryInput,
  BrowserHistoryView, BrowserIdentityRead, BrowserIdentityOptions,
} from '@icomment/sources/browser';
export {startReview as startBrowserReview} from './review-view.js';
export type {BrowserReviewContext} from './review-view.js';
