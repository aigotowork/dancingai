/** @aiPurpose Preserve Page mount cleanup and early file-binding validation after optional recording removal. */
// @vitest-environment jsdom
import {beforeEach, expect, it, vi} from "vitest";
import {mountInspectionPage, type MountInspectionPageOptions} from "../src/index.js";
import type {PageInspectionHostBridge} from "@dancingai/inspection-page/inspection-ui/control";
const owned = vi.hoisted(() => ({transport: {dispose: vi.fn()}, controller: {dispose: vi.fn(), ready: Promise.resolve(),subscribe:vi.fn(()=>()=>{}),getSnapshot:()=>({task:'idle'})}, view: {open: vi.fn(), dispose: vi.fn()}, createTransport: vi.fn(), createController: vi.fn(), v2: vi.fn()}));
vi.mock("@dancingai/api/inspection/transport", () => ({createBrowserDevtoolsTransport: owned.createTransport}));
vi.mock("../src/inspection-ui/control/index.js", () => ({createPageInspectionController: owned.createController}));
vi.mock("../src/v2/root.js", () => ({createPageV2Root: owned.v2}));
const bridge = {} as PageInspectionHostBridge;
beforeEach(() => {vi.clearAllMocks(); owned.createTransport.mockReturnValue(owned.transport); owned.createController.mockReturnValue(owned.controller); owned.v2.mockReturnValue(owned.view);});
it("opens Studio and releases each resource exactly once", () => {
  const mount = mountInspectionPage(bridge, {document, closeHost() {}, frames:false});
  expect(mount.element.isConnected).toBe(true); mount.open(); expect(owned.view.open).toHaveBeenCalledTimes(1);
  mount.dispose(); mount.dispose(); mount.open();
  expect(mount.element.isConnected).toBe(false); expect(owned.controller.dispose).toHaveBeenCalledTimes(1); expect(owned.view.dispose).toHaveBeenCalledTimes(1); expect(owned.transport.dispose).toHaveBeenCalledTimes(1); expect(owned.view.open).toHaveBeenCalledTimes(1);
});
it("rejects obsolete file-basis inputs before acquiring transport", () => {
  for (const fileFeedback of [{context: undefined}, {prepareContext() {}}]) expect(() => mountInspectionPage(bridge, {document, closeHost() {}, fileFeedback} as unknown as MountInspectionPageOptions)).toThrow(/removed/);
  expect(owned.createTransport).not.toHaveBeenCalled();
});
it('lets the host hide/reopen Studio while pagehide still disposes it', () => {
  const closeHost = vi.fn();
  const onClose = vi.fn(() => {mount.element.hidden = true;});
  const mount = mountInspectionPage(bridge, {document, closeHost, onClose, frames:false});
  const viewOptions = owned.v2.mock.calls[0]![4];
  viewOptions.onRemove();
  expect(onClose).toHaveBeenCalledTimes(1); expect(closeHost).not.toHaveBeenCalled();
  expect(mount.element.hidden).toBe(true); expect(owned.controller.dispose).not.toHaveBeenCalled();
  mount.element.hidden = false; mount.open(); expect(owned.view.open).toHaveBeenCalledTimes(1);
  document.defaultView!.dispatchEvent(new Event('pagehide'));
  expect(closeHost).toHaveBeenCalledTimes(1); expect(owned.controller.dispose).toHaveBeenCalledTimes(1);
  expect(mount.element.isConnected).toBe(false);
});
it("requires independent Client authentication before acquiring a transport", () => {
  const authentication: NonNullable<MountInspectionPageOptions["authentication"]> = {
    binding: {role: "client", profile: "durable-v1", projectId: "project", origin: "http://127.0.0.1:15298"},
    acquireTicket: vi.fn(),
  };
  expect(() => mountInspectionPage(bridge, {document, closeHost() {}, authentication})).toThrow("explicit inspectionClientUrl");
  expect(owned.createTransport).not.toHaveBeenCalled();
  const mount = mountInspectionPage(bridge, {document, closeHost() {}, authentication, inspectionClientUrl: "wss://central.example/client", frames: false});
  expect(owned.createTransport).toHaveBeenCalledWith({url: "wss://central.example/client", authentication});
  mount.dispose();
});
