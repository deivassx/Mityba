import fs from 'node:fs/promises';
import {retainedWeeks,retainMenuWindow} from './history.mjs';
import {selectWeeklyRecipes} from './rotation.mjs';

export async function maintainMenuWindow({now=new Date(),validate}={}) {
  if(typeof validate!=='function')throw Error('Būtina meniu validacija prieš išsaugojimą');
  const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
  const catalog=await read('data/catalog.json'),rules=await read('config/planavimo-taisykles.json');
  const menus=[];
  for(const week of retainedWeeks(now)) {
    let menu;
    try { menu=await read('data/history/'+week+'.json'); }
    catch(error) {
      if(error.code!=='ENOENT')throw error;
      const active=await read('data/menu.json');
      if(active.meta.weekStart===week)menu=active;
      else {
        const bank=await read('data/recipe-library.json'),sources=await read('data/sourcing-links.json');
        const {recipes,pairs,sourcingPriority}=selectWeeklyRecipes(catalog.recipes,bank,week,{sources,nutrients:catalog.nutrients});
        menu=structuredClone(catalog);
        const needed=new Set(recipes.flatMap(recipe=>Object.keys(recipe.ingredients)));
        const unresolved=[...needed].filter(id=>rules.recipePreferences.unverifiedIngredientIds.includes(id)||!catalog.products.some(p=>p.id===id));
        menu.meta={...menu.meta,weekStart:week,generatedAt:now.toISOString(),isPlanningSeries:true,isExample:false,purchaseReady:false,recipePreferencesApplied:true,unresolvedIngredientIds:unresolved,sourcingPriority,shoppingTotalEstimateEur:null,status:'Savaitės meniu juodraštis – pirkinių krepšelis nepatvirtintas',pricingNotice:'Receptai suplanuoti iš bibliotekos. Katalogo kainos yra istoriniai orientyrai; konkrečių prekių kainos, atsargos, pristatymas ir pirkinių krepšelis nepatvirtinti.'};
        menu.recipes=recipes;
        menu.products=menu.products.filter(p=>needed.has(p.id)&&!unresolved.includes(p.id));
        menu.stores=menu.stores.filter(s=>menu.products.some(p=>p.store===s.id));
        menu.days=Array.from({length:7},(_,i)=>({date:new Date(Date.parse(week+'T00:00:00Z')+i*86400000).toISOString().slice(0,10),lunch:pairs[i<3?0:1][0],dinner:pairs[i<3?0:1][1]}));
        menu.sessions=pairs.map((pair,i)=>({title:i?'Trečiadienis':'Sekmadienis',subtitle:i?'IV–VII dienoms':'I–III dienoms',summary:pair.map(id=>recipes.find(r=>r.id===id).title).join(' + '),servings:Object.fromEntries(pair.map(id=>[id,i?4:3])),steps:['Kiekvieno recepto ingredientų kiekius padaugink iš porcijų skaičiaus.','Gamink pagal recepto instrukcijas vienoje skardoje; jei netelpa, kepk keliais etapais ta pačia skarda.','Per 2 val. atvėsink, vėlesnėms dienoms skirtas porcijas užšaldyk.'],duration:'Pagal pasirinktų receptų kepimo laiką.'}));
      }
    }
    if(menu.meta.weekStart!==week)throw Error('Meniu failo savaitė nesutampa: '+week);
    validate(menu,false,rules);
    menus.push(menu);
  }
  await retainMenuWindow(menus,{now});
  await fs.writeFile('data/menu.json',JSON.stringify(menus[0],null,2)+'\n');
  return menus;
}
