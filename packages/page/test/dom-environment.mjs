/** Install a real browser-like realm before React performs its module-time event feature detection. */
import {JSDOM} from 'jsdom';
const environment = new JSDOM('<!doctype html>', {url:'https://test-environment.invalid/'});
globalThis.window = environment.window;
globalThis.document = environment.window.document;
process.once('exit',()=>environment.window.close());
