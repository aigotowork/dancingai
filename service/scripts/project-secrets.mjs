import {readFileSync} from 'node:fs';
import {join} from 'node:path';

/** Resolve named private inputs only while the manifest is authoritative. */
export function projectSecretResolver(privateDirectory) {
  let secrets;
  return ref => {
    if (process.env[ref] !== undefined) return process.env[ref];
    if (secrets === undefined) {
      try {secrets = JSON.parse(readFileSync(join(privateDirectory, 'project-secrets.json'), 'utf8'));}
      catch (error) {if (error.code !== 'ENOENT') throw error; secrets = {};}
    }
    return Object.hasOwn(secrets, ref) ? secrets[ref] : undefined;
  };
}
