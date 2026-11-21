/** @aiPurpose Mount ordinary disposable React targets for actual common-host investigation. */
import React, { createRef } from "react";
import { createRoot } from "react-dom/client";
import { InvestigationSample } from "./sample";
function AlternateSample() { return <aside><h2>Other component</h2><p>Separate target; no prior evidence belongs here.</p></aside>; }
createRoot(document.getElementById("root")!).render(<><InvestigationSample ref={createRef()} /><AlternateSample /></>);
