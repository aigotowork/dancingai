/** @aiPurpose Describe display-only target and original observation values without granting current access or claiming Feedback persistence. */
export interface InspectionIdentityDetail {
  readonly label: string;
  readonly value: string;
}

/** Display projection, not a locator or a Runtime/Document admission. */
export interface InspectionTarget {
  readonly key: string;
  readonly label: string;
  readonly kind: "page" | "component" | "region" | "text" | "file" | "resource";
  readonly location?: string;
  readonly identity: readonly InspectionIdentityDetail[];
}

export type InspectionTargetAvailability =
  | { readonly status: "current"; readonly message: string }
  | { readonly status: "unverified" | "unavailable"; readonly message: string };

/** The host revalidates the original target when called; labels never authorize navigation. */
export interface InspectionPresentationAction {
  readonly label: string;
  readonly disabledReason?: string;
  readonly run: () => void;
}

export interface TargetSummaryProps {
  readonly target: InspectionTarget;
  readonly availability: InspectionTargetAvailability;
  /** Host label for its actual capability, e.g. verified DOM page without an Inspection Runtime. */
  readonly availabilityLabel?: string;
  readonly locate?: InspectionPresentationAction;
  /** Optional host-owned clipboard access. Text contains the displayed original identity only. */
  readonly copyIdentity?: (text: string) => Promise<void>;
}

export type InspectionObservationContent =
  | { readonly status: "ready"; readonly kind: "image"; readonly url: string; readonly alt: string }
  | { readonly status: "ready"; readonly kind: "text"; readonly text: string }
  | { readonly status: "loading" | "unavailable" | "error"; readonly message: string };

/** A host-projected, already-read original observation. No automatic lookup, capture or import. */
export interface InspectionObservation {
  readonly key: string;
  readonly title: string;
  readonly target: InspectionTarget;
  readonly capturedAt: string | null;
  readonly provenance: string;
  readonly retention: "runtime" | "saved" | "temporary";
  readonly content: InspectionObservationContent;
  readonly gaps: readonly string[];
}

export interface ObservationViewerProps {
  readonly observation: InspectionObservation;
  /** Reads/navigates the original source only. Never use this for fresh capture or save. */
  readonly openOriginal?: InspectionPresentationAction;
}
