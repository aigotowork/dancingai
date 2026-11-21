import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {staticFiles} from '../shared/static.mjs';
const serve = staticFiles(fileURLToPath(new URL('.', import.meta.url)));
createServer((request, response) => void serve(request, response)).listen(5436, '127.0.0.1', () => console.log('http://127.0.0.1:5436/'));
