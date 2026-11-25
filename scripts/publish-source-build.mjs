import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {collectSourceBuild, publishSourceBuild} from '../packages/api/dist/feedback-service/source-build-publication.js';
export {collectSourceBuild, publishSourceBuild};

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [endpoint, projectId, buildId, assetsBase, output, sourceRoot, commit] = process.argv.slice(2);
  if (!endpoint || !projectId || !buildId || !assetsBase || !output || !sourceRoot) throw new Error('Usage: node scripts/publish-source-build.mjs ENDPOINT PROJECT BUILD ASSETS_BASE OUTPUT SOURCE_ROOT [COMMIT]');
  const publication = await collectSourceBuild({projectId, buildId, assetsBase, output, sourceRoot, commit, sourcePaths: process.env.DANCINGAI_SOURCE_PATHS});
  console.log(JSON.stringify(await publishSourceBuild({endpoint, token: process.env.DANCINGAI_SOURCE_BUILD_TOKEN ?? process.env.DANCINGAI_TOKEN, publication})));
}
