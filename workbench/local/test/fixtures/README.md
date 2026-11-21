# Original focused history and intent fixture

`original-focused/` is one finite closed original SQLite store and Workbench `.native.json` journal, recorded by the original public producer on 2026-10-11. The 169016-byte fixture has seven files excluding the manifest: original store/evidence, known and unknown original action plans/sidecars, plus exact expected facts. The manifest records the complete SHA256 inventory, producer command/recipe hashes, package and Node versions, closure and original temporary source paths.

The original target `dataDir`, complete Actor and original mutation references remain byte-for-byte inside the plan. Current tests copy these files to their own temporary locations; the copied path never becomes the operation's original target. Normal tests only read the plans and provider receipt facts. A recorded local result and provider receipt remain separate; the prepared plan has no retained receipt and stays unknown.

`../closed-fixture.mjs` uses the capability's explicit repository test-only `closed-fixture.mjs` checksum/copy utility. It parses only this fixture manifest and does not duplicate any provider, journal or domain format rule. It is not a production package import. Neither helper imports the historical producer or archived code.

`record-fixtures.recipe.mjs` and the previous `fixture.mjs` are exact provenance recipes pending the archive owner's move. Their paths are descriptive history; normal tests do not resolve or execute them. The normal manifest scripts install the legacy-module denial hook before tests, so a producer accidentally reintroduced into the daily graph fails immediately.
