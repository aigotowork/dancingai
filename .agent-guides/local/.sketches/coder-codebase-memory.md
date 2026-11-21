---
schema: document
description: Adoption basis and bounded validation for the coder role and codebase-memory integration
---

# Coder and codebase-memory adoption

The user needs a project-scoped coding role, a reachable codebase-memory skill under
`.agent-guides`, and the matching machine executable. The existing implementation
role already owns design, implementation, consumer integration and handoff. Coder
composes that role and the shared scenario routes rather than duplicating them.

Use `.agent-guides/local/` because these are consuming-project additions. Register
the skill through a relative `.agents/skills/codebase-memory` symlink, keeping one
editable copy. Keep the agentx role prompt short and use workspace-root paths so
injected instructions do not lose the source directory for relative links.

The selected upstream is [DeusData/codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp),
release `v0.12.1`, commit `a7158ac2f48ca646b4527341b76f930f2aeff87e`.
Its native skill is embedded in `src/cli/cli.c` as `skill_content`, rather than
published as a standalone SKILL.md directory. Retain that text and MIT license
with the local adapter. The standard GitHub skill installer requires a SKILL.md
directory and therefore cannot install this embedded source directly.

The local skill adopts structural search, exact-symbol tracing, source checks,
coverage/freshness checks and bounded pagination. It omits unsupported universal
token-saving claims, compulsory pre-delegation queries and extra reviewer roles.
Graph absence is not proof of dead code, full impact or complete coverage. Source,
contracts and repository-owned decisions retain authority; CBM's ADR store is not
a second canonical design record. CLI commands remain available when an Agent
does not have direct MCP access.

Install the verified native Linux amd64 release to `~/.local/bin` with
`install --skip-config`; register MCP only in this project's independent
`CODEX_HOME`. Do not invoke the multi-client/global-skill installer. Keep the
default per-account cache root to respect upstream's shared-daemon admission
rules; distinguish projects by their returned absolute root and index name.

Consumer path: project AGENTS -> local AGENTS -> coder/skill when applicable;
agentx coder -> workspace-root guide -> implementation and relevant scenarios.
A structural coding task uses the graph to narrow source inspection. A typo or
known-file edit uses direct reads without mandatory indexing. Missing/stale
indexes trigger indexing or explicit source fallback. Other runtimes can read the
same skill and invoke the machine CLI without claiming inherited MCP tools.

Validation must establish executable/version, project-local skill discovery,
role/profile resolution, live MCP initialization/tool discovery, and one bounded
index/search/source/coverage path. These checks do not establish universal model
compliance or performance gains. Record the observed results below after running
them; no coding agent needs to read this author record to use the integration.

## Observed validation

- Installed binary reports `0.12.1`; archive digest matches GitHub release metadata.
- `codex debug prompt-input` includes the project codebase-memory skill and still
  excludes `/home/long/.agents/skills`. Project MCP configuration names the
  absolute executable; the user's global Codex config has no new CBM registration.
- `agentx launch --role coder --headless --dry-run --json` resolves the new role to
  `codex-gpt-6-1-sol-high`. Controller remains the default; no coder was launched.
- A real MCP handshake reports version `0.12.1` and 17 tools. A temporary Python
  fixture indexed successfully, symbol search found `smoke_handler`, and a
  bidirectional trace returned its known `smoke_entry` caller and `smoke_leaf`
  callee. Coverage returned `no_recorded_issue` with a best-effort caveat. The
  fixture and its index were removed after the check.
- The actual checkout indexed in fast mode as `home-long-works-longwork-xpm`,
  reporting 5,170 nodes, 8,920 edges, zero skipped/partial/unusable parses, and
  explicit exclusions. These are initial graph counts, not a completeness claim.
- Local Markdown targets and the project skill symlink resolve; role TOML parses.
  Role routing was checked statically and through launch resolution, without
  claiming an observed model task or universal adherence to the written method.
