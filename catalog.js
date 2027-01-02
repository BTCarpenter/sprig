// Display names and preferred measures for common searches. Nutrients and
// household weights always come from the corresponding FoodData Central record.
const staples = new Map([
  [171287, ["Egg, whole", "large", "egg"]],
  [171477, ["Chicken breast, roasted · skinless", "g", "salad"]],
  [168878, ["White rice, cooked", "cup", "bowl"]],
  [173944, ["Banana", "medium", "banana"]],
  [174266, ["Peanut butter, smooth · salted", "tbsp", "toast"]],
  [171688, ["Apple with skin", "medium", "apple"]],
  [170894, ["Greek yogurt, plain · nonfat", "container", "bowl"]],
  [172187, ["Scrambled egg", "large", "egg"]],
  [173424, ["Hard-boiled egg", "large", "egg"]],
  [169704, ["Brown rice, cooked", "cup", "bowl"]],
  [171077, ["Chicken breast, raw · skinless", "g", "salad"]],
  [171705, ["Avocado", "avocado", "salad"]],
  [171265, ["Whole milk", "cup", "cup"]],
  [171890, ["Black coffee, brewed", "cup", "cup"]],
  [172688, ["Whole wheat bread", "slice", "toast"]],
  [171413, ["Olive oil", "tbsp"]],
  [175168, ["Atlantic salmon, farmed · cooked", "g", "fish"]],
  [170379, ["Broccoli, raw", "cup", "salad"]],
  [170093, ["Baked potato with skin", "potato medium"]],
  [173905, ["Oatmeal, cooked in water", "cup", "bowl"]],
  [173904, ["Rolled oats, dry", "cup", "bowl"]],
  [174683, ["Grapes, red or green", "grapes", "berries"]],
  [167762, ["Strawberries", "medium", "berries"]],
  [171711, ["Blueberries", "berries", "berries"]],
  [169097, ["Orange", "fruit", "citrus"]],
  [170393, ["Carrot, raw", "medium", "salad"]],
  [170457, ["Tomato, raw", "medium", "salad"]],
  [170567, ["Almonds", "almond"]],
  [173410, ["Butter, salted", "tbsp"]],
  [173414, ["Cheddar cheese", "oz"]],
  [168322, ["Bacon, pan-fried", "slice"]],
  [169737, ["Pasta, cooked", "cup", "bowl"]],
  [171794, ["Ground beef, 90% lean · cooked", "g"]],
  [173735, ["Black beans, cooked", "cup", "bowl"]],
  [169640, ["Honey", "tbsp"]],
  [169655, ["Granulated sugar", "tsp"]],
  [173647, ["Tap water", "fl oz", "cup"]]
]);

