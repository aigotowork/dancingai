/** Explain the retained, project-free source preview syntax without loading its reader. */
export function sourcePreviewHelp(command: 'import' | 'inspect'): string {
  return `dancingai local ${command} — preview original source facts without domain writes
Usage: dancingai local ${command} --config ABS_CONFIG --input FILE${command === 'import' ? ' --dry-run [--format native|text]' : ''} [options]
--config FILE  Required absolute original configuration; source.rootDirectory bounds input reads.
--session FILE Optional absolute original initialization plan; verifies original target only.
--input FILE   Required source input; - reads stdin. Native stdin requires --bundle-root ABS_DIR.
--format NAME  Default native; inspect accepts native only.
--offline      Preview without application checks (the executable already uses local checks only).
--report FILE  Optional new JSON report path; never overwrites an existing report.
Text import also requires: --provider NAME --collection NAME --record-id ID
  --resource-key ID --label TEXT --revision-key ID --body TEXT.
Text options: --captured-at ISO_TIME; --start N --end N (paired character range);
  --expect-digest SHA256 --expect-bytes N (paired original byte check).
Defaults: optional selections unset; capture byte policy comes from config. These retained
source options use explicit CLI values; no ENV mapping or config discovery.
--help returns before reading config/input. Delivery prepare/apply/resume has retired;
new native batches use file import preview/submit, original batches use recover import.
Exit: complete preview=0; invalid input/report=1; partial/gapped=2; interrupted=130.
Example: dancingai local ${command} --config /original/local.json --input /source/native.json${command === 'import' ? ' --dry-run' : ''}
Usage: hosts/cli/docs/local-cli.md
`;
}
