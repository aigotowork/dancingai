#!/usr/bin/env node
/** @aiPurpose Preserve the explicit focused launcher as an inert alias of the normal application CLI. */
export {main} from '../main.js';
import {main} from '../main.js';
if (import.meta.main) process.exitCode = await main();
