import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {validate,validateRecipePreferences} from '../scripts/planner.mjs';
const file=async p=>JSON.parse(await fs.readFile(new URL('../'+p,import.meta.url),'utf8'));

test('Publikuojamos tik dvi gretimos savaitės su keturiais receptais ir aiškia juodraščio būsena',async()=>{
  const index=await file('data/history/index.json');
  assert.equal(index.length,2);
  const weeks=index.map(x=>x.weekStart).sort();
  assert.equal(Date.parse(weeks[1])-Date.parse(weeks[0]),7*86400000);
  const names=(await fs.readdir(new URL('../data/history/',import.meta.url))).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  assert.deepEqual(names,weeks.map(w=>w+'.json'));
  const signatures=new Set();
  for(const week of weeks){
    const menu=await file('data/history/'+week+'.json');
    validate(menu,false);validateRecipePreferences(menu);
    assert.equal(menu.meta.isPlanningSeries,true);
    assert.equal(menu.meta.purchaseReady,false);
    assert.equal(menu.recipes.length,4);
    assert.ok(menu.meta.unresolvedIngredientIds.every(id=>!menu.products.some(p=>p.id===id)));
    for(const recipe of menu.recipes){assert.ok(!signatures.has(recipe.id));signatures.add(recipe.id);}
  }
  const main=await file('data/menu.json');
  assert.equal(main.meta.weekStart,weeks[0]);
  const invalid=structuredClone(main);invalid.meta.purchaseReady=true;
  assert.throws(()=>validate(invalid,false),/Juodraštis/);
});
