/** @aiPurpose Derive CLI descriptors from a single native contract description. */
import type { CLICommandDescriptor, ContractDescription, JSONSchema, ProjectionDiagnostic } from './descriptors.js';
import { cliFieldSchema, isCLIObjectSchema } from './cli-schema.js';

const emptyInput: JSONSchema = { type: 'object', properties: {}, additionalProperties: false };

/** @aiPurpose Reject incomplete schema projections. @aiUsage Call before consuming operation descriptions outside the supplied host projectors. */
export function assertContractProjection(description: ContractDescription): void {
  const errors = description.diagnostics.filter(item => item.severity === 'error');
  if (errors.length) throw new Error(errors.map(item => `${item.operationId}:${item.location}: ${item.message}`).join('\n'));
}

/** @aiPurpose Derive command paths, argument overrides and schemas. @aiUsage Hosts retain parsing, I/O, confirmation and official Client invocation. */
export function projectCLI(description: ContractDescription): CLICommandDescriptor[] {
  assertContractProjection(description);
  const commands = description.operations.filter(operation => operation.metadata.cli !== false).map(operation => {
    const cli = operation.metadata.cli || {};
    return {
      operationId: operation.id,
      path: operation.path,
      command: cli.command ?? operation.path,
      description: cli.description ?? operation.metadata.description ?? operation.route.description ?? operation.metadata.title ?? operation.route.summary ?? operation.id,
      inputSchema: operation.inputSchema ?? emptyInput,
      inputField: cli.inputField,
      outputSchema: operation.outputSchema,
      arguments: cli.arguments ?? [],
      effect: operation.metadata.effect,
      permissions: operation.metadata.permissions ?? [],
    };
  });
  for (const command of commands) {
    if (!command.command.length || command.command.some(segment => !segment || /\s/.test(segment))) {
      throw new Error(`Invalid CLI command path for ${command.operationId}`);
    }
    if (command.inputField && !isCLIObjectSchema(command.inputSchema.properties?.[command.inputField], command.inputField)) {
      throw new Error(`CLI inputField must name an existing object field: ${command.operationId}:${command.inputField}`);
    }
    for (const argument of command.arguments) {
      if (!cliFieldSchema(command.inputSchema, argument.field)) {
        throw new Error(`Unknown CLI input field ${command.operationId}:${argument.field}`);
      }
    }
  }
  assertUnique(commands.map(command => command.command.join(' ')), 'CLI command');
  return commands;
}

function assertUnique(names: readonly string[], kind: string): void {
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) throw new Error(`Duplicate ${kind}: ${name}`);
    seen.add(name);
  }
}
