import type { StyleAdapter, StyleResolveContext, StyleSourceHint } from "../contracts.js";

export const cssModulesAdapter: StyleAdapter = {
  id: "ecosystem.css-modules",
  name: "CSS Modules",
  kind: "style",
  version: "1.0.0",
  compatibility: [
    {
      packageName: "css-loader",
      versionRange: ">=4 <8",
      notes: "Uses injected CSS Module class provenance hints.",
      required: true,
    },
  ],
  limitations: [
    "Requires source-authorized module/class hints; hashed class names are not reverse engineered.",
  ],
  requiredContext: [
    {
      kind: "css-module",
      description: "A build-authorized CSS Module class provenance hint.",
      required: true,
    },
  ],
  detect(context) {
    return Boolean(context.styleHints?.some((hint) => hint.kind === "css-module"));
  },
  resolveStyleSources(_element: Element, context: StyleResolveContext) {
    const maxSources = Math.max(1, Math.min(context.maxSources ?? 32, 64));
    return (
      context.sourceHints
        ?.filter((hint: StyleSourceHint) => hint.kind === "css-module")
        .slice(0, maxSources) ?? []
    ).map((hint) => ({
      type: "css-module" as const,
      ...(hint.className === undefined ? {} : { className: hint.className }),
      ...(hint.declarations === undefined ? {} : { declarations: { ...hint.declarations } }),
      ...(hint.source === undefined ? {} : { source: hint.source }),
    }));
  },
  resolveStyleAttribution(context) {
    const hints = context.sourceHints.filter((hint) => hint.kind === "css-module");
    const selected = hints.slice(0, context.maxSources);
    return {
      claims: selected.map((hint) => ({
        id: hint.id,
        inputIds: [hint.id],
        source: {
          type: "css-module" as const,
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

export function cssModulesAdapterRegistration() {
  return { manifest: cssModulesAdapter, load: () => cssModulesAdapter } as const;
}
