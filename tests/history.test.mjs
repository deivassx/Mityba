import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {archiveMenu,retainedWeeks,retainMenuWindow} from '../scripts/history.mjs';
const current=JSON.parse(await fs.readFile(new URL('../data/menu.json',import.meta.url),'utf8'));
const frozen=new Date('2026-12-15T12:00:00Z');
function redated(week,title) {
  const m=structuredClone(current);m.meta.weekStart=week;
  m.days=m.days.map((d,i)=>({...d,date:new Date(Date.parse(week+'T00:00:00Z')+i*86400000).toISOString().slice(0,10)}));
  if(title)m.recipes[0].title=title;
  return m;
}
test('Lietuvos savaitės ribos, sekmadienis, metų ir vasaros laiko sandūros',()=>{
  assert.deepEqual(retainedWeeks(frozen),['2026-12-14','2026-12-21']);
  assert.deepEqual(retainedWeeks(new Date('2026-12-20T21:59:59Z')),['2026-12-14','2026-12-21']);
  assert.deepEqual(retainedWeeks(new Date('2026-12-20T22:00:00Z')),['2026-12-21','2026-12-28']);
  assert.deepEqual(retainedWeeks(new Date('2026-12-31T23:00:00Z')),['2026-12-28','2027-01-04']);
  assert.deepEqual(retainedWeeks(new Date('2026-06-07T21:00:00Z')),['2026-06-08','2026-06-15']);
});
test('pašalina pasenusius ir tolimesnius planus, išsaugo dvi aktualias savaites',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mityba-history-'));
  t.after(async()=>{assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));await fs.rm(dir,{recursive:true});});
  for(const week of ['2026-12-07','2026-12-14','2026-12-21','2026-12-28'])await archiveMenu(redated(week),dir);
  await fs.writeFile(path.join(dir,'notes.txt'),'Palikti');
  await assert.rejects(()=>retainMenuWindow([redated('2026-12-14')],{directory:dir,now:frozen}));
  assert.ok((await fs.readdir(dir)).includes('2026-12-07.json'));
  const menus=[redated('2026-12-14'),redated('2026-12-21')];
  const ix=await retainMenuWindow(menus,{directory:dir,now:frozen});
  assert.deepEqual(ix.map(x=>x.weekStart),['2026-12-21','2026-12-14']);
  assert.deepEqual((await fs.readdir(dir)).sort(),['2026-12-14.json','2026-12-21.json','index.json','notes.txt']);
  for(const menu of menus)assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,menu.meta.weekStart+'.json'),'utf8')),menu);
});
test('svetainė rodo tik dvi savaites, blokuoja seną nuorodą ir perjungia pilną meniu',async()=>{
  const thisWeek=redated('2026-12-14','Šios savaitės receptas'),next=redated('2026-12-21','Ateinančios savaitės receptas');
  const old=redated('2026-12-07','Senas receptas'),future=redated('2026-12-28','Tolimas receptas');
  const nodes=new Map(),requests=[];
  const node=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',addEventListener(){}});return nodes.get(id);};
  const entries=[old,thisWeek,next,future].map(m=>({weekStart:m.meta.weekStart,weekEnd:m.days.at(-1).date,recipes:m.recipes.map(r=>r.title)}));
  const files={'./data/menu.json':old,'./data/history/index.json':entries,'./data/history/2026-12-14.json':thisWeek,'./data/history/2026-12-21.json':next};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[+frozen]));}static now(){return +frozen;}}
  const context=vm.createContext({URL,Intl,Date:Clock,console,location:{href:'https://example.test/Mityba/?week=2026-12-07',protocol:'https:'},window:{addEventListener(){},history:{pushState(){},replaceState(){}}},document:{getElementById:node},fetch:async url=>{requests.push(url);return {ok:!!files[url],status:files[url]?200:404,json:async()=>structuredClone(files[url])};}});
  vm.runInContext(await fs.readFile(new URL('../js/app.js',import.meta.url),'utf8'),context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(node('selected-week').innerHTML,/Ši savaitė/);
  assert.match(node('recipes').innerHTML,/Šios savaitės receptas/);
  assert.doesNotMatch(node('history-list').innerHTML,/2026-12-07|2026-12-28/);
  assert.equal((node('history-list').innerHTML.match(/class="history-card"/g)||[]).length,2);
  await vm.runInContext("selectWeek('2026-12-21')",context);
  assert.match(node('recipes').innerHTML,/Ateinančios savaitės receptas/);
  await vm.runInContext("selectWeek('2026-12-07')",context);
  assert.match(node('history-message').textContent,/tik šios ir ateinančios/);
  assert.ok(!requests.includes('./data/history/2026-12-07.json'));
  await vm.runInContext('selectWeek()',context);
  assert.match(node('recipes').innerHTML,/Šios savaitės receptas/);
});
