/** Checks real package-root NodeNext declarations, both optional modes, and facade parity. */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const packageRoot = root;
const consumers = [
  "declaration-consumer",
  "review-declaration-consumer",
  "runtime-source-declaration-consumer",
  "saas-declaration-consumer",
  "asset-declaration-consumer",
].map((name) => resolve(packageRoot, `test/${name}.ts`));
for (const exactOptionalPropertyTypes of [false, true]) {
  const program = ts.createProgram(consumers, {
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
        getCurrentDirectory: () => root,
        getCanonicalFileName: (name) => name,
        getNewLine: () => "\n",
      }),
    );
    process.exitCode = 1;
  } else
    console.log(
      `Built NodeNext consumers passed; exactOptionalPropertyTypes=${exactOptionalPropertyTypes}`,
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
  const symbol = checker.getSymbolAtLocation(file);
  return checker
    .getExportsOfModule(symbol)
    .map((entry) => entry.name)
    .sort();
}
const source = exportsAt(resolve(packageRoot, "src/index.ts"));
const built = exportsAt(resolve(packageRoot, "dist/index.d.ts"));
if (JSON.stringify(source) !== JSON.stringify(built)) {
  console.error(
    "Source/declaration export mismatch",
    source.filter((x) => !built.includes(x)),
    built.filter((x) => !source.includes(x)),
  );
  process.exitCode = 1;
} else console.log(`Public facade parity: ${source.length}/${built.length} exports`);
if (process.argv[2]) {
  const baseline = JSON.parse(readFileSync(resolve(root, process.argv[2]), "utf8"));
  const removed = baseline.filter((name) => !source.includes(name));
  if (removed.length) {
    console.error("Removed baseline exports", removed);
    process.exitCode = 1;
  } else
    console.log(
      `Retained all ${baseline.length} baseline exports; added ${source.length - baseline.length}`,
    );
}
