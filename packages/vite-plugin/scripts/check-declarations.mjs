import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const fixture = await mkdtemp(path.join(root, "tmp-declaration-host-"));
try {
  await copyFile(path.join(root, "test/consumer-typecheck.ts"), path.join(fixture, "consumer.ts"));
  for (const exactOptionalPropertyTypes of [true, false]) {
    await writeFile(
      path.join(fixture, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          exactOptionalPropertyTypes,
        },
        files: ["consumer.ts"],
      }),
    );
    execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", fixture], {
      stdio: "inherit",
    });
  }
  console.log(
    "Strict built Vite/Client API consumers passed in both optional-property modes (peer declaration validation skipped).",
  );
} finally {
  await rm(fixture, { recursive: true, force: true });
}
