import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {nextWeekStart,assertTargetWeek} from '../scripts/planner.mjs';

test('trečiadienį išlaiko einamąją ir ateinančią savaitę, pirmadienį pašalina seną ir paruošia naują juodraštį',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mityba-publish-'));
  t.after(async()=>{assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));await fs.rm(dir,{recursive:true});});
  await fs.cp(new URL('../data/',import.meta.url),path.join(dir,'data'),{recursive:true});
  await fs.cp(new URL('../config/',import.meta.url),path.join(dir,'config'),{recursive:true});
  const read=async p=>JSON.parse(await fs.readFile(path.join(dir,p),'utf8'));
  // Fixed fixture dates keep this test independent of the live two-week window.
  for(const [fixture,week] of [['shopping-menu','2026-12-14'],['fallback-menu','2026-12-21']]) {
    const menu=JSON.parse(await fs.readFile(new URL('./fixtures/'+fixture+'.json',import.meta.url),'utf8'));
    menu.meta.weekStart=week;
    menu.days=menu.days.map((d,i)=>({...d,date:new Date(Date.parse(week+'T00:00:00Z')+i*86400000).toISOString().slice(0,10)}));
    await fs.writeFile(path.join(dir,'data/history',week+'.json'),JSON.stringify(menu));
    if(week==='2026-12-14')await fs.writeFile(path.join(dir,'data/menu.json'),JSON.stringify(menu));
  }
  const before=await read('data/menu.json');
  const planner=new URL('../scripts/planner.mjs',import.meta.url).href;
  const windowModule=new URL('../scripts/menu-window.mjs',import.meta.url).href;
  const run=code=>execFileSync(process.execPath,['--input-type=module','-e',code],{cwd:dir});
  run(`import {generate} from ${JSON.stringify(planner)}; await generate(new Date('2026-12-16T17:00:00Z'));`);
  assert.deepEqual(await read('data/menu.json'),before);
  assert.equal((await read('data/history/index.json')).length,2);
  run(`import {validate} from ${JSON.stringify(planner)}; import {maintainMenuWindow} from ${JSON.stringify(windowModule)}; await maintainMenuWindow({now:new Date('2026-12-21T01:00:00Z'),validate});`);
  assert.equal((await read('data/menu.json')).meta.weekStart,'2026-12-21');
  const draft=await read('data/history/2026-12-28.json');
  assert.equal(draft.meta.purchaseReady,false);
  assert.equal(draft.meta.isPlanningSeries,true);
  assert.equal((await read('data/history/index.json')).length,2);
  await assert.rejects(()=>read('data/history/2026-12-14.json'),{code:'ENOENT'});
});
test('tikslinė generavimo savaitė pagal Lietuvos laiką',()=>{
  assert.equal(nextWeekStart(new Date('2026-11-11T17:00:00Z')),'2026-11-16');
  assert.equal(nextWeekStart(new Date('2026-11-15T22:30:00Z')),'2026-11-23');
  assert.throws(()=>assertTargetWeek({meta:{weekStart:'2026-11-09'}},'2026-11-16'),/tikslinės savaitės/);
});
