# Installed CLI executable silently exits through npm bin symlink

Observed in the selected public CLI885 artifact during the complete example. `src/cli.mjs:30` compares `import.meta.url` to `pathToFileURL(process.argv[1]).href`; Node resolves the module URL to the real file while argv retains `.bin/dancingai`. Running that symlink exits0 with empty help output. The same public executable through its canonical path prints contract help and reads the actual record. Current owner source contains the same main guard; no domain source was changed by integration.

Example mitigation: `examples/inspection-service/scripts/cli.mjs` realpaths the installed public bin and spawns it with the original arguments/stdio/cwd; this is a consumer launcher, not a repair to the CLI package. `npm run cli -- --endpoint ENDPOINT feedback read --space-id review ID` actually returned the original candidate and HTTPS record with exit0 and nonempty content. Existing generic help exit0 must not be cited as functional execution proof.

Evidence: `/home/long/.cache/inspection-integration/fila-20261112-eLosWt/functional-example-2220/logs/public-cli-canonical-2272.log`, `logs/cli-watch-help-2286.log`, `runs/service-suffix-2276/cli-read.stdout`, `runs/online-suffix-2284/cli-read.stdout`.

Owner disposition requested for normal installed-bin main detection. This feedback does not grant a new build/test/publish window or authorize a broad CLI change.
