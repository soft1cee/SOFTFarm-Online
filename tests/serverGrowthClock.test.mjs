import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
const js=ts.transpileModule(fs.readFileSync('src/services/serverGrowthClock.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {ServerGrowthClock}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const trueNow=1798429500000;
const clock=new ServerGrowthClock();
assert.equal(clock.now(trueNow+3000,1000),trueNow-2000);
clock.observe(trueNow,1000);
// Device five seconds fast, server crop still has 850ms left.
assert.ok(clock.now(trueNow+5000,1150)<trueNow+1000);
assert.equal(clock.now(trueNow+5000,2000),trueNow+1000);
// Clock changes locally, maturity does not jump forward by hours.
assert.equal(clock.now(trueNow+60*60*1000,2250),trueNow+1250);
clock.observe(trueNow-100,2250);assert.equal(clock.now(trueNow,2400),trueNow+1400);
clock.observe(trueNow+1300,2450);assert.equal(clock.now(trueNow+3000,2500),trueNow+1350);
console.log('PASS: skew, monotonic progress, out-of-order samples, old server fallback');
