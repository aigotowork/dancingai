import assert from 'node:assert/strict';
import {run,bridge,connect} from './driver.mjs';
const c=await connect();try{const facts=await bridge('facts');assert.equal(facts.children.length,0);assert.equal(facts.messages.length,0);await c.screenshot('smoke-idle');console.log(JSON.stringify({ownedRenderer:c.target.id,codePid:run.pid,idleChildren:0}));}finally{c.close()}
