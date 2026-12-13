'use strict';
const KEY = 'bdo-harmony-planner-v2';
const R = DATA.recipes;
const NAME = (id) => DATA.items[id] ?? String(id);
const TIERS = [
  [1, '試薬を作る'], [2, '血を作る'], [3, '油を作る'], [4, 'エリクサーを作る'], [5, '下位霊薬を作る'], [6, '調和の霊薬を作る'],
  [7, '[PT] 調和の霊薬を作る'],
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
  { kind: DATA.kinds[0], mastery: 2000, count: 100, selfReagent: true, hideDone: false, done: {} },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);
const topId = () => (DATA.kinds.includes(Number(state.kind)) ? Number(state.kind) : DATA.kinds[0]);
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

// 選んだ霊薬から、作る工程をレシピの順にたどる
function walkSteps() {
  const order = [];
  (function walk(id) {
    if (!crafted(id) || order.includes(id)) return;
    order.push(id);
    for (const [it] of R[id].ing) walk(String(it));
  })(String(topId()));
  return order;
}

// 上の工程から順に必要数を流す。作成済みの工程から下へは流さない
function compute(skipDone) {
  const demand = { [topId()]: Math.ceil(num(state.count) / 10) * 10 };
  const steps = {};
  const ids = walkSteps().sort((a, b) => DATA.cat[b] - DATA.cat[a]);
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

function usedIn(id, steps) {
  return Object.keys(steps).filter((p) => R[p].ing.some(([it]) => it == id)).map(NAME);
}

// 表ごとの行（見出しのチェックでまとめて切り替える単位）
let groups = {};

function render() {
  const { steps, mats } = compute(false);
  groups = { mat: Object.keys(mats).sort((a, b) => NAME(a).localeCompare(NAME(b), 'ja')) };
  // レシピをたどった順に並べ、同じ下位霊薬に使うエリクサーを隣り合わせにする
  const order = walkSteps();
  for (const [cat] of TIERS) groups[cat] = order.filter((id) => DATA.cat[id] === cat);

  const head = (g) => `<th class="c"><input type="checkbox" data-group="${g}" title="この表をまとめて切り替え"></th>`;
  const box = (id) => `<input type="checkbox" data-id="${id}">`;
  let n = 1;
  let html = `<section><h2><span class="step">${n++}.</span>素材を集める<span class="sub" id="sum-mat"></span></h2>
    <div class="scroll"><table class="mat"><thead><tr>${head('mat')}<th>素材</th><th class="n">必要数</th></tr></thead><tbody>`;
  for (const id of groups.mat) {
    html += `<tr id="row-${id}"><td class="c">${box(id)}</td><td>${NAME(id)}</td><td class="n" id="need-${id}"></td></tr>`;
  }
  html += '</tbody></table></div></section>';

  for (const [cat, label] of TIERS) {
    if (!groups[cat].length) continue;
    html += `<section><h2><span class="step">${n++}.</span>${label}<span class="sub" id="sum-${cat}"></span></h2>
      <div class="scroll"><table><thead><tr>${head(cat)}<th>名前</th><th class="n">必要数</th><th class="n">作成回数</th><th class="n">時間</th><th>1回の材料</th></tr></thead><tbody>`;
    for (const id of groups[cat]) {
      const uses = id != topId() ? `<div class="uses">使う工程：${usedIn(id, steps).join('、')}</div>` : '';
      html += `<tr id="row-${id}"><td class="c">${box(id)}</td><td><b>${NAME(id)}</b><span class="ready" id="ready-${id}">材料がそろいました</span>${uses}</td>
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
  $('yield').innerHTML =
    `<div class="big">${fmt2(y.normal)}個</div>` +
    `<div class="sub">エリクサーの上位品は平均 ${fmt2(y.rare)}個（下位霊薬の材料としては3個分）</div>`;
  const sum = (s, t) => Object.entries(s).reduce((a, [id, x]) => a + (R[id].t === t ? x.sec : 0), 0);
  for (const t of ['a', 'f']) $(`time-${t}`).textContent = `${fmtTime(sum(left.steps, t))} / ${fmtTime(sum(steps, t))}`;

  // 作り終えた工程の材料は不要になるので、自動で済みにする
  const auto = (id) => !state.done[id] && (left.steps[id] ?? left.mats[id]).need <= 1e-9;
  const isDone = (id) => !!state.done[id] || auto(id);
  for (const [id, s] of Object.entries(steps)) {
    $(`need-${id}`).textContent = fmt(s.need);
    $(`crafts-${id}`).textContent = `${fmt(s.crafts)}回`;
    $(`time-${id}`).textContent = fmtTime(s.sec);
    $(`ready-${id}`).hidden = isDone(id) || !R[id].ing.every(([it]) => isDone(it));
  }
  for (const [id, m] of Object.entries(mats)) $(`need-${id}`).textContent = fmt(m.need);

  let done = 0, total = 0;
  for (const [g, ids] of Object.entries(groups)) {
    if (!ids.length) continue;
    let d = 0;
    for (const id of ids) {
      const ok = isDone(id);
      if (ok) d++;
      const box = document.querySelector(`input[data-id="${id}"]`);
      box.checked = ok;
      box.disabled = auto(id);
      box.title = auto(id) ? '上の工程を作り終えたので不要です' : '';
      $(`row-${id}`).classList.toggle('done', ok);
      $(`row-${id}`).hidden = ok && state.hideDone;
    }
    const head = document.querySelector(`input[data-group="${g}"]`);
    head.checked = d === ids.length;
    head.indeterminate = d > 0 && d < ids.length;
    $(`sum-${g}`).textContent = `${d} / ${ids.length} 済み`;
    if (g !== 'mat') { done += d; total += ids.length; }
  }
  $('progress').value = done;
  $('progress').max = total;
  $('progress-text').textContent = `工程 ${done} / ${total} 済み`;
}

function init() {
  $('mastery').value = state.mastery;
  $('count').value = state.count;
  $('selfReagent').checked = state.selfReagent;
  $('hideDone').checked = state.hideDone;
  $('kind').innerHTML = DATA.kinds.map((k) => `<option value="${k}">${NAME(k)}</option>`).join('');
  $('kind').value = topId();
  $('kind').addEventListener('change', (e) => { state.kind = Number(e.target.value); save(); render(); });
  $('mastery').addEventListener('input', (e) => { state.mastery = num(e.target.value); save(); update(); });
  $('count').addEventListener('input', (e) => { state.count = num(e.target.value); save(); update(); });
  $('selfReagent').addEventListener('change', (e) => { state.selfReagent = e.target.checked; save(); render(); });
  $('hideDone').addEventListener('change', (e) => { state.hideDone = e.target.checked; save(); update(); });
  $('plan').addEventListener('change', (e) => {
    const { id, group } = e.target.dataset;
    const ids = group ? groups[group] : id ? [id] : [];
    for (const x of ids) if (e.target.checked) state.done[x] = true; else delete state.done[x];
    save(); update();
  });
  $('reset').addEventListener('click', () => {
    if (!confirm('チェックをすべて外します。よろしいですか？')) return;
    state.done = {}; save(); render();
  });
  render();
}
init();
