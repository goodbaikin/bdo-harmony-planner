'use strict';
const KEY = 'bdo-harmony-planner-v2';
const TOP = 1399;
const R = DATA.recipes;
const NAME = (id) => DATA.items[id] ?? String(id);
const TIERS = [
  [1, '試薬'], [2, '血'], [3, '油'], [4, 'エリクサー'], [5, '下位霊薬'], [6, '調和の霊薬'],
];
// 製作時間：錬金は1回1秒、霊薬の簡易錬金は1回6秒
const ALCHEMY_SEC = 1;
const SIMPLE_SEC = 6;
const fmt = (x) => Math.ceil(x - 1e-9).toLocaleString('ja-JP');
const fmt2 = (x) => x.toFixed(2);
const fmtTime = (sec) => {
  const m = Math.ceil(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m}分`;
};

const state = Object.assign(
  { mastery: 2000, count: 100, selfReagent: true, hideDone: false, done: {} },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const $ = (id) => document.getElementById(id);
const num = (v) => Math.max(0, Number(v) || 0);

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

// 上の工程から順に必要数を流す。作成済みの工程から下へは流さない
function compute(skipDone) {
  const demand = { [TOP]: Math.ceil(num(state.count) / 10) * 10 };
  const steps = {};
  const ids = Object.keys(R).map(Number).filter(crafted).sort((a, b) => DATA.cat[b] - DATA.cat[a]);
  for (const id of ids) {
    const need = demand[id] || 0;
    const y = yieldOf(id);
    const crafts = skipDone && state.done[id] ? 0 : need / y.units;
    for (const [it, q] of R[id].ing) demand[it] = (demand[it] || 0) + crafts * q;
    const sec = crafts * (R[id].t === 'a' ? ALCHEMY_SEC : SIMPLE_SEC);
    steps[id] = { need, crafts, sec };
  }
  const mats = {};
  for (const [id, d] of Object.entries(demand)) if (!steps[id]) mats[id] = { need: d };
  return { steps, mats };
}

function usedIn(id) {
  return Object.keys(R).filter((p) => crafted(p) && R[p].ing.some(([it]) => it == id)).map(NAME);
}

const check = (id) => `<input type="checkbox" data-id="${id}"${state.done[id] ? ' checked' : ''}>`;

function render() {
  const { steps, mats } = compute(false);
  const matIds = Object.keys(mats).sort((a, b) => NAME(a).localeCompare(NAME(b), 'ja'));
  let html = `<section><h2>集める素材 <span class="sub" id="mat-sum"></span></h2>
    <div class="scroll"><table><thead><tr><th>そろった</th><th>素材</th><th>必要</th></tr></thead><tbody>`;
  for (const id of matIds) {
    html += `<tr id="row-${id}"><td class="c">${check(id)}</td><td>${NAME(id)}</td><td class="n" id="need-${id}"></td></tr>`;
  }
  html += '</tbody></table></div></section>';

  for (const [cat, label] of TIERS) {
    const ids = Object.keys(steps).filter((id) => DATA.cat[id] === cat);
    if (!ids.length) continue;
    html += `<section><h2>${label} <span class="sub" id="tier-${cat}"></span></h2>
      <div class="scroll"><table><thead><tr><th>作った</th><th>工程</th><th>作る数</th><th>作成回数の目安</th><th>時間</th><th>1回の材料</th></tr></thead><tbody>`;
    for (const id of ids) {
      const uses = cat < 6 ? `<div class="uses">使い道：${usedIn(id).join('、')}</div>` : '';
      html += `<tr id="row-${id}"><td class="c">${check(id)}</td><td><b>${NAME(id)}</b> <span class="ready" id="ready-${id}">材料そろい</span>${uses}</td>
        <td class="n" id="need-${id}"></td><td class="n" id="crafts-${id}"></td><td class="n" id="time-${id}"></td>
        <td class="ing">${R[id].ing.map(([it, q]) => `${NAME(it)}×${q}`).join('、')}</td></tr>`;
    }
    html += '</tbody></table></div></section>';
  }
  $('plan').innerHTML = html;
  update();
}

function update() {
  const { steps, mats } = compute(false);
  const left = compute(true);
  const y = yieldOf(1180);
  $('summary').textContent =
    `調和の霊薬 ${fmt(steps[TOP].need / 10)}回（${fmt(steps[TOP].need)}個）。` +
    `エリクサー・血・油・試薬は1回あたり平均 ${fmt2(y.normal)}個、エリクサーの上位品は平均 ${fmt2(y.rare)}個（下位霊薬の材料として3個分）。`;
  const sum = (s, t) => Object.entries(s).reduce((a, [id, x]) => a + (R[id].t === t ? x.sec : 0), 0);
  const line = (label, t) => `${label} ${fmtTime(sum(steps, t))}（残り ${fmtTime(sum(left.steps, t))}）`;
  $('time').textContent = `製作時間の目安：${line('錬金', 'a')}／${line('簡易錬金', 'f')}`;

  // 作成済みの工程より下で使わなくなった素材・工程は完了扱い
  const isDone = (id) => !!state.done[id] || (left.steps[id] ?? left.mats[id]).need <= 1e-9;
  let done = 0, total = 0;
  const tierDone = {};
  for (const [id, s] of Object.entries(steps)) {
    const cat = DATA.cat[id];
    const ok = isDone(id);
    total++; if (ok) done++;
    tierDone[cat] = tierDone[cat] || [0, 0];
    tierDone[cat][1]++; if (ok) tierDone[cat][0]++;
    $(`need-${id}`).textContent = fmt(s.need);
    $(`crafts-${id}`).textContent = `${fmt(s.crafts)}回`;
    $(`time-${id}`).textContent = fmtTime(s.sec);
    $(`ready-${id}`).hidden = ok || !R[id].ing.every(([it]) => isDone(it));
    const row = $(`row-${id}`);
    row.classList.toggle('done', ok);
    row.hidden = ok && state.hideDone;
  }
  for (const [cat, [d, t]] of Object.entries(tierDone)) $(`tier-${cat}`).textContent = `${d} / ${t} 完了`;

  let matDone = 0;
  const matIds = Object.keys(mats);
  for (const id of matIds) {
    const ok = isDone(id);
    if (ok) matDone++;
    $(`need-${id}`).textContent = fmt(mats[id].need);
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
  $('plan').addEventListener('change', (e) => {
    const { id } = e.target.dataset;
    if (!id) return;
    if (e.target.checked) state.done[id] = true; else delete state.done[id];
    save(); update();
  });
  $('reset').addEventListener('click', () => {
    if (!confirm('チェックをすべて外します。よろしいですか？')) return;
    state.done = {}; save(); render();
  });
  render();
}
init();
