import type { CommandRequest, ProjectClient } from "@dancingai/feedback/clients";
import type { SourceDescriptor } from "@icomment/sources";
import { createCliSource, runSourceCli } from "@icomment/sources/cli";
import type { CliHostOptions } from "@icomment/sources/cli";

/** @aiPurpose Checks the executable owner's profile-before-init composition against real public exports. @aiUsage Product supplies explicit canonical identities and durable plan persistence; Sources does neither. */
export async function previewAfterExplicitInitialization(input: {
  readonly host: CliHostOptions;
  readonly argv: readonly string[];
  readonly client: ProjectClient;
  readonly buildInitialization: (descriptor: SourceDescriptor, host: CliHostOptions) => CommandRequest<"initializeProject">;
  readonly persistOriginalRequest: (request: CommandRequest<"initializeProject">) => Promise<void>;
}) {
  const source = createCliSource(input.host);
  const descriptor = await source.profile();
  const request = input.buildInitialization(descriptor, input.host);
  await input.persistOriginalRequest(request);
  const result = await input.client.initializeProject(request);
  if (result.status !== "committed") return result;
  return runSourceCli(input.argv, {
    source,
    client: input.client,
    sourceBinding: { sourceId: request.initialization.source.sourceId },
    input: { rootDirectory: input.host.rootDirectory },
  });
}

// @ts-expect-error A factory cannot silently fall back to cwd.
createCliSource({ externalIdentity: "explicit-source" });
// @ts-expect-error Profile acquisition does not take application project identity.
createCliSource({ externalIdentity: "explicit-source", rootDirectory: "/explicit", projectId: "project-1" });
