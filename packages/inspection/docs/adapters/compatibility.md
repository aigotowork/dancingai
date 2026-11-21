---
scope: adapter-compatibility
status: active
owner: adapters maintainers
related: ["architecture.md", ../src/index.ts, ../test/ecosystem-adapters.test.ts]
last_updated: 2026-08-09
---

# Adapter Compatibility Matrix

This matrix is the module-level summary of supported versions, public context, and
known limits. The registry records runtime version evidence when the owning runtime
provides `AdapterDetectionContext.libraryVersions`; an unknown version is never treated
as proof of support.

| ID | Kind | Ecosystem versions | Required public context | Evidence fixture |
| --- | --- | --- | --- | --- |
| `reference.web-html-media-element` | component | Web living standard | One arbitrary-ID `ref` or `official-api` with `play`, `pause`, `paused`, and `currentTime` | Runtime-owned media ref and ambiguity fixtures |
| `ecosystem.zustand` | state | `zustand >=3 <6` | `zustand-store#getState` | Zustand snapshot fixture |
| `ecosystem.react-query` | state | `@tanstack/react-query >=4 <6` | `react-query-client#getQueryCache().getAll` | QueryCache summary fixture |
| `ecosystem.antd-form` | component | `antd >=4 <6` | One arbitrary-ID `ref` or `official-api` with documented FormInstance methods; copied `libraryVersions.antd` or handle `version` evidence | Form operations, version, and ambiguity fixtures |
| `ecosystem.tailwind` | style | `tailwindcss >=3 <5` | injected exact-ID `tailwind` hint for the current use-site | legacy and copied class provenance fixtures |
| `ecosystem.css-modules` | style | `css-loader >=4 <8` | injected exact-ID `css-module` hint for the current use-site | legacy and copied module provenance fixtures |

## Version Semantics

- A declared range with no detected version yields `unknown` evidence and detection may
  proceed.
- A detected incompatible version on a `required` entry yields `not-matched` without
  invoking `load()`.
- Duplicate adapter IDs are rejected at registration; discovery preserves registration
  order so result association is deterministic.
- Every adapter remains lazy. The matrix describes the boundary; it does not authorize
  private library inspection or arbitrary DOM traversal.
- Tailwind and CSS Modules publish copied attribution as implementation version `1.0.0`.
  Known incompatible required package versions are unsupported before load. Missing or
  unparsable version evidence remains unknown under the shared compatibility rule.
- Copied claims cite the exact hint/runtime-source IDs they used. Neither class-name nor
  computed-value coincidence can create a claim, and the copied path never receives a DOM
  handle.
- Component public-handle IDs are runtime/application-owned identities. Media and AntD
  matching uses accepted exposure kind plus documented surface; AntD additionally
  requires a parseable major version `4` or `5` from copied installation evidence or the
  selected handle fallback.
- No compatible handle is `PUBLIC_API_INCOMPATIBLE`; more than one compatible handle is
  `PUBLIC_API_AMBIGUOUS`. Neither case guesses by label, array order, or deprecated fixed
  ID constants.
