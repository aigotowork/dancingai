"use client";
/** @aiPurpose Provide an SSR-safe React facade over the actual local Page lifecycle. */
import { useEffect, useRef } from "react";
export {DancingAI, type DancingAIProps} from './dancingai.js';
import {
  mountLocalInspectionPage,
  type LocalInspectionPageMount,
  type MountLocalInspectionPageOptions,
} from "../local/index.js";
export { mountLocalInspectionPage } from "../local/index.js";
export type {
  LocalInspectionPageMount,
  MountLocalInspectionPageOptions,
  InspectionPageEnhancement,
  InspectionPageEnhancementHost,
  InspectionFeedbackServiceOptions,
  InspectionServiceState,
} from "../local/index.js";

/** @aiPurpose Configure the local component without renderer or service bootstrap. @aiUsage Keep resource options stable. Replacing resources requires releasing all Document leases and completing cleanup before mounting again. */
export interface InspectionProps extends MountLocalInspectionPageOptions {
  readonly onReady?: (mount: LocalInspectionPageMount) => void;
  readonly onError?: (error: unknown) => void;
}

/** @aiPurpose Add the shared DancingAI UI with genuine local HTML feedback to an existing React page. @aiUsage Render <Inspection /> in a client tree; it returns no business markup and acquires browser resources only in an effect. */
export function Inspection({
  onReady,
  onError,
  document,
  parent,
  initiallyOpen,
  persistence,
  ideas,
  enhancements,
  service,
  react,
}: InspectionProps) {
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };
  useEffect(() => {
    let mount: LocalInspectionPageMount;
    try {
      mount = mountLocalInspectionPage({
        ...(document ? { document } : {}),
        ...(parent ? { parent } : {}),
        ...(initiallyOpen === undefined ? {} : { initiallyOpen }),
        ...(persistence ? { persistence } : {}),
        ...(ideas ? { ideas } : {}),
        ...(enhancements ? { enhancements } : {}),
        ...(service === undefined ? {} : { service }),
        ...(react === undefined ? {} : { react }),
      });
    } catch (error) {
      if (callbacks.current.onError) callbacks.current.onError(error);
      else throw error;
      return;
    }
    let active = true;
    void mount.ready.then(
      () => {
        if (active) callbacks.current.onReady?.(mount);
      },
      (error) => {
        if (active) callbacks.current.onError?.(error);
      },
    );
    return () => {
      active = false;
      mount.dispose();
    };
  }, [document, parent, initiallyOpen, persistence, ideas, enhancements, service, react]);
  return null;
}

export default Inspection;
Object.defineProperty(Inspection,Symbol.for('@dancingai/tool-component/v1'),{value:true});
