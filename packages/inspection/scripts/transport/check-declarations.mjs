/** Verify real NodeNext package-root declarations and source facade parity without writing outside this package. */
import { fileURLToPath } from "node:url";
import ts from "typescript";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
const consumer = `${packageRoot}test/declaration-consumer.ts`;
for (const exactOptionalPropertyTypes of [false, true]) {
  const program = ts.createProgram([consumer], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes,
    skipLibCheck: false,
    noEmit: true,
    verbatimModuleSyntax: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) {
    process.stderr.write(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => packageRoot,
        getCanonicalFileName: (name) => name,
        getNewLine: () => "\n",
      }),
    );
    process.exitCode = 1;
  } else
    console.log(
      `Built NodeNext consumer passed; exactOptionalPropertyTypes=${exactOptionalPropertyTypes}`,
    );
}

function exportsAt(path) {
  const program = ts.createProgram([path], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
  });
  const file = program.getSourceFile(path);
  if (!file) throw new Error(`Missing facade: ${path}`);
  const checker = program.getTypeChecker();
  return checker
    .getExportsOfModule(checker.getSymbolAtLocation(file))
    .map((entry) => entry.name)
    .sort();
}
const source = exportsAt(`${packageRoot}src/index.ts`);
const built = exportsAt(`${packageRoot}dist/index.d.ts`);
if (JSON.stringify(source) !== JSON.stringify(built)) {
  console.error("Source/declaration facade mismatch", { source, built });
  process.exitCode = 1;
} else console.log(`Public facade parity: ${source.length}/${built.length} exports`);
