/** @aiPurpose Starts the verified same-origin workbench with canonical system resources and browser routing. */
import {SelfInspection} from '../../../../src/experience/SelfInspection';
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {ProductLocalApp} from "./focused/ProductLocalApp";
import "@dancingai/inspection-page/feedback-ui/tokens.css";

const container = document.getElementById("root");
if (!container) throw new Error("Workbench root container is missing");
let application = <ProductLocalApp/>;
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get("preview") === "controlled") {
  const { CurrentFeedbackPreview } = await import("../current-preview/CurrentFeedbackPreview");
  application = <CurrentFeedbackPreview />;
}
const root = createRoot(container);
root.render(<StrictMode><SelfInspection localOnly>{application}</SelfInspection></StrictMode>);

if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
