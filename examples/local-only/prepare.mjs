import {copyFile} from 'node:fs/promises';
await copyFile(new URL('../../packages/page/dist/browser/dancingai.global.js', import.meta.url), new URL('./dancingai.js', import.meta.url));
console.log('Prepared local browser artifact.');
