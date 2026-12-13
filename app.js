'use strict';
const KEY = 'bdo-harmony-planner-v1';
const TOP = 1399;
const R = DATA.recipes;
const NAME = (id) => DATA.items[id] ?? String(id);
const TIERS = [
  [1, '試薬'], [2, '血'], [3, '油'], [4, 'エリクサー'], [5, '下位霊薬'], [6, '調和の霊薬'],
];
const fmt = (x) => Math.ceil(x - 1e-9).toLocaleString('ja-JP');
const fmt2 = (x) => x.toFixed(2);

const state = Object.assign(
  { mastery: 2000, count: 100, selfReagent: true, hideDone: false, have: {}, haveRare: {} },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const $ = (id) => document.getElementById(id);

function maxProcChance(m) {
  let p = 0;
  for (const [lv, c] of DATA.mastery) if (lv <= m) p = c;
  return p;
}

// 1回あたりの平均生産数（bdolytics と同じ計算式）
function yieldOf(id) {
  const r = R[id];
  const a = (r.min + r.max) / 2;
  if (r.t !== 'a') return { normal: a, rare: 0, units: a };
  const normal = a + (r.max - a) * maxProcChance(state.mastery);
  const rare = r.rare ? ((r.rare[1] + r.rare[2]) / 2) * 0.2 : 0;
  return { normal, rare, units: normal + rare * (r.rare ? r.rare[3] : 0) };
}

const crafted = (id) => R[id] && (DATA.cat[id] !== 1 || state.selfReagent);
const num = (v) => Math.max(0, Number(v) || 0);
const haveUnits = (id) => num(state.have[id]) + (R[id]?.rare ? num(state.haveRare[id]) * R[id].rare[3] : 0);

// 上の工程から順に、手持ちを差し引いた残りを下の工程へ流す
function compute() {
  const demand = { [TOP]: Math.ceil(num(state.count) / 10) * 10 };
  const steps = {};
  const ids = Object.keys(R).map(Number).filter(crafted).sort((a, b) => DATA.cat[b] - DATA.cat[a]);
  for (const id of ids) {
    const gross = demand[id] || 0;
    const remain = Math.max(0, gross - haveUnits(id));
    const y = yieldOf(id);
    const crafts = remain / y.units;
    for (const [it, q] of R[id].ing) demand[it] = (demand[it] || 0) + crafts * q;
    steps[id] = { gross, remain, crafts, y };
  }
  const mats = {};
  for (const [id, d] of Object.entries(demand)) {
    if (!steps[id]) mats[id] = { need: d, short: Math.max(0, d - num(state.have[id])) };
  }
  return { steps, mats };
}

// 使い道（どの工程で使うか）
function usedIn(id) {
  return Object.keys(R).filter((p) => crafted(p) && R[p].ing.some(([it]) => it == id)).map(NAME);
}

function haveInput(id, rare) {
  const v = (rare ? state.haveRare : state.have)[id] ?? '';
  return `<input type="number" min="0" inputmode="numeric" data-id="${id}" data-rare="${rare ? 1 : ''}" value="${v}">`;
}

function render() {
  const { steps, mats } = compute();
  const matIds = Object.keys(mats).sort((a, b) => NAME(a).localeCompare(NAME(b), 'ja'));
  let html = `<section><h2>集める素材 <span class="sub" id="mat-sum"></span></h2>
    <div class="scroll"><table><thead><tr><th>素材</th><th>必要</th><th>所持</th><th>不足</th></tr></thead><tbody>`;
  for (const id of matIds) {
    html += `<tr id="row-${id}"><td>${NAME(id)}</td><td class="n" id="need-${id}"></td>
      <td>${haveInput(id)}</td><td class="n" id="short-${id}"></td></tr>`;
  }
  html += '</tbody></table></div></section>';

  for (const [cat, label] of TIERS) {
    const ids = Object.keys(steps).filter((id) => DATA.cat[id] === cat);
    if (!ids.length) continue;
    html += `<section><h2>${label} <span class="sub" id="tier-${cat}"></span></h2>
      <div class="scroll"><table><thead><tr><th>工程</th><th>残り</th><th>所持</th><th>作成回数の目安</th><th>今作れる回数</th><th>1回の材料</th></tr></thead><tbody>`;
    for (const id of ids) {
      const r = R[id];
      const rareIn = r.rare
        ? `<label class="rare">上位品（${NAME(r.rare[0])}・${r.rare[3]}個分） ${haveInput(id, true)}</label>` : '';
      const uses = cat < 6 ? `<div class="uses">使い道：${usedIn(id).join('、')}</div>` : '';
      html += `<tr id="row-${id}"><td><b>${NAME(id)}</b>${uses}</td><td class="n" id="remain-${id}"></td>
        <td>${haveInput(id)}${rareIn}</td><td class="n" id="crafts-${id}"></td><td class="n" id="can-${id}"></td>
        <td class="ing">${r.ing.map(([it, q]) => `${NAME(it)}×${q}`).join('、')}</td></tr>`;
    }
    html += '</tbody></table></div></section>';
  }
  $('plan').innerHTML = html;
  update();
}

function update() {
  const { steps, mats } = compute();
  const draught = steps[TOP];
  const y = yieldOf(1180);
  $('summary').textContent =
    `調和の霊薬 ${fmt(draught.gross / 10)}回（${fmt(draught.gross)}個）。` +
    `エリクサー・血・油・試薬は1回あたり平均 ${fmt2(y.normal)}個、エリクサーの上位品は平均 ${fmt2(y.rare)}個（下位霊薬の材料として3個分）。`;

  let done = 0, total = 0;
  const tierDone = {};
  for (const [id, s] of Object.entries(steps)) {
    const cat = DATA.cat[id];
    const ok = s.remain <= 1e-9;
    total++; if (ok) done++;
    tierDone[cat] = tierDone[cat] || [0, 0];
    tierDone[cat][1]++; if (ok) tierDone[cat][0]++;
    $(`remain-${id}`).textContent = ok ? '完了' : fmt(s.remain);
    $(`crafts-${id}`).textContent = ok ? '—' : `${fmt(s.crafts)}回`;
    const can = Math.min(...R[id].ing.map(([it, q]) => Math.floor(haveUnits(it) / q)));
    $(`can-${id}`).textContent = ok ? '—' : `${can.toLocaleString('ja-JP')}回`;
    const row = $(`row-${id}`);
    row.classList.toggle('done', ok);
    row.hidden = ok && state.hideDone;
  }
  for (const [cat, [d, t]] of Object.entries(tierDone)) $(`tier-${cat}`).textContent = `${d} / ${t} 完了`;

  let matDone = 0;
  const matIds = Object.keys(mats);
  for (const id of matIds) {
    const m = mats[id];
    const ok = m.short <= 1e-9;
    if (ok) matDone++;
    $(`need-${id}`).textContent = fmt(m.need);
    $(`short-${id}`).textContent = ok ? 'そろった' : fmt(m.short);
    $(`row-${id}`).classList.toggle('done', ok);
    $(`row-${id}`).hidden = ok && state.hideDone;
  }
  $('mat-sum').textContent = `${matDone} / ${matIds.length} そろった`;
  $('progress').value = done;
  $('progress').max = total;
  $('progress-text').textContent = `工程 ${done} / ${total} 完了`;
}

function init() {
  $('mastery').value = state.mastery;
  $('count').value = state.count;
  $('selfReagent').checked = state.selfReagent;
  $('hideDone').checked = state.hideDone;
  $('mastery').addEventListener('input', (e) => { state.mastery = num(e.target.value); save(); update(); });
  $('count').addEventListener('input', (e) => { state.count = num(e.target.value); save(); update(); });
  $('selfReagent').addEventListener('change', (e) => { state.selfReagent = e.target.checked; save(); render(); });
  $('hideDone').addEventListener('change', (e) => { state.hideDone = e.target.checked; save(); update(); });
  $('plan').addEventListener('input', (e) => {
    const { id, rare } = e.target.dataset;
    if (!id) return;
    const map = rare ? state.haveRare : state.have;
    if (e.target.value === '') delete map[id]; else map[id] = num(e.target.value);
    save(); update();
  });
  $('reset').addEventListener('click', () => {
    if (!confirm('所持数をすべて消します。よろしいですか？')) return;
    state.have = {}; state.haveRare = {}; save(); render();
  });
  render();
}
init();
