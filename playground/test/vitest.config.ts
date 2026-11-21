/** @aiPurpose Bound Page mount regression checks; native CSS scope and geometry are verified in Chrome. */
import {defineConfig} from 'vitest/config';
export default defineConfig({test: {include: ['packages/page/test/presentation-dom.test.tsx'], maxWorkers: 1, minWorkers: 1, onConsoleLog(log) {if (log.startsWith('Error: Could not parse CSS stylesheet')) return false;}}});
