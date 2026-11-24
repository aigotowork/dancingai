import { parseArgs } from 'node:util';

const help = `Usage:
  node inspection-storage.mjs inspect <file|sqlite> <source> --closed-copy
  node inspection-storage.mjs convert <file|sqlite> <source> <new-destination> --closed-copy

Use an independent copy made after stopping the original writer and closing SQLite.
For file, paths are storage directories. For sqlite, paths are database files;
keep the matching external blob snapshot available separately if assets use it.
The destination must be new and its parent must exist. Success prints a JSON report.
Use -- before positional paths beginning with a hyphen (after --closed-copy).
`;

async function main() {
  let command, kind, source, destination;
  try {
    const { values, positionals } = parseArgs({
      options: { 'closed-copy': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
      allowPositionals: true,
    });
    if (values.help) {
      process.stdout.write(help);
      return;
    }
    [command, kind, source, destination] = positionals;
    if (!values['closed-copy'] || !['file', 'sqlite'].includes(kind) || !source ||
        (command === 'inspect' ? positionals.length !== 3 :
          command !== 'convert' || positionals.length !== 4 || !destination))
      throw new Error('Expected inspect or convert and an explicit --closed-copy.');
  } catch (error) {
    process.stderr.write(`${error.message}\n${help}`);
    process.exitCode = 2;
    return;
  }

  try {
    const { inspectInspectionStorage, convertInspectionStorage } = await import('@dancingai/api/inspection/node');
    const input = { kind, source, closedCopy: true };
    const report = command === 'inspect' ? await inspectInspectionStorage(input) :
      await convertInspectionStorage({ ...input, destination });
    process.stdout.write(JSON.stringify(report) + '\n');
  } catch (error) {
    process.stderr.write(`Inspection storage: ${error.message}\n`);
    process.exitCode = 1;
  }
}

await main();
