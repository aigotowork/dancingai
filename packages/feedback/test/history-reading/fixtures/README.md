# Closed original provider fixtures

These are finite artifacts generated once from the original public providers on 2026-10-11. `filesystem/` and `sqlite/` contain the original store bytes plus `expected.json` facts read during the original producer run. `manifest.json` records Node/package versions, recording command, producer recipes and their SHA256, original temporary paths, closed status and a complete per-file size/SHA256 inventory. The original temporary producers were closed and removed after recording. No original path or Actor inside stored values was rewritten to the later fixture location.

The filesystem fixture includes 324 original store files plus expected facts (450503 bytes); SQLite includes two original store files plus expected facts (204202 bytes). Both cover submitted Review members, fixed Packet, original evidence bytes/capture gaps, later body/discussion, a human decision and known/unknown receipt observations. Expired receipt retention stays historical data; it never authorizes replay.

`../closed-fixture.mjs` verifies the pinned manifest hash and exact file inventory before copying only the store to an owned temporary root. Current tests read that copy or deliberately damage their disposable copy; they never call a producer, initialize a project or rewrite this fixture. The former producer recipe is provenance for archive ownership, not a normal test dependency. No `.archive` imports exist.

Run from the application directory after a public build:

```sh
node --import ./test/history-reading/deny-legacy.mjs --test test/history-reading/provider.test.mjs
```

This denies old mutable modules throughout the test process. These representative format fixtures do not replace the separate 13/27-record readback evidence from actual retained stopped stores or prove every fixed release path is readable.
