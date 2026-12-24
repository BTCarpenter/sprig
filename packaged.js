// Open Food Facts remains separate from the local USDA catalog.
const offFields = "code,product_name,product_name_en,brands,serving_quantity,serving_quantity_unit,serving_size,product_quantity_unit,nutriments";
const productCode = text => /^(?:\d{8}|\d{12,14})$/.test(text);
const normalizeCode = code => code.length === 12 ? "0" + code : code;
const productCache = new Map();
const searches = [];

function packagedFood(product) {
  const n = product.nutriments || {};
  const code = String(product.code || "");
  const title = (product.product_name_en || product.product_name || "").trim();
  const valid = x => x !== "" && x != null && Number.isFinite(+x) && +x >= 0;
  const kj = n["energy-kj_100g"] ?? n.energy_100g;
  const kcal = valid(n["energy-kcal_100g"]) ? +n["energy-kcal_100g"] : valid(kj) ? kj/4.184 : NaN;
  if (!title || !productCode(code) || !valid(kcal) || kcal > 1000) return null;
  const brand = String(product.brands || "").split(",")[0].replace(/^\w\w:/,"").trim();
  const name = brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${title} · ${brand}` : title;
  const liquid = /ml/i.test(product.serving_quantity_unit || product.product_quantity_unit || "") ||
    /\d\s*ml\b/i.test(product.serving_size || "");
  const units = liquid ? [["ml",1],["fl oz",29.57353]] : [["g",1],["oz",28.349523125],["lb",453.59237],["kg",1000]];
  const size = Number(product.serving_quantity);
  if (size > 0 && size <= 10000) units.unshift(["serving",size]);
  const food = {id:"off-"+normalizeCode(code), name, kcal, units, unit:units[0][0], base:liquid ? "ml" : "g"};
  for (const [field,key,factor = 1] of [
    ["proteins","protein"],["carbohydrates","carbs"],["fat","fat"],["fiber","Fiber"],
    ["sugars","Sugars"],["saturated-fat","Saturated fat"],["sodium","Sodium",1000],
    ["potassium","Potassium",1000],["calcium","Calcium",1000],["iron","Iron",1000],
    ["magnesium","Magnesium",1000],["vitamin-c","Vitamin C",1000],["vitamin-a","Vitamin A",1e6],
    ["vitamin-d","Vitamin D",1e6],["vitamin-b12","Vitamin B12",1e6]
  ]) {
    const value = n[field+"_100g"];
    if (valid(value) && +value <= 100) food[key] = value*factor;
  }
  return food;
}

async function findProducts(text, signal) {
  const code = productCode(text);
  const query = code ? normalizeCode(text) : text.toLowerCase();
  if (productCache.has(query)) return productCache.get(query);
  if (!code) {
    while (searches.length && Date.now()-searches[0] >= 60000) searches.shift();
    if (searches.length >= 10) throw Error("limit");
    searches.push(Date.now());
  }
  const url = code ? `https://world.openfoodfacts.org/api/v2/product/${query}.json?fields=${offFields}`
    : `https://search.openfoodfacts.org/search?${new URLSearchParams({q:query,fields:offFields,page_size:24,langs:"en"})}`;
  const response = await fetch(url,{signal,credentials:"omit",referrerPolicy:"no-referrer",
    headers:{"X-User-Agent":"Sprig/1.0 (https://github.com/BTCarpenter/sprig)"}});
  if (code && response.status === 404) return [];
  if (!response.ok) throw Error(response.status === 429 ? "limit" : "offline");
  const data = await response.json();
  const products = code ? [data.product] : data.hits;
  const unique = new Map();
  for (const product of products.filter(Boolean)) {
    const food = packagedFood(product);
    if (!food) continue;
    const key = JSON.stringify([food.name,food.units,...["kcal","protein","carbs","fat","Fiber"].map(k => food[k]?.toFixed(1))]);
    if (!unique.has(key)) unique.set(key,food);
  }
  const results = [...unique.values()];
  if (productCache.size >= 40) productCache.delete(productCache.keys().next().value);
  productCache.set(query,results);
  return results;
}

// Scan a narrow strip in the center of the frame. Images never leave the device.
async function startScanner(video, signal, onCode) {
  const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280}},audio:false});
  const stop = () => {
    stream.getTracks().forEach(track => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
  };
  if (signal.aborted) return stop();
  signal.addEventListener("abort",stop,{once:true});
  video.srcObject = stream;
  await video.play();
  const {Reader, Source, Bitmap, Binarizer} = await import("./barcode.js");
  const reader = new Reader();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d",{willReadFrequently:true});
  canvas.width = Math.min(1280,video.videoWidth);
  canvas.height = 80;
  const height = canvas.height * video.videoWidth / canvas.width;
  let last;
  function scan() {
    if (signal.aborted) return;
    ctx.drawImage(video,0,(video.videoHeight-height)/2,video.videoWidth,height,0,0,canvas.width,canvas.height);
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const source = new Source(new Int32Array(pixels.buffer),canvas.width,canvas.height);
    let code;
    try { code = reader.decode(new Bitmap(new Binarizer(source))).getText(); }
    catch { /* No barcode in this frame. */ }
    if (code && code === last && productCode(code)) return onCode(code);
    last = code;
    setTimeout(scan,140);
  }
  scan();
}
