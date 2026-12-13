// bdolytics の公開データから調和の霊薬ツリーだけを抜き出して data.js を作る
// 使い方: node tools/build-data.mjs
import { writeFileSync } from 'node:fs';

const API = 'https://bdolytics.com/api/trpc/';
const get = async (ep) => (await (await fetch(API + ep)).json()).result.data;

const [recipes, meta, groups, mastery] = await Promise.all([
  get('calculator.getCraftingRecipes'),
  get('calculator.getCraftingItemMetadata?input=' + encodeURIComponent('{"language":"jp"}')),
  get('calculator.getMaterialGroups'),
  get('calculator.getMasteryAlchemy'),
]);

const TOP = 1399; // 調和の霊薬
const KINDS = [1401, 1403, 1405, 1407]; // [PT] 調和の霊薬 - 人間 / 亜人 / カーマスリビア / エダニア
const LEAF = new Set([6656, 4901]); // 精製水とブラックストーン粉末は購入扱い
const byProduct = new Map(recipes.map((r) => [r.productItemId, r]));
const groupMap = new Map(groups.map((g) => [g.groupId, g.items]));
const items = {};
const out = {};
const cat = {};

function category(id) {
  const n = items[id];
  if (KINDS.includes(id)) return 7;
  if (id === TOP) return 6;
  if (n.endsWith('霊薬')) return 5;
  if (n.includes('エリクサー')) return 4;
  if (n.endsWith('の油')) return 3;
  if (n.endsWith('の血')) return 2;
  return 1;
}

function walk(id) {
  items[id] = meta[id]?.name ?? String(id);
  const r = byProduct.get(id);
  if (!r || LEAF.has(id) || out[id]) return;
  const o = { t: r.lifeskillType === 'alchemy' ? 'a' : 'f', min: r.minProc, max: r.maxProc, ing: [] };
  const rp = r.rareProc;
  if (rp && o.t === 'a') items[rp.itemId] = meta[rp.itemId]?.name ?? String(rp.itemId);
  for (const g of r.ingredients) {
    // 代替素材グループは bdolytics と同じく先頭の素材を使う
    const it = g.type === 'item' ? g.itemId : groupMap.get(g.groupId)[0].itemId;
    o.ing.push([it, g.quantity]);
  }
  out[id] = o;
  cat[id] = category(id);
  for (const [it] of o.ing) walk(it);
}
for (const id of [TOP, ...KINDS]) walk(id);

// エリクサーのレア生産品（上位品）が下位霊薬の材料として何個分になるか
for (const r of Object.values(out)) {
  for (const [it] of r.ing) {
    const src = byProduct.get(it);
    if (!src?.rareProc || src.lifeskillType !== 'alchemy') continue;
    const g = groups.find((x) => x.items[0].itemId === it && x.items.some((y) => y.itemId === src.rareProc.itemId));
    const value = g?.items.find((y) => y.itemId === src.rareProc.itemId)?.value ?? 0;
    out[it].rare = [src.rareProc.itemId, src.rareProc.minProc, src.rareProc.maxProc, value];
  }
}

const data = {
  kinds: [TOP, ...KINDS],
  items,
  recipes: out,
  cat,
  mastery: mastery.map((b) => [b.masteryLevel, b.maxProcChance]),
};
writeFileSync(new URL('../data.js', import.meta.url), 'const DATA = ' + JSON.stringify(data) + ';\n');
console.log('recipes:', Object.keys(out).length, 'items:', Object.keys(items).length);
