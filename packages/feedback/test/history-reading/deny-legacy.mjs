/** Actual default-process import guard: the producer runs outside this process. */
import {registerHooks} from 'node:module';
const forbidden = /\/(?:application\/dist\/(?:index\.js|node\/|journal\/|workbench\/)|storage\/dist\/(?:index\.js|filesystem\/|sqlite\/)|feedback-workbench\/dist\/(?:runtime|server|configuration)\.js)/;
registerHooks({load(url, context, next) {if (forbidden.test(url)) throw new Error('Original mutable module loaded: ' + url); return next(url, context);}});
