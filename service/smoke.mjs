import {smokeAccess} from './scripts/access-smoke.mjs';

/** Exercise the same current API/Workbench with disposable local providers. */
export async function smoke() {
  await smokeAccess();
}
