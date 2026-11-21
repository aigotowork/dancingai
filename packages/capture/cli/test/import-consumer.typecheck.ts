import type { ProjectClient } from "@dancingai/feedback/clients";
import { verifyCaptureReceipt } from "@dancingai/feedback/intent-history";
import { createCliSource, runSourceCli } from "@icomment/sources/cli";
import type { CaptureReceiptVerifier, CliHostOptions, SourceCliContext } from "@icomment/sources/cli";
import type { SourceBinding } from "@icomment/sources";

/** @aiPurpose Checks Product's real public verifier and Client composition for CLI-C02. @aiUsage Product supplies an existing initialized scope and owns provider/process lifetime; this example creates no provider. */
export async function runExplicitImport(input: {
  readonly argv: readonly string[];
  readonly host: CliHostOptions;
  readonly client: ProjectClient;
  readonly sourceBinding: SourceBinding;
}) {
  const scope = { projectId: input.client.projectId, actor: input.client.actor };
  const verify: CaptureReceiptVerifier = (request, receipt) => verifyCaptureReceipt(scope, request, receipt);
  const context: SourceCliContext = {
    source: createCliSource(input.host), input: { rootDirectory: input.host.rootDirectory },
    client: input.client, sourceBinding: input.sourceBinding, verifyCaptureReceipt: verify,
  };
  return runSourceCli(input.argv, context);
}

// @ts-expect-error The public Product success marker is void, not a second boolean contract.
const invalidVerifier: CaptureReceiptVerifier = () => ({ ok: true, value: true });
void invalidVerifier;