const words = text => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  .split(/\s+/).filter(Boolean).map(w => w.replace(/ies$/, "y").replace(/oes$/, "o").replace(/([^s])s$/, "$1"));
const aliases = {
  grams:"g", gram:"g", ounces:"oz", ounce:"oz", pounds:"lb", pound:"lb", lbs:"lb",
  kilograms:"kg", kilogram:"kg", cups:"cup", tablespoon:"tbsp", tablespoons:"tbsp",
  teaspoon:"tsp", teaspoons:"tsp", slices:"slice", servings:"serving", pieces:"piece"
};
const unitKey = label => {
  if (/^fl oz\b/i.test(label)) return "fl oz";
  const first = label.toLowerCase().split(/[\s,(]/)[0];
  return Object.hasOwn(aliases, first) ? aliases[first] : first;
};
function parseSearch(input) {
  const text = input.trim().toLowerCase().replace(/½/g, " 1/2").replace(/¼/g, " 1/4").replace(/¾/g, " 3/4").trim();
  const match = text.match(/^(?:(\d+)\s+(?=\d+\/))?(\d+\/\d+|\d*\.?\d+)\s*(.*)$/);
  if (!match || /^\d+%/.test(text)) return {terms: words(text)};
  const [, whole, numeric, rest] = match;
  const [a,b = 1] = numeric.split("/").map(Number);
  const amount = Number(whole || 0) + a / b;
  const unit = /^fl oz\b/.test(rest) ? "fl oz" : unitKey(rest);
  const measured = /^(g|kg|oz|fl oz|ml|lb|cup|tbsp|tsp|slice|piece|serving|large|medium|small)$/.test(unit);
  const name = measured ? rest.replace(/^(fl oz|\S+)\s*(of\s+)?/, "") : rest;
  return {amount, unit: measured ? unit : null, terms:words(name), name};
}

let catalog = [], nutrientKeys = [], nutrientColumns;
const searchText = name => ` ${words(name).join(" ")} `;
async function loadFoods() {
  const url = "sr-search.gz?v=1";
  const cache = await globalThis.caches?.open("sprig-data").catch(() => null);
  const cached = await cache?.match(url);
  const previous = "sr-legacy.gz?v=1";
  const legacy = !cached && await cache?.match(previous);
  // Don't block an existing installation on a slow network during upgrade.
  const download = !cached && fetch(url).catch(() => null);
  const response = cached || legacy || await download;
  if (!response?.ok) throw Error("Database unavailable");
  const copy = !cached && !legacy && cache ? response.clone() : null;
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const [keys, ids, names, columns, weights, terms] = await new Response(stream).json();
  nutrientKeys = keys;
  nutrientColumns = columns;
  // v26's cached rows are still usable during an offline upgrade.
  catalog = ids.map((record,i) => {
    const id = columns ? record : record[0];
    const description = columns ? names[i] : record[1];
    const [name = description, preferred, art] = staples.get(id) || [];
    const common = staples.has(id);
    const tokens = common ? searchText(name+" "+description) : terms?.[i] || searchText(description);
    return {id:`usda-${id}`, name, art, preferred, values:columns ? i : record[2],
      measures:columns ? weights[i] : record[3], tokens, common};
  });
  if (copy) cache.put(url,copy).catch(console.error);
  if (legacy) download.then(fresh => {
    if (fresh?.ok) return cache.put(url,fresh).then(() => cache.delete(previous));
  }).catch(console.error);
}
function expand(row) {
  if (row.values == null) return row;
  const {id, name, art, measures, preferred, values} = row;
  const units = measures.filter(([name],i) => measures.findIndex(([other]) => name === other) === i);
  units.push(["g",1], ["oz",28.349523125], ["lb",453.59237], ["kg",1000]);
  const unit = units.find(([label]) => label === preferred || unitKey(label) === preferred)?.[0] || measures[0]?.[0] || "g";
  const food = {id, name, art, units, unit};
  nutrientKeys.forEach((key,i) => {
    const value = nutrientColumns ? nutrientColumns[i][values] : values[i];
    if (value != null) food[key] = value;
  });
  return food;
}
const weight = food => food.units?.find(([label]) => label === food.unit)?.[1];
const scale = (food, amount = 1) => amount * (food.units ? weight(food) / 100 : 1);

// Reuse personal tokens and narrow the previous prefix as the user types.
// Only filter by the first term here: units and other terms can change freely.
let searchPool;
function candidates(recent,prefix) {
  if (searchPool?.recent !== recent || searchPool.catalog !== catalog) {
    const personal = recent.filter(f => !catalog.length || !f.id.startsWith("usda-"))
      .map(food => ({...food,tokens:searchText(food.name)}));
    searchPool = {recent,catalog,history:new Map(recent.map(f => [f.id,f])),all:personal.concat(catalog)};
  }
  if (prefix !== searchPool.prefix) {
    const source = searchPool.prefix && prefix.startsWith(searchPool.prefix) ? searchPool.matches : searchPool.all;
    searchPool.matches = source.filter(food => food.tokens.includes(" "+prefix));
    searchPool.prefix = prefix;
  }
  return searchPool;
}
function lookup(input, recent, limit = 24, mealOrder = []) {
  const {terms, amount, unit} = parseSearch(input);
  if (!terms.length || (amount !== undefined && !(amount >= .001 && amount <= 99999))) return [];
  const {history,matches} = candidates(recent,terms[0]);
  const rest = terms.slice(1);
  const hits = [];
  for (const food of matches) {
    const {tokens, common} = food;
    if (!rest.every(t => tokens.includes(" "+t))) continue;
    const previous = history.get(food.id);
    if (unit && !["g","kg","lb","oz"].includes(unit) && food.measures && !food.measures.some(([u]) => unitKey(u) === unit)) continue;
    if (unit && !food.measures && !food.units?.some(([u]) => unitKey(u) === unit) && !(unit === "serving" && !food.units)) continue;
    const rank = previous ? mealOrder.indexOf(food.id) : -1;
    const score = (rank < 0 ? 0 : 20 - rank) + (previous ? 12 : 0) + (common ? 25 : 0) + (tokens.startsWith(` ${terms[0]} `) ? 14 : 0)
      + (previous ? Math.min(6, previous.uses || 1) : 0)
      + (["usda-168878","usda-171477"].includes(food.id) ? 2 : 0)
      + terms.filter(t => tokens.includes(` ${t} `)).length * 50 - food.name.length / 50;
    hits.push({food, previous, score});
  }
  return hits.sort((a,b) => b.score - a.score).slice(0,limit).map(hit => {
    const base = expand(hit.food);
    const choice = hit.previous || base;
    const label = unit ? choice.units?.find(([u]) => unitKey(u) === unit)?.[0] : amount ? base.unit : choice.unit;
    const portion = amount ?? hit.previous?.lastAmount ?? (label === "g" ? 100 : label === "fl oz" ? 8 : 1);
    return {food:{...choice, unit:label}, portion};
  });
}

function commonFoods() {
  return [...staples.keys()].slice(0,8).map(id => catalog.find(row => row.id === `usda-${id}`))
    .filter(Boolean).map(row => {
      const food = expand(row);
      return {food,portion:food.unit === "g" ? 100 : 1};
    });
}

// Keep the decoded rows and token index in the worker. Only matches cross back.
if (typeof document === "undefined") {
  let library = [];
  self.onmessage = ({data}) => {
    if (data.library) library = data.library;
    self.postMessage({id:data.id,foods:lookup(data.query,library,24,data.mealOrder)});
  };
  loadFoods().catch(console.error).finally(() => {
    self.postMessage({common:commonFoods()});
  });
}
