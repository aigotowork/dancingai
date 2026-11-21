import type { StyleAdapter, StyleResolveContext, StyleSourceHint } from "../contracts.js";

function hasTailwindHint(hints: readonly StyleSourceHint[] | undefined): boolean {
  return Boolean(hints?.some((hint) => hint.kind === "tailwind"));
}

export const tailwindAdapter: StyleAdapter = {
  id: "ecosystem.tailwind",
  name: "Tailwind CSS",
  kind: "style",
  version: "1.0.0",
  compatibility: [
    {
      packageName: "tailwindcss",
      versionRange: ">=3 <5",
      notes: "Uses injected class provenance hints.",
      required: true,
    },
  ],
  limitations: [
    "Does not parse generated CSS or scan the DOM; the build/runtime must inject class provenance hints.",
  ],
  requiredContext: [
    {
      kind: "tailwind",
      description: "A build-authorized Tailwind class provenance hint.",
      required: true,
    },
  ],
  detect(context) {
    return hasTailwindHint(context.styleHints);
  },
  resolveStyleSources(_element: Element, context: StyleResolveContext) {
    if (!hasTailwindHint(context.sourceHints)) return [];
    const hints =
      context.sourceHints
        ?.filter((hint) => hint.kind === "tailwind")
        .slice(0, Math.max(1, Math.min(context.maxSources ?? 32, 64))) ?? [];
    return hints.map((hint) => ({
      type: "tailwind" as const,
      ...(hint.className === undefined ? {} : { className: hint.className }),
      ...(hint.declarations === undefined ? {} : { declarations: { ...hint.declarations } }),
      ...(hint.source === undefined ? {} : { source: hint.source }),
    }));
  },
  resolveStyleAttribution(context) {
    const hints = context.sourceHints.filter((hint) => hint.kind === "tailwind");
    const selected = hints.slice(0, context.maxSources);
    return {
      claims: selected.map((hint) => ({
        id: hint.id,
        inputIds: [hint.id],
        source: {
          type: "tailwind" as const,
          ...(hint.className === undefined ? {} : { className: hint.className }),
          ...(hint.declarations === undefined ? {} : { declarations: { ...hint.declarations } }),
          ...(hint.source === undefined ? {} : { source: { ...hint.source } }),
        },
      })),
      limitations: selected.length < hints.length ? ["source-limit"] : [],
      truncated: selected.length < hints.length,
    };
  },
};

export function tailwindAdapterRegistration() {
  return { manifest: tailwindAdapter, load: () => tailwindAdapter } as const;
}
