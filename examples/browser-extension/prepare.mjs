import {copyFile} from 'node:fs/promises';
await copyFile(new URL('../../packages/api/assets/browser/dancingai.js', import.meta.url), new URL('./dancingai.js', import.meta.url));
console.log('Prepared local extension artifact.');
