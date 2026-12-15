import fs from 'node:fs/promises';
import path from 'node:path';
import {readFileSync} from 'node:fs';

export function retainedWeeks(now=new Date()) {
  const {menuRetention}=JSON.parse(readFileSync(new URL('../config/planavimo-taisykles.json',import.meta.url),'utf8'));
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:menuRetention.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  const date=new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
  return [date.toISOString().slice(0,10),new Date(+date+7*86400000).toISOString().slice(0,10)];
}

export async function retainMenuWindow(menus,{directory='data/history',now=new Date()}={}) {
  const weeks=retainedWeeks(now);
  if(menus.length!==2 || weeks.some(week=>!menus.some(menu=>menu.meta.weekStart===week)))throw Error('Reikia šios ir ateinančios savaitės meniu');
  // Resolve and check every target before deleting individual dated menu files.
  const root=path.resolve(directory);
  await fs.mkdir(root,{recursive:true});
  const obsolete=(await fs.readdir(root)).filter(file=>/^\d{4}-\d{2}-\d{2}\.json$/.test(file)&&!weeks.includes(file.slice(0,10)));
  for(const file of obsolete) {
    const target=path.resolve(root,file);
    if(path.dirname(target)!==root)throw Error('Neleistinas meniu šalinimo kelias');
  }
  for(const menu of menus)await archiveMenu(menu,root);
  for(const file of obsolete)await fs.unlink(path.join(root,file));
  return archiveMenu(menus.find(menu=>menu.meta.weekStart===weeks[0]),root);
}

export async function archiveMenu(menu, directory='data/history') {
  const week=menu.meta.weekStart;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(week) || !Array.isArray(menu.days) || menu.days.length!==7) throw Error('Netinkamas archyvuojamas meniu');
  await fs.mkdir(directory,{recursive:true});
  await fs.writeFile(path.join(directory,week+'.json'),JSON.stringify(menu,null,2)+'\n');
  const entries=[];
  for(const file of await fs.readdir(directory)) {
    if(!/^\d{4}-\d{2}-\d{2}\.json$/.test(file)) continue;
    const saved=JSON.parse(await fs.readFile(path.join(directory,file),'utf8'));
    entries.push({weekStart:saved.meta.weekStart,weekEnd:saved.days.at(-1).date,generatedAt:saved.meta.generatedAt,isExample:saved.meta.isExample===true,isPlanningSeries:saved.meta.isPlanningSeries===true,recipes:saved.recipes.map(r=>r.title),photo:saved.recipes[0]?.photo});
  }
  entries.sort((a,b)=>b.weekStart.localeCompare(a.weekStart));
  await fs.writeFile(path.join(directory,'index.json'),JSON.stringify(entries,null,2)+'\n');
  return entries;
}
