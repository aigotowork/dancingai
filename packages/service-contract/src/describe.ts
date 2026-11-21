/** @aiPurpose Project native oRPC/Zod contracts without importing providers or hosts. */
import { isContractProcedure, type AnyContractRouter } from '@orpc/contract';
import type { ContractDescription, OperationDescription, ProjectionDiagnostic } from './descriptors.js';
import type { ServiceMeta } from './metadata.js';
import { projectSchema } from './schema.js';
import type { SchemaProjectionOptions } from './schema.js';

/** @aiPurpose Describe all native procedures. @aiUsage Inspect diagnostics before exposing projected schemas; live validation remains authoritative. */
export function describeContract(router: AnyContractRouter, options: SchemaProjectionOptions = {}): ContractDescription {
  const operations: OperationDescription[] = [];
  const diagnostics: ProjectionDiagnostic[] = [];
  const ancestors = new Set<object>();
  const identities = new Set<string>();

  function visit(node: AnyContractRouter | undefined, path: string[]): void {
    const id = path.join('.');
    if (isContractProcedure(node)) {
      const { inputSchema, outputSchema, meta, route, errorMap } = node['~orpc'];
      const metadata: ServiceMeta = meta;
      const { spec: _spec, ...publicRoute } = route;
      if (!id || path.some(segment => !segment)) {
        diagnostics.push({ operationId: id, severity: 'error', code: 'operation-path', location: 'path', message: 'Operation paths need nonempty segments.' });
      }
      if (identities.has(id)) diagnostics.push({ operationId: id, severity: 'error', code: 'operation-id-collision', location: 'path', message: 'Distinct native property paths produce the same display identity; use unambiguous router keys.' });
      identities.add(id);
      if (_spec !== undefined) diagnostics.push({ operationId: id, severity: 'warning', code: 'openapi-spec-override', location: 'route.spec', message: 'OpenAPI-specific spec overrides require the official OpenAPI generator and are not part of host descriptors.' });
      if (metadata.effect !== 'read' && metadata.effect !== 'write') {
        diagnostics.push({ operationId: id, severity: 'warning', code: 'missing-effect', location: 'metadata.effect', message: 'Declare read/write behavior to derive reliable host hints.' });
      }
      for (const note of metadata.projectionNotes ?? []) {
        diagnostics.push({ operationId: id, severity: 'warning', code: 'projection-note', location: `${note.direction}${note.path ? `.${note.path}` : ''}`, message: note.message });
      }
      operations.push({
        id, path, metadata, route: publicRoute,
        inputSchema: projectSchema(inputSchema, 'input', id, 'input', diagnostics, options),
        outputSchema: projectSchema(outputSchema, 'output', id, 'output', diagnostics, options),
        errors: Object.keys(errorMap).sort().map(code => {
          const error = errorMap[code];
          return { code, status: error.status, message: error.message, dataSchema: projectSchema(error.data, 'output', id, `errors.${code}`, diagnostics, options) };
        }),
      });
      return;
    }
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      throw new TypeError(`Expected an oRPC contract router at ${id || '<root>'}`);
    }
    if (ancestors.has(node)) throw new TypeError(`Cyclic contract router at ${id || '<root>'}`);
    ancestors.add(node);
    for (const key of Object.keys(node).sort()) visit(node[key], [...path, key]);
    ancestors.delete(node);
  }

  visit(router, []);
  return { operations, diagnostics };
}
