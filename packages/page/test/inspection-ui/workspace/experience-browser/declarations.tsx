/** @aiPurpose Typecheck the built public experience contracts without private source aliases. */
import { createElement } from "react";
import { Surface } from "@dancingai/ui";
import { TargetSummary, ObservationViewer } from "@dancingai/inspection-page/inspection-ui/presentation/experience";
import type { InspectionTarget, InspectionObservation } from "@dancingai/inspection-page/inspection-ui/presentation/experience";
import { createInspectionInvestigation } from "@dancingai/inspection-page/inspection-ui/workspace/investigation";
import type { InvestigationOptions } from "@dancingai/inspection-page/inspection-ui/workspace/investigation";
import { InvestigationWorkspace } from "@dancingai/inspection-page/inspection-ui/workspace/react/experience";

declare const options: InvestigationOptions, target: InspectionTarget, observation: InspectionObservation;
const investigation = createInspectionInvestigation(options);
createElement(Surface, {}, createElement(TargetSummary, { target, availability: { status: "unverified", message: "Check the current document" } }));
createElement(InvestigationWorkspace, { investigation, pageTarget: target, originalScene: createElement(ObservationViewer, { observation }) });
investigation.components.selectComponent(null);
investigation.operations.refreshOperations();
investigation.dispose();
