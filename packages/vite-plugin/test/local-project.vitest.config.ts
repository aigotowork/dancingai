/** @aiPurpose Run only the local-project integration owners with their prepared package dependencies. */
import { fileURLToPath } from "node:url";
export default {
  root: fileURLToPath(new URL("../../../", import.meta.url)),
  test: { include: ["packages/vite-plugin/test/**/*.test.ts"], testTimeout: 10_000 },
};
