// CNC 선반 기계 조작 연습 — 화면 (#/op 단계 목록, #/op/<단계> 보기 + 따라 하기)
import { Machine, TOOL_INFO, MODES, STOCKS, MACH } from './model.js';
import { STEPS, GROUPS, stepById, keyId } from './steps.js';
import { Tracker, startSnap } from './flow.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f3 = (um) => (um / 1000).toFixed(3);
const p2 = (n) => String(n).padStart(2, '0');
const n4 = (v) => +(+v).toFixed(4);
const later = (ms) => new Promise((r) => setTimeout(r, ms));
const ABORT = { abort: true };
const MODE_EN = { EDIT: 'EDIT', MEM: 'AUTO', MDI: 'MDI', HND: 'HANDLE', JOG: 'JOG', REF: 'REF.' };

// ---------- 진행 기록: cnc:op = { stock, gn: [완료한 단계 id], sg: [...] }
function loadProg(store) {
  const o = store.get('op', null) || {};
  return { stock: STOCKS[o.stock] ? o.stock : 'gn', gn: Array.isArray(o.gn) ? o.gn : [], sg: Array.isArray(o.sg) ? o.sg : [] };
}
const nextOf = (P) => STEPS.find((s) => !P[P.stock].includes(s.id)) || STEPS[0];
let carry = null;   // [다음 단계] 로 넘어갈 때 지금 기계 상태를 그대로 이어 간다

const stockBtns = (cur) => Object.entries(STOCKS).map(([k, S]) => `<button type="button" class="op-sbtn${k === cur ? ' on' : ''}" data-stock="${k}" aria-pressed="${k === cur}">${S.name} ${S.size}</button>`).join('');

/** 과정 선택 화면에 넣는 카드 */
export function opsCard(store) {
  const P = loadProg(store);
  return `<a class="basic-card op-hcard" href="#/op">
    <span class="basic-tag">시험 전 기계 익히기</span>
    <span class="basic-main"><b>CNC 선반 기계 조작</b><small>공구 터치 · 워크좌표계 · 공구 옵셋 · 홈 시험 가공(G01·G04)을 모션으로 보고 직접 따라 하기 (${STEPS.length}단계, 두 과정 공통)</small></span>
    <span class="basic-codes"><i>MDI</i><i>핸들</i><i>C 입력</i><i>G01·G04</i></span>
    <span class="basic-foot"><span class="basic-prog">완료 <b>${P[P.stock].length}</b> / ${STEPS.length}</span><span class="btn primary">조작 연습 →</span></span>
  </a>`;
}

/** #/op, #/op/<id> */
export function pageOps(app, store, id, deco = {}) {
  const st = id ? stepById(id) : null;
  return st ? pageStep(app, store, st, !!deco.play) : pageIntro(app, store, deco);
}

// ======================================================================
// 단계 목록
function pageIntro(app, store, deco) {
  document.title = 'CNC 선반 기계 조작 · CNC 선반 실기 연습실';
  app.className = 'home';
  const draw = () => {
    const P = loadProg(store), done = P[P.stock], nx = nextOf(P);
    const card = (s) => `<a class="op-scard${done.includes(s.id) ? ' done' : ''}" href="#/op/${s.id}">
      <span class="op-sno">${s.label}</span>
      <span class="op-sbody"><b>${esc(s.title)}</b><small>${esc(s.manual)}</small></span>
      ${done.includes(s.id) ? '<span class="tag ok">완료</span>' : ''}</a>`;
    app.innerHTML = `
    <section class="hx basic op-hero">
      <div class="hx-in">
        <div class="hx-txt">
          <a class="hx-back" href="#/">← 과정 선택</a>
          <span class="rule"></span>
          <h1>CNC 선반<br>기계 조작</h1>
          <p class="hx-lead">시험장 기계 앞에서 당황하지 않도록 — <b>주축 회전 → 공구 터치 → 워크좌표계 → 공구 옵셋(형상)</b>을 매뉴얼 순서대로, 이어서 <b>홈 시험 가공(G01·G04)</b>까지 <b>모션으로 먼저 보고</b>, 조작반·MDI 키·핸들로 <b>직접 따라 해</b> 봅니다.</p>
          <div class="hx-cta"><a class="btn primary lg" href="#/op/${nx.id}">${done.length ? `${nx.label}단계 이어서 하기 →` : '1단계부터 시작 →'}</a></div>
          <div class="op-stockpick"><span>소재</span>${stockBtns(P.stock)}</div>
          <p class="hx-prog">진행: 완료 <b>${done.length}</b> / ${STEPS.length} 단계 (${STOCKS[P.stock].name} 소재)</p>
        </div>
        <ol class="hx-how">
          <li><b>▶ 모션 보기</b><span>손가락이 누르는 버튼, 돌리는 핸들, 움직이는 공구를 차례로 봅니다.</span></li>
          <li><b>✋ 따라 하기</b><span>조작반·MDI 키·핸들을 직접 눌러 목표를 하나씩 채웁니다.</span></li>
          <li><b>💡 힌트</b><span>틀리거나 막히면 눌러야 할 곳이 반짝입니다.</span></li>
          <li><b>✔ 완료</b><span>17번까지 공구 옵셋(형상) 표를 완성하고, 18~20번에서 G01·G04 로 홈을 시험 가공해 옵셋을 확인합니다.</span></li>
        </ol>
      </div>
      ${deco.leaves || ''}
    </section>
    ${deco.wave || ''}
    <div class="wrap">
      <section class="sec">
        <div class="sec-h"><span class="rule"></span><h2>안전 수칙 먼저!</h2><p class="muted">시뮬레이션에서도 같은 규칙을 지켜야 다음으로 넘어갈 수 있어요.</p></div>
        <ul class="op-safe">
          <li><b>비상 정지</b> 버튼 위치를 먼저 확인합니다. 이상하면 바로 누릅니다.</li>
          <li>주축이 도는 동안 <b>손·캘리퍼스</b>를 공작물에 대지 않습니다. 측정·척 작업은 <b>주축 정지</b> 후에.</li>
          <li>회전하는 기계 가까이에서는 <b>장갑을 끼지 않고</b>, 보안경을 씁니다.</li>
          <li><b>척 렌치</b>는 쓰고 나서 반드시 뺍니다.</li>
          <li><b>공구 교환</b> 전에는 공구를 공작물에서 충분히 뺍니다.</li>
          <li>터치는 <b>×100 → ×10 → ×1</b> 로 배율을 줄이며 천천히. 칩이 살짝 나면 멈춥니다.</li>
        </ul>
      </section>
      ${Object.keys(GROUPS).map(Number).map((g) => `<section class="sec">
        <div class="sec-h"><span class="rule"></span><h2>${GROUPS[g]}</h2></div>
        <div class="op-sgrid">${STEPS.filter((s) => s.grp === g).map(card).join('')}</div>
      </section>`).join('')}
    </div>`;
    $$('[data-stock]', app).forEach((b) => { b.onclick = () => { const P2 = loadProg(store); P2.stock = b.dataset.stock; store.set('op', P2); draw(); }; });
  };
  draw();
  return null;
}

// ======================================================================
// 장면 (기계 모습): 세계 좌표 z(오른쪽 +), r(위 +) → SVG (z, −r), 단위 mm
const NS = 'vector-effect="non-scaling-stroke"';
const W = (z, r) => `${n4(z)},${n4(-r)}`;
const TOOL_SHAPE = {
  turn: { ins: [[0, 0], [0.05, 0], [7.9, 0.69], [7.2, 5.4], [0.55, 6.2]], hold: [[1.6, 5], [9.6, 5], [9.6, 80], [1.6, 80]] },
  groove: { ins: [[0, 0], [3, 0], [3, 7.5], [0, 7.5]], hold: [[0, 7], [10, 7], [10, 80], [0, 80]] },
  thread: { ins: [[-3, 5.196], [0, 0], [3, 5.196], [3, 7], [-3, 7]], hold: [[-4, 6.5], [6, 6.5], [6, 80], [-4, 80]] },
};
function sceneSvg(m, o) {
  const id = o.id, zc = m.zc, out = [];
  out.push(`<defs>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--steel-2)"/><stop offset=".33" stop-color="var(--steel-1)"/><stop offset=".55" stop-color="var(--steel-1)"/><stop offset="1" stop-color="var(--steel-2)"/></linearGradient>
    ${o.loupe ? '' : `<pattern id="${id}p" patternUnits="userSpaceOnUse" width="12" height="5"><rect width="12" height=".55" fill="#fff" opacity=".45"/><rect y="2.4" width="7" height=".3" fill="#000" opacity=".12"/></pattern>`}
  </defs>`);
  // 공작물
  const top = m.prof.flatMap((p) => [W(p.a, p.ra), W(p.b, p.rb)]);
  const bot = m.prof.slice().reverse().flatMap((p) => [W(p.b, -p.rb), W(p.a, -p.ra)]);
  const wp = top.concat(bot).join(' ');
  if (!o.loupe) out.push(`<line class="op-cl" x1="${zc - 90}" y1="0" x2="120" y2="0" ${NS}/>`);
  out.push(`<polygon class="op-wp" points="${wp}" fill="url(#${id}s)" ${NS}/>`);
  if (!o.loupe && m.sp.dir) {
    out.push(`<clipPath id="${id}c"><polygon points="${wp}"/></clipPath><g clip-path="url(#${id}c)"><rect class="op-streak ${m.sp.dir > 0 ? 'cw' : 'ccw'}" x="${zc - 40}" y="-45" width="${-zc + 60}" height="90" fill="url(#${id}p)"/></g>`);
  }
  // 깎인 면 (밝은 선)
  const mc = m.prof.filter((p) => p.m).map((p) => `M${W(p.a, p.ra)}L${W(p.b, p.rb)}M${W(p.a, -p.ra)}L${W(p.b, -p.rb)}`).join('');
  if (mc) out.push(`<path class="op-mc" d="${mc}" ${NS}/>`);
  if (o.loupe && m.prof.length) { const L = m.prof[m.prof.length - 1]; out.push(`<path class="op-mc face" d="M${W(L.b, L.rb)}L${W(L.b, -L.rb)}" ${NS}/>`); }
  // 척
  const jr = m.rAt(zc - 0.5) || 25;
  const jaw = (s) => [[zc - 12, jr], [zc, jr], [zc, jr + 11], [zc - 5, jr + 11], [zc - 5, 46], [zc - 12, 46]].map(([z, r]) => W(z, s * r)).join(' ');
  out.push(`<rect class="op-chuck" x="${zc - 90}" y="-64" width="78" height="128" rx="3" ${NS}/><polygon class="op-jaw" points="${jaw(1)}" ${NS}/><polygon class="op-jaw" points="${jaw(-1)}" ${NS}/>`);
  // 상대 좌표 0 (지금 공구 기준), 공작물 원점
  const T = TOOL_INFO[m.tool];
  if (!o.loupe && T) {
    const zw = (m.rel.z0 + T.dz) / 1000, ru = (m.rel.x0 + T.dx) / 2000;
    if (zw > zc - 2 && zw < 60) out.push(`<line class="op-ref" x1="${n4(zw)}" y1="-58" x2="${n4(zw)}" y2="34" ${NS}/><text class="op-reft" x="${n4(zw + 0.8)}" y="31">W0</text>`);
    if (ru > -2 && ru < 60) out.push(`<line class="op-ref" x1="${zc}" y1="${n4(-ru)}" x2="80" y2="${n4(-ru)}" ${NS}/><text class="op-reft" x="${n4(Math.max(zc + 2, m.face() + 9))}" y="${n4(-ru - 0.9)}">U0</text>`);
    const zo = (m.shift.z - MACH.z) / 1000, xo = (m.shift.x - MACH.x) / 2000;
    if (Math.abs(zo) < 60 && Math.abs(xo) < 3) out.push(`<g class="op-org"><circle cx="${n4(zo)}" cy="${n4(-xo)}" r="1.6" ${NS}/><path d="M${n4(zo - 2.6)},${n4(-xo)}h5.2M${n4(zo)},${n4(-xo - 2.6)}v5.2" ${NS}/><text x="${n4(zo + 2.2)}" y="${n4(-xo + 5.2)}">공작물 원점</text></g>`);
  }
  // 공구
  const p = m.tip();
  if (p && T) {
    const S = TOOL_SHAPE[T.kind];
    const P = (pts) => pts.map(([u, v]) => W(p.z + u, p.r + v)).join(' ');
    out.push(`<g class="op-tool">${o.loupe ? '' : `<rect class="op-tur" x="${n4(p.z - 9)}" y="${n4(-p.r - 80)}" width="27" height="54" rx="2" ${NS}/>`}<polygon class="op-hold" points="${P(S.hold)}" ${NS}/><polygon class="op-ins" points="${P(S.ins)}" ${NS}/>${o.loupe ? '' : `<text class="op-tl" x="${n4(p.z + (T.kind === 'thread' ? -3.2 : 1.2))}" y="${n4(-p.r - 30)}">T${p2(m.tool)}</text>`}</g>`);
    if (o.cool) {   // 절삭유: 노즐에서 날끝으로
      const nz = p.z + 15, nr = p.r + 26;
      out.push(`<g class="op-cool"><path class="op-noz" d="M${W(nz + 5, nr + 4)}L${W(nz, nr)}" ${NS}/><path class="op-jet" d="M${W(nz, nr)}Q${W(p.z + 7, p.r + 17)} ${W(p.z + 0.6, p.r + 0.8)}" ${NS}/></g>`);
    }
  } else if (!o.loupe) {
    const z = (m.mz) / 1000, r = m.mx / 2000;
    out.push(`<g class="op-tool empty"><rect class="op-tur" x="${n4(z - 9)}" y="${n4(-r - 80)}" width="27" height="54" rx="2" ${NS}/><text class="op-tl" x="${n4(z - 5)}" y="${n4(-r - 30)}">T${p2(m.tool)} 빈 자리</text></g>`);
  }
  return out.join('');
}

// ======================================================================
// 조작반 HTML — 실제 CNC 선반 조작반 모양 (위: NC 화면 + MDI 키, 아래: 기계 조작반)
// 버튼 그림 (14×12, 흰 선)
const IC = {
  edit: '<path d="M2.5 10.5l1-3.3 5.8-5.8 2.3 2.3-5.8 5.8z M8.2 2.5l2.3 2.3"/>',
  auto: '<path d="M1.5 2.5h6v7h-6z M6 6h6.5 M10.5 4l2 2-2 2"/>',
  mdi: '<path d="M3 1.5h5.5L11 4v6.5H3z M5 6h4 M5 8.3h2.5"/>',
  remote: '<path d="M1.5 2.5h11V9h-11z M5 11h4 M7 9v2"/>',
  wheel: '<circle cx="7" cy="6" r="4.6"/><circle cx="7" cy="6" r="1.3"/><path d="M7 1.4v2"/>',
  jog: '<path d="M1 8.5l3-4 3 4 3-4 3 4"/>',
  ref: '<circle cx="7" cy="6" r="3.6"/><path d="M7 .8v10.4 M1.8 6h10.4"/>',
  clamp: '<path d="M2.5 1.5v9 M11.5 1.5v9 M2.5 6h3 M11.5 6h-3 M5.5 4v4 M8.5 4v4"/>',
  unclamp: '<path d="M2.5 1.5v9 M11.5 1.5v9 M2.5 6H4 M11.5 6H10 M5 4v4 M9 4v4"/>',
  left: '<path d="M12.5 6h-11 M4.5 3l-3 3 3 3"/>',
  right: '<path d="M1.5 6h11 M9.5 3l3 3-3 3"/>',
  up: '<path d="M7 11V1.5 M4 4.5l3-3 3 3"/>',
  down: '<path d="M7 1v9.5 M4 7.5l3 3 3-3"/>',
  turret: '<path d="M7 1l4.6 2.6v4.8L7 11 2.4 8.4V3.6z"/><circle cx="7" cy="6" r="1.4"/>',
  drop: '<path d="M7 1.3S3.6 5.6 3.6 7.7a3.4 3.4 0 0 0 6.8 0C10.4 5.6 7 1.3 7 1.3z"/>',
  door: '<path d="M2 1.5h10v9H2z M7 1.5v9"/>',
  catcher: '<path d="M2 3.5v5h10v-5 M4.5 6.5h5"/>',
  cw: '<path d="M10.8 3.6A4.4 4.4 0 1 0 11.4 7.4 M11 .9v2.8H8.2"/>',
  ccw: '<path d="M3.2 3.6A4.4 4.4 0 1 1 2.6 7.4 M3 .9v2.8h2.8"/>',
  stop: '<circle cx="7" cy="6" r="4.6"/><path d="M4.6 6h4.8"/>',
  rapid: '<path d="M1 7.5c1.6-4 3.2-4 4.4 0s2.8 4 4.4 0 2.4-3 3.2-1.5"/>',
};
const ic = (k) => (k ? `<svg viewBox="0 0 14 12" aria-hidden="true">${IC[k]}</svg>` : '');
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** 조작반 버튼: 불(LED) · 그림 · 영어 · 작은 한글 */
const PB = (op, en, ko, i = '', c = '') => `<button type="button" class="op-pb${c ? ' ' + c : ''}${i ? '' : ' noi'}" data-op="${op}" aria-label="${plain(en)}${ko ? ' ' + plain(ko) : ''}"><i class="led"></i>${ic(i)}<b>${en}</b>${ko ? `<small>${ko}</small>` : ''}</button>`;
/** 테두리 + 가운데 제목이 있는 버튼 묶음 */
const GRP = (t, ko, n, body, c = '') => `<div class="op-grp${c ? ' ' + c : ''}" style="--n:${n}"><span class="op-gt">${t}${ko ? ` <em>${ko}</em>` : ''}</span><div class="op-btns">${body}</div></div>`;

// MDI 키: [조작 id, 글자, SHIFT 글자, 줄, 칸, 종류, 줄 수]  (6·10 칸은 띄우는 칸)
const KP_TOP = [
  ['key:RESET', 'RESET', '', 1, 1, 'f'], ['key:O', 'O', '(', 1, 2], ['key:N', 'N', ')', 1, 3], ['key:G', 'G', 'E', 1, 4], ['key:P', 'P', 'C', 1, 5],
  ['key:7', '7', '', 1, 7, 'n'], ['key:8', '8', '', 1, 8, 'n'], ['key:9', '9', '', 1, 9, 'n'], ['info:ALTER', 'CALC<br>ALTER', '', 1, 11, 'f'],
  ['info:HELP', 'HELP', '', 2, 1, 'f', 2], ['key:X', 'X', 'U', 2, 2], ['key:Y', 'Y', 'V', 2, 3], ['key:Z', 'Z', 'W', 2, 4], ['key:Q', 'Q', '?', 2, 5],
  ['key:4', '4', '', 2, 7, 'n'], ['key:5', '5', '', 2, 8, 'n'], ['key:6', '6', '', 2, 9, 'n'], ['info:INSERT', 'INSERT', '', 2, 11, 'f'],
  ['key:I', 'I', ',', 3, 2], ['key:J', 'J', 'A', 3, 3], ['key:K', 'K', '^', 3, 4], ['key:R', 'R', '%', 3, 5],
  ['key:1', '1', '', 3, 7, 'n'], ['key:2', '2', '', 3, 8, 'n'], ['key:3', '3', '', 3, 9, 'n'], ['info:DELETE', 'DELETE', '', 3, 11, 'f'],
  ['info:ABC', 'ABC<br>abc', '', 4, 1, 'f'], ['key:M', 'M', '#', 4, 2], ['key:S', 'S', '=', 4, 3], ['key:T', 'T', '*', 4, 4], ['key:L', 'L', '+', 4, 5],
  ['key:-', '−', '', 4, 7, 'n'], ['key:0', '0', '', 4, 8, 'n'], ['key:.', '·', '', 4, 9, 'n'], ['key:INPUT', 'INPUT', '', 4, 11, 'f inp', 2],
  ['key:SHIFT', 'SHIFT', '', 5, 1, 'f sh'], ['key:F', 'F', '[', 5, 2], ['key:D', 'D', ']', 5, 3], ['key:H', 'H', '&', 5, 4], ['key:B', 'B', 'SP', 5, 5],
  ['key:/', '/', '', 5, 7, 'n'], ['key:EOB', 'EOB', '', 5, 8, 'f'], ['key:CAN', 'CAN', '', 5, 9, 'f'],
];
// 아래 두 줄: [조작 id, 글자, 줄, 칸, 종류]
const KP_BOT = [
  ['info:AUXK', 'CTRL', '1', 1], ['info:AUXK', 'AUX', '1', 2], ['info:PAGE', 'PAGE<br>▲', '1', 3],
  ['info:AUXK', 'ALT', '2', 1], ['info:AUXK', 'TAB', '2', 2], ['info:PAGE', 'PAGE<br>▼', '2', 3],
  ['info:CURLR', '◀', '1 / span 2', 5, 'ar mid'], ['key:UP', '▲', '1', 6, 'ar'], ['key:DOWN', '▼', '2', 6, 'ar'], ['info:CURLR', '▶', '1 / span 2', 7, 'ar mid'],
  ['key:POS', 'POS', '1', 9], ['key:PROG', 'PROG', '1', 10], ['key:OFS', 'OFS<br>SET', '1', 11], ['info:CUSTOM', 'CUS-<br>TOM1', '1', 12],
  ['info:SYSTEM', 'SYS-<br>TEM', '2', 9], ['info:MESSAGE', 'MES-<br>SAGE', '2', 10], ['info:GRAPH', 'GRAPH', '2', 11], ['info:CUSTOM', 'CUS-<br>TOM2', '2', 12],
];
/** SHIFT 를 먼저 눌러야 나오는 글자 → 그 키 (예: 'key:U' → 'key:X') */
const SHIFTED = {};
for (const [op, , sh] of KP_TOP) if (sh) SHIFTED['key:' + (sh === 'SP' ? ' ' : sh)] = op;
const keyTop = ([op, l, sh, r, c, cls = '', rs = 1]) => `<button type="button" class="op-k${cls ? ' ' + cls : ''}" data-op="${op}"${sh ? ` data-sh="${sh}"` : ''} style="grid-row:${r} / span ${rs};grid-column:${c}" aria-label="${plain(l)}${sh ? ' (SHIFT ' + sh + ')' : ''}">${sh ? `<s>${sh}</s>` : ''}<b>${l}</b></button>`;
const keyBot = ([op, l, r, c, cls = '']) => `<button type="button" class="op-k f${cls ? ' ' + cls : ''}" data-op="${op}" style="grid-row:${r};grid-column:${c}" aria-label="${plain(l).replace('▲', '위').replace('▼', '아래').replace('◀', '왼쪽').replace('▶', '오른쪽')}"><b>${l}</b></button>`;

/** 핸들(수동 펄스 발생기) 눈금판: 100 칸, 돌리면 같이 돈다 */
function dialSvg() {
  let t = '', nums = '';
  for (let i = 0; i < 100; i++) {
    const a = i * 3.6 * Math.PI / 180, r1 = i % 10 ? (i % 5 ? 43.5 : 42) : 40, r2 = 46.5;
    t += `M${n4(r1 * Math.sin(a))},${n4(-r1 * Math.cos(a))}L${n4(r2 * Math.sin(a))},${n4(-r2 * Math.cos(a))}`;
  }
  for (let i = 0; i < 10; i++) nums += `<text transform="rotate(${i * 36}) translate(0,-33)">${i * 10}</text>`;
  return `<svg viewBox="-50 -50 100 100" aria-hidden="true">
    <defs><radialGradient id="opkn" cx=".4" cy=".34" r=".75"><stop offset="0" stop-color="#55595f"/><stop offset=".55" stop-color="#1c1d20"/><stop offset="1" stop-color="#0a0a0b"/></radialGradient></defs>
    <circle r="49.5" fill="#101113"/><circle r="48" fill="#1e2024" stroke="#50545a" stroke-width="1"/>
    <path d="${t}" stroke="#eef1f4" stroke-width=".9"/>
    <g class="op-dnum">${nums}</g>
    <circle r="25.5" fill="url(#opkn)" stroke="#000" stroke-width="1.2"/>
    <circle cy="-14" r="6.6" fill="#060607" stroke="#3d4046" stroke-width="1"/><circle cx="-1.6" cy="-15.6" r="2.3" fill="#2e3136"/>
  </svg>`;
}

function cncHtml() {
  const skp = Array.from({ length: 10 }, (_, i) => `<button type="button" class="op-skp" data-op="info:SKE" aria-label="소프트 키 ${i + 1}"></button>`);
  const B = PB;
  return `<section class="op-cnc" aria-label="CNC 선반 조작반">
  <div class="op-upper">
    <div class="op-scr">
      <div class="op-brand"><b>CNC LATHE</b><span>NC 화면 · MDI 키</span></div>
      <div class="op-lcd" aria-live="off"></div>
      <div class="op-skrow"><button type="button" class="op-ska" data-op="info:SKM" aria-label="소프트 키 앞 메뉴">◀</button>${skp.slice(0, 5).join('')}<i></i>${skp.slice(5).join('')}<button type="button" class="op-ska" data-op="info:SKM" aria-label="소프트 키 다음 메뉴">▶</button></div>
    </div>
    <div class="op-kp" role="group" aria-label="MDI 키">
      <div class="op-kp1">${KP_TOP.map(keyTop).join('')}</div>
      <div class="op-kp2">${KP_BOT.map(keyBot).join('')}</div>
    </div>
  </div>
  <div class="op-lower">
    <div class="op-colA">
      <div class="op-es"><span class="op-lbl">EMERGENCY STOP<em>비상 정지</em></span>
        <button type="button" class="op-estop" data-op="estop" aria-label="비상 정지"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.6 7.4A7.4 7.4 0 1 1 8.4 4.9"/><path d="M18 3v4.6h-4.6"/></svg></i></button></div>
      <div class="op-mpg"><span class="op-lbl">HANDLE<em>핸들</em></span>
        <div class="op-whl">
          <button type="button" class="op-jog" data-jog="-1" aria-label="핸들 − 방향으로 한 칸">−</button>
          <div class="op-wheel" data-op="hnd:wheel" tabindex="0" role="slider" aria-label="핸들 — 시계 방향으로 돌리면 +, 반대로 돌리면 − (화살표 키로도 돌아감)"><div class="op-dial">${dialSvg()}</div></div>
          <button type="button" class="op-jog" data-jog="1" aria-label="핸들 + 방향으로 한 칸">+</button>
        </div>
      </div>
      <div class="op-cs">
        <div><span class="op-lbl">CYCLE<br>START<em>자동 시작</em></span><button type="button" class="op-cyc" data-op="cycle" aria-label="사이클 스타트"><i class="op-lamp"></i></button></div>
        <div><span class="op-lbl">FEED<br>HOLD<em>이송 정지</em></span><button type="button" class="op-fh" data-op="ui:hold" aria-label="피드 홀드"><i class="op-lamp"></i></button></div>
      </div>
    </div>
    <div class="op-colB">
      ${GRP('MODE SELECT', '모드 선택', 7, B('mode:EDIT', 'EDIT', '편집', 'edit') + B('mode:MEM', 'AUTO', '자동 운전', 'auto') + B('mode:MDI', 'MDI', '수동 입력', 'mdi') + B('info:REMOTE', 'REMOTE', '원격', 'remote') + '<i></i>' + B('mode:HND', 'HANDLE', '핸들', 'wheel') + B('mode:JOG', 'JOG', '조그', 'jog') + B('mode:REF', 'REF.', '원점 복귀', 'ref'), 'mode')}
      <div class="op-row">
        ${GRP('HANDLE AXIS', '핸들 축', 4, B('hnd:axis:X', 'X', '지름', 'wheel') + B('hnd:axis:Z', 'Z', '길이', 'wheel') + B('info:AXC', 'C', 'C 축', 'wheel') + B('info:AX4', '4', '4 축', 'wheel'))}
        ${GRP('TAIL STOCK BODY', '', 2, B('info:TS', 'CLAMP', '심압대 고정', 'clamp') + B('info:TS', 'UNCLAMP', '심압대 풀기', 'unclamp'))}
      </div>
      <div class="op-row">
        ${GRP('MULTIPLY', '배율', 4, B('hnd:mult:1', 'X1', '0.001', 'wheel') + B('hnd:mult:10', 'X10', '0.01', 'wheel') + B('hnd:mult:100', 'X100', '0.1', 'wheel') + B('info:CHIP', 'CHIP<br>CONV', '칩 배출'))}
        ${GRP('C-AXIS SHIFT', '', 2, B('info:CS', 'RET', '후퇴', 'left') + B('info:CS', 'ADV', '전진', 'right'))}
      </div>
      <div class="op-row2">
        <div class="op-r2l">
          <div class="op-row">${GRP('TURRET', '', 1, B('tool', 'TURRET', '<span class="op-tno">공구 T01</span>', 'turret', 'tur'))}${GRP('COOLANT', '절삭유', 3, B('ui:cool:AUTO', 'AUTO', '자동', 'drop') + B('ui:cool:ON', 'ON', '켜기', 'drop') + B('ui:cool:OFF', 'OFF', '끄기', 'drop'))}</div>
          <div class="op-row">${GRP('AUTO DOOR', '', 2, B('info:DOOR', 'OPEN', '문 열기', 'door') + B('info:DOOR', 'CLOSE', '문 닫기', 'door'))}${GRP('PART CATCHER', '', 2, B('info:PC', 'RET', '후퇴', 'catcher') + B('info:PC', 'ADV', '전진', 'catcher'))}</div>
        </div>
        ${GRP('SPINDLE', '주축', 3, B('info:GEAR', 'GEAR<br>HIGH', '고속', '', 'blue') + '<i></i>' + B('info:GEAR', 'GEAR<br>LOW', '저속', '', 'blue') + B('sp:CW', 'CW', '정회전', 'cw') + B('sp:STOP', 'STOP', '정지', 'stop', 'red') + B('sp:CCW', 'CCW', '역회전', 'ccw'), 'spin')}
      </div>
    </div>
    <div class="op-colC">
      ${GRP('FUNCTION', '기능', 4, B('info:SBK', 'SINGLE<br>BLOCK', '한 줄씩') + B('info:OPT', 'OPT.<br>STOP', '선택 정지') + B('info:BDT', 'BLOCK<br>DELETE', '블록 스킵') + B('info:MLK', 'MC<br>LOCK', '기계 잠금') + B('info:DRN', 'DRY<br>RUN', '드라이 런') + B('info:PRS', 'PROG.<br>RESTART', '재개') + B('info:ARS', 'AUTO<br>RESTART', '반복') + B('info:ALM', 'ALARM<br>RESET', '알람 해제', '', 'yel'))}
      ${GRP('RAPID OVERRIDE', '급속', 4, B('ui:rapid:0', 'F0', '최저', 'rapid') + B('ui:rapid:25', '25', '%', 'rapid') + B('ui:rapid:50', '50', '%', 'rapid') + B('ui:rapid:100', '100', '%', 'rapid'))}
      ${GRP('JOG FEED', '조그 이송', 3, B('info:JOG', '−4', '', 'left') + B('info:JOG', '+X', '', 'up', 'blue') + B('info:JOG', '+C') + B('info:JOG', '−Z', '', 'left', 'blue') + B('info:JOG', 'RAPID', '급속', 'rapid') + B('info:JOG', '+Z', '', 'right', 'blue') + B('info:JOG', '−C') + B('info:JOG', '−X', '', 'down', 'blue') + B('info:JOG', '+4', '', 'right'), 'jog')}
    </div>
  </div>
</section>`;
}

// 연습에 쓰지 않는 버튼·키: 누르면 실제 기계에서 하는 일을 알려 준다
const INFO = {
  REMOTE: 'REMOTE (원격 운전): 외부 컴퓨터에서 프로그램을 보내면서 가공(DNC)할 때 씁니다. 이 연습에서는 쓰지 않아요.',
  AXC: 'C 축: 주축을 각도로 돌리는 축 (밀링 기능이 있는 선반). 이 연습의 선반은 X·Z 두 축만 씁니다.',
  AX4: '4 축: 추가 축(심압대·로더 등)을 핸들로 움직일 때 고릅니다. 이 연습에서는 쓰지 않아요.',
  TS: 'TAIL STOCK BODY: 긴 공작물을 센터로 받치는 심압대 몸체를 고정(CLAMP)하거나 풉니다(UNCLAMP). 이 연습에서는 쓰지 않아요.',
  CHIP: 'CHIP CONV (칩 컨베이어): 기계 안에 쌓인 칩을 밖으로 실어 냅니다.',
  CS: 'C-AXIS SHIFT: C 축(주축 각도 제어)을 연결(ADV)하거나 풉니다(RET). 이 연습에서는 쓰지 않아요.',
  DOOR: 'AUTO DOOR: 문을 자동으로 열고 닫습니다. 자동 운전(사이클 스타트)은 문이 닫혀 있어야 돌아갑니다.',
  PC: 'PART CATCHER: 잘라 낸 공작물을 받는 받침을 앞(ADV)·뒤(RET)로 움직입니다. 이 연습에서는 쓰지 않아요.',
  GEAR: 'GEAR HIGH / LOW (주축 기어): 주축 회전 범위를 고속·저속으로 바꿉니다. 큰 힘이 필요한 거친 가공은 저속. 주축이 멈춘 상태에서 바꿉니다.',
  SBK: 'SINGLE BLOCK (싱글 블록): 자동 운전에서 프로그램을 한 줄씩 실행합니다. 처음 돌리는 프로그램을 확인할 때 켜요.',
  OPT: 'OPT. STOP (옵셔널 스톱): 켜 두면 프로그램의 M01 에서 멈춥니다.',
  BDT: 'BLOCK DELETE (블록 스킵): 켜 두면 앞에 "/" 가 붙은 줄을 건너뜁니다.',
  MLK: 'MC LOCK (머신 록): 축은 움직이지 않고 화면 좌표만 바뀝니다. 프로그램 확인용.',
  DRN: 'DRY RUN (드라이 런): 프로그램의 F 대신 조그 속도로 움직입니다. 공작물 없이 경로를 확인할 때 씁니다.',
  PRS: 'PROG. RESTART (프로그램 재개): 멈춘 곳부터 프로그램을 다시 시작할 때 씁니다.',
  ARS: 'AUTO RESTART: 프로그램이 끝나면 처음부터 다시 돌립니다 (같은 제품 반복 가공).',
  ALM: 'ALARM RESET: 기계 쪽 알람(유압·윤활 등)을 지웁니다. NC 알람과 비상 정지 알람은 MDI 키의 RESET 으로 지워요.',
  JOG: 'JOG FEED: JOG 모드에서 이 버튼을 누르고 있는 동안 그 방향으로 이송합니다 (가운데 RAPID 를 함께 누르면 빠르게). 이 연습에서는 공작물 가까이에서 정밀하게 움직이도록 HANDLE 로 연습해요.',
  HOLD: 'FEED HOLD (이송 정지): 자동 운전 중 이송을 잠깐 멈춥니다. 다시 CYCLE START 를 누르면 이어서 움직여요 (주축은 계속 돕니다).',
  COOL_AUTO: 'COOLANT AUTO: 프로그램의 M08(켜기)·M09(끄기)로 절삭유를 켜고 끕니다.',
  COOL_ON: '절삭유를 켰습니다. 가공할 때 공구와 공작물을 식히고 칩을 씻어 냅니다. 공구 세팅(터치)할 때는 보통 끄고 해요.',
  COOL_OFF: '절삭유를 껐습니다.',
  RAPID: 'RAPID OVERRIDE (급속 이송 속도): G00 급속 이송을 F0(아주 느리게)·25·50·100 % 로 바꿉니다. 새 프로그램은 25 % 로 낮춰 확인하세요.',
  HELP: 'HELP: 알람 내용과 조작 방법 도움말 화면을 엽니다.',
  ALTER: 'CALC / ALTER: 편집(EDIT) 모드에서 커서 위치의 단어를 입력한 내용으로 바꿉니다.',
  INSERT: 'INSERT: 편집(EDIT) 모드에서 입력한 내용을 커서 뒤에 끼워 넣습니다.',
  DELETE: 'DELETE: 편집(EDIT) 모드에서 커서 위치의 단어(또는 프로그램)를 지웁니다.',
  ABC: 'ABC / abc: 영문 대문자·소문자 입력을 바꿉니다 (프로그램 주석 쓸 때).',
  AUXK: 'CTRL · ALT · AUX · TAB: 다른 키와 함께 눌러 쓰는 보조 키입니다. 이 연습에서는 쓰지 않아요.',
  PAGE: 'PAGE: 화면의 앞·다음 페이지로 넘깁니다. 이 연습의 화면은 한 페이지라 넘길 것이 없어요.',
  CURLR: '커서를 옆 칸으로 옮깁니다. 이 연습에서는 X 또는 Z 키를 먼저 눌러 축을 고릅니다.',
  CUSTOM: 'CUSTOM: 기계 회사가 만든 전용 화면입니다.',
  SYSTEM: 'SYSTEM: 파라미터·진단 화면입니다. 함부로 바꾸면 기계가 잘못 움직일 수 있어요.',
  MESSAGE: 'MESSAGE: 알람·경고 메시지 목록 화면입니다.',
  GRAPH: 'GRAPH: 공구 경로를 그림으로 보여 주는 화면입니다.',
  SKM: '◀ ▶: 소프트 키 메뉴의 앞·다음 페이지로 넘깁니다. 이 연습에서 쓰는 소프트 키는 모두 첫 페이지에 있어요.',
  SKE: '이 화면에서는 이 소프트 키에 기능이 없어요. 화면 아래 글자가 있는 키를 누르세요.',
};

function lcdHtml(m, u) {
  const big = (k, v) => `<div class="op-lb"><span>${k}</span><b>${v}</b></div>`;
  let scr = 'POS', title = '', sub = '', b = '';
  if (m.screen === 'POS') {
    if (m.posTab === 'ABS') { title = '현재 위치 (절대 좌표)'; sub = 'ABSOLUTE'; b = big('X', f3(m.absX())) + big('Z', f3(m.absZ())); }
    else if (m.posTab === 'REL') { title = '현재 위치 (상대 좌표)'; sub = 'RELATIVE'; b = big('U', f3(m.relU())) + big('W', f3(m.relW())); }
    else {
      title = '현재 위치 (종합)'; sub = 'ALL';
      b = `<div class="op-lall">
        <div><i>(상대 좌표)</i><p>U <b>${f3(m.relU())}</b></p><p>W <b>${f3(m.relW())}</b></p></div>
        <div><i>(절대 좌표)</i><p>X <b>${f3(m.absX())}</b></p><p>Z <b>${f3(m.absZ())}</b></p></div>
        <div><i>(기계 좌표)</i><p>X <b>${f3(m.machX())}</b></p><p>Z <b>${f3(m.machZ())}</b></p></div></div>`;
    }
  } else if (m.screen === 'PROG') {
    scr = 'PROG';
    if (m.mode === 'MDI') {
      const L = m.run ? m.run.lines : m.mdi, cur = m.run ? m.run.bi : -1;
      title = m.run ? 'MDI 프로그램 (실행 중)' : 'MDI 프로그램'; sub = 'O0000';
      b = `<pre class="op-lp">O0000;\n${L.map((l, i) => (i === cur ? `<mark>${esc(l)}</mark>` : esc(l))).join('\n')}${L.length ? '\n' : ''}%</pre>`;
    }
    else { title = '프로그램'; sub = 'O0001'; b = '<p class="op-lnote">MDI 모드에서 이 화면에 지령을 쓰고 INPUT 합니다.</p>'; }
  } else if (m.ofsTab === 'WORK') {
    scr = 'OFS/SET'; title = '워크 좌표계 시프트'; sub = 'WORK SHIFT';
    const wk = (ax) => { for (let i = m.ev.length - 1; i >= 0; i--) if (m.ev[i].type === 'work' && m.ev[i].axis === ax) return m.ev[i].value.toFixed(3); return ''; };
    b = `<table class="op-lt"><tr><th></th><th>(시프트)</th><th>(측정)</th></tr>
      <tr><th>X</th><td>${f3(m.shift.x)}</td><td>${wk('X')}</td></tr><tr><th>Z</th><td>${f3(m.shift.z)}</td><td>${wk('Z')}</td></tr></table>
      <p class="op-lrel">(절대) X ${f3(m.absX())}  Z ${f3(m.absZ())}<br>(상대) U ${f3(m.relU())}  W ${f3(m.relW())}</p>`;
  } else {
    scr = 'OFS/SET';
    const G = m.ofsTab === 'GEOM', tb = G ? m.geom : m.wear;
    title = G ? '공구 보정 / 형상' : '공구 보정 / 마모'; sub = G ? 'GEOMETRY' : 'WEAR';
    let rows = '';
    for (let i = 1; i <= 8; i++) rows += `<tr class="${i === m.ofsCur ? 'cur' : ''}"><th>${G ? 'G' : 'W'} ${String(i).padStart(3, '0')}</th><td>${f3(tb[i].x)}</td><td>${f3(tb[i].z)}</td><td>0.000</td><td>${TOOL_INFO[i] ? 3 : 0}</td></tr>`;
    b = `<table class="op-lt"><tr><th>번호</th><th>X 축</th><th>Z 축</th><th>반경</th><th>TIP</th></tr>${rows}</table><p class="op-lrel">상대 좌표  U ${f3(m.relU())}  W ${f3(m.relW())}</p>`;
  }
  const sp = m.sp.dir ? `S${m.sp.s} ${m.sp.dir > 0 ? 'CW' : 'CCW'}` : 'S0';
  const sks = m.softkeys(), cell = [];
  for (let i = 0; i < 10; i++) {
    const [id, l] = sks[i] || [null, ''];
    cell.push(id ? `<button type="button" class="op-skl${id === u.act ? ' on' : ''}" data-op="${id}" tabindex="-1">${esc(l.replace('워크좌표계', '워크 좌표계'))}</button>` : '<span class="op-skl none"></span>');
  }
  return `<div class="op-lt1"><span>${MODE_EN[m.mode]} 모드</span><b>O0001 N00000</b></div>
    <div class="op-lt2"><span>${scr}</span><b>${title}</b><span>${sub}</span></div>
    <div class="op-lbody">${b}</div>
    <div class="op-lbuf"><i>A&gt;</i>${esc(m.buf)}<i class="op-caret"></i>${u.shift ? '<em>SHIFT</em>' : ''}</div>
    <div class="op-lst"><span>${m.mode}</span><span>${m.alarm ? '<em>ALM</em>' : '****'}</span><span>***</span><span>${sp}</span><span>T${p2(m.tool)}${p2(m.ofsNo || m.tool)}</span><span class="op-clock">${clock()}</span></div>
    <div class="op-lsk"><span></span>${cell.slice(0, 5).join('')}<span></span>${cell.slice(5).join('')}<span>+</span></div>`;
}
const clock = () => new Date().toTimeString().slice(0, 8);
// 프로그램 운전 중 표시: 지금 줄 · G04 남은 시간 · FEED HOLD
function runHud(m) {
  const R = m.run;
  if (!R) return '';
  const op = R.ops && R.ops[R.oi];
  const st = R.hold ? ' · <b>FEED HOLD</b>' : op && op.k === 'dwell' ? ` · <b>G04 멈춤 ${Math.max(0, op.left).toFixed(1)}초</b>` : op && op.k === 'move' ? (op.g === 1 ? ' · 절삭 중' : ' · 급속 이동') : '';
  return `<span class="op-runhud">▶ ${esc(R.lines[R.bi] || '')}${st}</span>`;
}

// ======================================================================
// 단계 화면
function pageStep(app, store, st, autoplay) {
  document.title = `${st.label}. ${st.title} · CNC 선반 기계 조작`;
  app.className = 'op-app';
  const prev = STEPS[st.i - 1], next = STEPS[st.i + 1];
  let stock = loadProg(store).stock;
  let S0 = null, m = new Machine(stock), tr = new Tracker(st, m);
  let mode = 'load', msgs = [], uiWarn = null, hintOn = false, noProg = 0, celebrated = false;
  let speed = 1, tok = null, wheelAng = 0, leaving = false, rq = 0, triedCanon = false;
  let shift = false, cool = 'AUTO', rapid = 100, holdT = -1e9, tipT = 0;   // 조작반에만 있는 상태
  const rate = [];

  app.innerHTML = `<div class="op-wrap">
    <div class="op-bar">
      <a class="op-back" href="#/op">← 단계 목록</a>
      <span class="op-crumb">${GROUPS[st.grp]} · <b>${st.i + 1}</b> / ${STEPS.length}</span>
      <span class="op-stock"><span>소재</span>${stockBtns(stock)}</span>
    </div>
    <div class="op-grid">
      <section class="op-guide">
        <div class="op-gtop"><span class="op-sno">${st.label}</span><h1>${esc(st.title)}</h1></div>
        <p class="op-manual"><b>매뉴얼</b><span>${esc(st.manual)}</span></p>
        <p class="op-text">${esc(st.text)}</p>
        <div class="op-acts"><button type="button" class="btn primary" data-ui="demo">▶ 모션 보기</button><button type="button" class="btn" data-ui="reset">↺ 처음부터</button><button type="button" class="btn" data-ui="hint">💡 힌트</button></div>
        <ol class="op-goals"></ol>
        <div class="op-msg" aria-live="polite"></div>
        <div class="op-done" hidden></div>
        <div class="op-pn">${prev ? `<a class="btn" href="#/op/${prev.id}">← ${prev.label}단계</a>` : '<a class="btn" href="#/op">← 목록</a>'}${next ? `<a class="btn" href="#/op/${next.id}" data-ui="next">${next.label}단계 →</a>` : '<a class="btn" href="#/op">목록 →</a>'}</div>
      </section>
      <section class="op-stage">
        <div class="op-view">
          <svg class="op-svg" preserveAspectRatio="xMidYMid meet" role="img" aria-label="선반 모습: 척, 공작물, 공구"></svg>
          <svg class="op-fx" preserveAspectRatio="xMidYMid meet" aria-hidden="true"></svg>
          <div class="op-hud"></div>
          <div class="op-loupe" aria-hidden="true"><svg preserveAspectRatio="xMidYMid slice"></svg><span class="op-ll"><i></i><b></b></span><em>확대</em></div>
          <div class="op-alarm" hidden></div>
          <div class="op-now"></div>
          <div class="op-cap" hidden><span class="op-cap-t"></span><span class="op-cap-b"><button type="button" data-ui="speed">1×</button><button type="button" data-ui="stop">■ 멈춤</button></span></div>
          <div class="op-over" hidden></div>
        </div>
        <div class="op-handbar${/'(flip|measure)'/.test(String(st.demo) + st.goals.map((g) => String(g.hint)).join('')) ? ' need' : ''}"><span>손으로 하는 일</span><button type="button" class="op-hb" data-op="flip">🔄 척 열고 뒤집어 물리기</button><button type="button" class="op-hb" data-op="measure">📏 캘리퍼스로 외경 재기</button></div>
      </section>
      <div class="op-cwrap">${cncHtml()}</div>
    </div>
    <div class="op-finger" hidden aria-hidden="true"></div>
    <div class="op-tipbox" hidden role="status"></div>
  </div>`;
  const root = $('.op-wrap', app);
  const view = $('.op-view', root), svg = $('.op-svg', root), fx = $('.op-fx', root), lsvg = $('.op-loupe svg', root);
  const wheel = $('.op-wheel', root), dial = $('.op-dial', root), finger = $('.op-finger', root), tipEl = $('.op-tipbox', root);
  const cwrap = $('.op-cwrap', root), cnc = $('.op-cnc', root);
  // 손가락이 가리킬 곳: 화면 속 소프트 키 글자보다 실제 키를 먼저
  const target = (id) => root.querySelector(`[data-op="${id}"]:not(.op-skl)`) || root.querySelector(`[data-op="${id}"]`);
  // 힌트로 반짝일 곳: SHIFT 글자(U·W)는 SHIFT → 그 키 순서로
  const hintEls = (id) => {
    const main = SHIFTED[id];
    if (main) return [target(shift ? main : 'key:SHIFT')];
    const els = $$(`[data-op="${id}"]`, root);
    return shift && els.some((el) => el.dataset.sh) ? [target('key:SHIFT')] : els;
  };
  const hdr = $('.top');
  if (hdr) root.style.setProperty('--ophdr', hdr.offsetHeight + 'px');

  // ---------- 조작반 크기: 넓으면 원래 크기, 조금 좁으면 통째로 줄이고, 아주 좁으면(휴대폰) 세로로 다시 배치
  const PANEL_W = 760;
  const fitPanel = () => {
    const w = cwrap.clientWidth;
    if (!w) return;
    const narrow = w < 620;
    cnc.classList.toggle('narrow', narrow);
    const s = narrow ? 1 : Math.min(1, w / PANEL_W);
    cnc.style.transform = s < 0.999 ? `scale(${n4(s)})` : '';
    cwrap.style.height = s < 0.999 ? Math.ceil(cnc.offsetHeight * s) + 'px' : '';
  };
  const ro2 = new ResizeObserver(fitPanel);
  ro2.observe(cwrap);
  const clk = setInterval(() => { const c = $('.op-clock', root); if (c) c.textContent = clock(); }, 1000);

  // ---------- 말풍선: 연습에 안 쓰는 버튼 설명, 잘못 누른 버튼 경고
  function showTip(text, el) {
    if (!text || !el) return;
    tipEl.textContent = text; tipEl.hidden = false;
    const r = el.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
    tipEl.style.width = w + 'px';
    const x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    let y = r.top - tipEl.offsetHeight - 10;
    if (y < 8) y = r.bottom + 10;
    tipEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    clearTimeout(tipT); tipT = setTimeout(hideTip, 6500);
  }
  function hideTip() { tipEl.hidden = true; }
  window.addEventListener('scroll', hideTip, { passive: true });

  // ---------- 보기 크기: 척 앞면 ~ 끝면 오른쪽이 늘 보이도록
  let vb = '';
  const fit = () => {
    const w = view.clientWidth || 600, h = view.clientHeight || 360, asp = w / h;
    const z1 = 38, z0 = m.zc - 16, Wn = z1 - z0, Hn = 82;
    let vw, vh, x, y;
    if (asp >= Wn / Hn) { vh = Hn; vw = vh * asp; x = z0 - (vw - Wn) * 0.35; y = -52; }
    else { vw = Wn; vh = vw / asp; x = z0; y = -11 - vh / 2; }
    vb = `${n4(x)} ${n4(y)} ${n4(vw)} ${n4(vh)}`;
    svg.setAttribute('viewBox', vb); fx.setAttribute('viewBox', vb);
  };
  const ro = new ResizeObserver(() => { fit(); schedule(); });
  ro.observe(view);

  // ---------- 그리기
  function renderView() {
    svg.innerHTML = sceneSvg(m, { id: 'opm', cool: cool === 'ON' });
    const p = m.tip();
    const lp = $('.op-loupe', root);
    if (p) {
      let w = 3;
      if (m.mode === 'HND') { const g = m.gap(m.hnd.axis); if (g != null) w = Math.min(3, Math.max(0.025, g / 1000 * 1.8)); }
      if (m.cutting) w = Math.min(w, 0.06);
      lsvg.setAttribute('viewBox', `${n4(p.z - w)} ${n4(-p.r - w)} ${n4(2 * w)} ${n4(2 * w)}`);
      lsvg.innerHTML = sceneSvg(m, { id: 'opl', loupe: true });
      const steps = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2];
      const s = steps.filter((v) => v <= w * 0.9).pop() || 0.001;
      $('.op-ll i', lp).style.width = (s / (2 * w) * 100) + '%';
      $('.op-ll b', lp).textContent = s + ' mm';
      lp.hidden = false;
    } else lp.hidden = true;
    const T = TOOL_INFO[m.tool];
    const sp = m.sp.dir ? `<b class="spin">${m.sp.dir > 0 ? '↻' : '↺'}</b> ${m.sp.s} rpm ${m.sp.dir > 0 ? '정회전' : '역회전'}` : '주축 정지';
    $('.op-hud', root).innerHTML = `<span><b>T${p2(m.tool)}</b> ${T ? T.name : '빈 자리'}</span><span>${sp}</span><span>${MODES.find(([k]) => k === m.mode)[1]} 모드${m.mode === 'HND' ? ` · ${m.hnd.axis} ×${m.hnd.mult} (1칸 ${f3(m.hnd.mult)} mm${m.hnd.axis === 'X' ? ', 지름' : ''})` : ''}</span>${cool === 'ON' ? '<span>💧 절삭유</span>' : ''}${runHud(m)}`;
    const al = $('.op-alarm', root);
    al.hidden = !m.alarm;
    if (m.alarm) al.textContent = `⚠ 알람: ${m.alarm.text} → RESET`;
  }
  const skp = $$('.op-skp', root);
  function renderCtrl() {
    const act = 'soft:' + (m.screen === 'POS' ? m.posTab : m.screen === 'OFS' ? m.ofsTab : 'PRG');
    $('.op-lcd', root).innerHTML = lcdHtml(m, { shift, act });
    const sks = m.softkeys();
    skp.forEach((el, i) => { el.dataset.op = (sks[i] && sks[i][0]) || 'info:SKE'; });
    const on = (id) => {
      const [k, a, b] = id.split(':');
      if (k === 'mode') return m.mode === a;
      if (k === 'sp') return (a === 'CW' && m.sp.dir > 0) || (a === 'CCW' && m.sp.dir < 0) || (a === 'STOP' && !m.sp.dir);
      if (k === 'hnd') return a === 'axis' ? m.hnd.axis === b : a === 'mult' ? m.hnd.mult === +b : false;
      if (k === 'estop') return m.estop;
      if (k === 'cycle') return (!!m.mdi.length && m.mode === 'MDI') || !!(m.run && !m.run.hold);
      if (k === 'soft') return id === act;
      if (k === 'key') return a === 'SHIFT' && shift;
      if (k === 'ui') return a === 'cool' ? cool === b : a === 'rapid' ? rapid === +b : a === 'hold' ? !!(m.run && m.run.hold) || performance.now() - holdT < 1200 : false;
      return false;
    };
    $$('.op-cnc [data-op]', root).forEach((el) => el.classList.toggle('on', on(el.dataset.op)));
    $('.op-tno', root).textContent = `공구 T${p2(m.tool)}`;
    dial.style.transform = `rotate(${wheelAng}deg)`;
  }
  function renderGuide() {
    $('.op-goals', root).innerHTML = st.goals.map((g, i) => `<li class="${i < tr.cur ? 'ok' : i === tr.cur ? 'now' : ''}"><i></i><span>${esc(g.t)}</span></li>`).join('');
    const items = [];
    if (mode !== 'demo') {
      if (tr.bad) items.push(['fix', tr.bad]);
      if (uiWarn) items.push(['warn', uiWarn]);
      for (const x of msgs) items.push([x.kind, x.text]);
    }
    $('.op-msg', root).innerHTML = items.map(([k, t]) => `<p class="op-m ${k}">${k === 'fix' ? '<b>고쳐 볼까요?</b> ' : ''}${esc(t)}</p>`).join('');
    const now = $('.op-now', root);
    now.hidden = mode === 'demo';
    now.innerHTML = tr.done ? '<b>✔ 이 단계 완료!</b>' : `<b>지금 할 일</b> ${esc(st.goals[tr.cur].t)}`;
    now.classList.toggle('done', tr.done);
    $$('.op-hint', root).forEach((el) => el.classList.remove('op-hint'));
    if (hintOn && mode === 'practice') for (const id of tr.hints()) for (const el of hintEls(id)) if (el) el.classList.add('op-hint');
  }
  function render() { renderView(); renderCtrl(); renderGuide(); }
  function schedule() { if (!rq) rq = setTimeout(() => { rq = 0; if (!leaving) render(); }, 16); }

  // ---------- 효과: 칩, 터치, 충돌, 공구 교환
  function tipFx() { const p = m.tip(); return p ? [p.z, p.r] : null; }
  function spawnChips(n) {
    const t = tipFx(); if (!t) return;
    for (let i = 0; i < n; i++) {
      if (fx.childElementCount > 40) break;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${n4(t[0])},${n4(-t[1])})`);
      const dx = 2 + Math.random() * 6, dy = -(2 + Math.random() * 7), rot = (Math.random() * 540 - 270) | 0;
      g.innerHTML = `<path class="op-chip" d="M0,0q1.1,-1.6 2.3,-.7q.9,.9 -.3,1.7" style="--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px;--rot:${rot}deg"/>`;
      fx.appendChild(g);
      setTimeout(() => g.remove(), 750);
    }
  }
  function spark() {
    const t = tipFx(); if (!t) return;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('transform', `translate(${n4(t[0])},${n4(-t[1])})`);
    g.innerHTML = '<circle class="op-spark" r="2.4"/><text class="op-touch" x="2" y="-4">터치!</text>';
    fx.appendChild(g);
    setTimeout(() => g.remove(), 1100);
  }
  const pulse = (cls, ms) => { view.classList.remove(cls); void view.offsetWidth; view.classList.add(cls); setTimeout(() => view.classList.remove(cls), ms); };

  // ---------- 조작 (보기·따라 하기 공통)
  function doAct(id, arg) {
    const n0 = m.ev.length, t0 = m.tool;
    m.act(id, arg);
    return post(n0, t0, id);
  }
  function post(n0, t0, id) {   // 조작·프로그램 진행 뒤: 목표 확인, 메시지, 효과
    const ne = m.ev.slice(n0);
    const adv = tr.update();
    if (m.msgs.length) msgs = m.msgs.slice(); else if (id && id !== 'hnd:turn') msgs = [];
    if (m.chips) spawnChips(Math.min(5, 1 + (m.chips >> 2)));
    if (ne.some((e) => e.type === 'touch')) spark();
    if (ne.some((e) => e.type === 'crash' || e.type === 'estop')) pulse('op-shake', 500);
    if (m.tool !== t0) pulse('op-swap', 450);
    if (ne.some((e) => e.type === 'flip')) pulse('op-flip', 700);
    return adv;
  }
  function userAct(id, arg) {
    if (mode === 'demo' || mode === 'load') return;
    if (mode !== 'practice') { mode = 'practice'; overlay(null); }
    const adv = doAct(id, arg);
    if (id === 'hnd:turn') speedCheck(arg); else uiWarn = null;
    if (adv) { noProg = 0; hintOn = false; } else if (id !== 'hnd:turn') noProg++;
    if (m.msgs.some((x) => x.kind !== 'info') || tr.bad || noProg >= 4) hintOn = true;
    if (tr.done && !celebrated) celebrate();
    if (m.run && !runOn) playRun(null);
    schedule();
  }
  // ---------- 프로그램 운전 (사이클 스타트 → 매 프레임 조금씩 진행)
  let runTok = 0, runOn = false;
  function playRun(k) {
    const my = ++runTok;
    runOn = true;
    return new Promise((res) => {
      let last = performance.now();
      const end = () => { if (my === runTok) runOn = false; res(); };
      const frame = (now) => {
        if (my !== runTok || leaving || (k && k.stop) || !m.run) return end();
        const dt = Math.min(0.1, Math.max(0, now - last) / 1000) * speed; last = now;
        const n0 = m.ev.length, t0 = m.tool;
        m.msgs = []; m.chips = 0;
        m.tick(dt, rapid);
        post(n0, t0, null);
        if (mode === 'practice') { if (m.msgs.some((x) => x.kind !== 'info') || tr.bad) hintOn = true; if (tr.done && !celebrated) celebrate(); }
        render();
        if (!m.run) return end();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }
  function speedCheck(clicks) {
    const now = performance.now();
    if (!m.cutting) { rate.length = 0; uiWarn = null; return; }
    rate.push([now, Math.abs(clicks) * m.hnd.mult]);
    while (rate.length && now - rate[0][0] > 600) rate.shift();
    const um = rate.reduce((s, r) => s + r[1], 0);
    if (um > 1500) uiWarn = '깎는 중에 핸들을 너무 빨리 돌리고 있어요. 천천히 돌리세요 (공구가 부러지거나 면이 거칠어져요).';
  }
  function celebrate() {
    celebrated = true;
    const P = loadProg(store);
    if (!P[stock].includes(st.id)) { P[stock].push(st.id); store.set('op', P); }
    pulse('op-win', 1200);
    const box = $('.op-done', root);
    let extra = '';
    if (!next) {
      const row = (t) => {
        const g = m.geom[t], e = m.expectGeom(t), ok = t === 3 || (Math.abs(g.x - e.x) <= 20 && Math.abs(g.z - e.z) <= 20);
        return `<tr><th>${p2(t)} ${TOOL_INFO[t].name}</th><td>${f3(g.x)}</td><td>${f3(g.z)}</td><td class="${ok ? 'ok' : 'ng'}">${t === 3 ? '기준 공구' : ok ? '맞음' : '다시 확인'}</td></tr>`;
      };
      const g = m.grooveList().find((x) => Math.abs(x.Z0 + 15) < 1);
      const gok = g && Math.abs(g.Z0 + 15) < 0.05 && Math.abs(g.Z1 + 10) < 0.05 && Math.abs(g.d - 46) < 0.05;
      extra = (g ? `<p class="op-gres">시험 홈: <b>φ${g.d.toFixed(2)} × 폭 ${g.w.toFixed(2)}</b> (Z${g.Z0.toFixed(2)} ~ Z${g.Z1.toFixed(2)}) — ${gok ? '그림대로(φ46 × 폭 5, Z-15 ~ Z-10) 파였습니다. 5번 공구 옵셋이 맞아요!' : '생각한 홈과 달라요. 5번 공구 옵셋을 다시 확인하세요.'}</p>` : '') + `<table class="kv op-sum"><thead><tr><th>형상 옵셋</th><th>X</th><th>Z</th><th></th></tr></thead><tbody>${[1, 3, 5, 7].map(row).join('')}</tbody></table>
        <p class="muted">워크 시프트 X ${f3(m.shift.x)} · Z ${f3(m.shift.z)} — 이제 자동 운전(MEM)으로 프로그램을 돌릴 준비가 됐습니다.</p>`;
    }
    box.innerHTML = `<p>🎉 <b>${st.label}단계 완료!</b> ${next ? `다음: ${esc(next.title)}` : '모든 단계를 마쳤습니다!'}</p>${extra}
      <button type="button" class="btn primary" data-ui="next">${next ? '다음 단계로 →' : '단계 목록으로 →'}</button>`;
    box.hidden = false;
  }

  // ---------- 처음 상태
  function restore() {
    runTok++; runOn = false;
    m = Machine.from(S0); tr = new Tracker(st, m);
    msgs = []; uiWarn = null; hintOn = false; noProg = 0; celebrated = false; rate.length = 0;
    shift = false; cool = 'AUTO'; hideTip();
    $('.op-done', root).hidden = true;
    fx.innerHTML = '';
    fit();
  }
  function overlay(kind) {
    const ov = $('.op-over', root);
    ov.hidden = !kind;
    if (kind === 'ready') {
      ov.innerHTML = `<div class="op-ov"><small>${GROUPS[st.grp]}</small><b>${st.label}. ${esc(st.title)}</b><p>먼저 모션으로 보고, 그다음 직접 따라 해 보세요.</p>
        <div><button type="button" class="btn primary lg" data-ui="demo">▶ 모션 보기</button><button type="button" class="btn lg" data-ui="follow">✋ 바로 따라 하기</button></div></div>`;
    } else if (kind === 'after') {
      ov.innerHTML = `<div class="op-ov"><b>이제 직접 해 보세요 ✋</b><p>목표를 위에서부터 하나씩 채우면 완료됩니다. 막히면 💡 힌트.</p>
        <div><button type="button" class="btn primary lg" data-ui="follow">✋ 따라 하기 시작</button><button type="button" class="btn lg" data-ui="demo">▶ 다시 보기</button></div></div>`;
    } else if (kind === 'fail') {
      ov.innerHTML = '<div class="op-ov"><b>모션을 보여 줄 수 없어요</b><p>[↺ 처음부터] 를 누른 뒤 다시 보세요.</p><div><button type="button" class="btn lg" data-ui="follow">닫기</button></div></div>';
    }
  }

  // ---------- 모션 보기 (손가락이 누르고, 핸들이 돌고, 공구가 움직인다)
  function stickyBottom(r) {   // 화면 위쪽에 붙어서 r 을 가리는 것(머리글, 고정된 기계 모습)의 아래 끝
    const s = $('.op-stage', root);
    if (getComputedStyle(s).position === 'sticky') { const q = s.getBoundingClientRect(); if (q.right > r.left && q.left < r.right) return q.bottom; }
    return hdr && getComputedStyle(hdr).position !== 'absolute' ? Math.max(0, hdr.getBoundingClientRect().bottom) : 0;
  }
  async function pointAt(el, k) {
    const chk = () => { if (k.stop) throw ABORT; };
    let r = el.getBoundingClientRect();
    const top = stickyBottom(r);
    if (r.top < top - 2 || r.bottom > innerHeight + 2) {
      window.scrollBy({ top: r.top - (top + (innerHeight - top) / 2) + r.height / 2, behavior: 'smooth' });
      await later(450 / speed); chk();
      r = el.getBoundingClientRect();
    }
    finger.hidden = false;
    finger.style.transform = `translate(${Math.round(r.left + r.width / 2)}px, ${Math.round(r.top + r.height / 2)}px)`;
    await later(280 / speed); chk();
  }
  function driver(k) {
    const chk = () => { if (k.stop || leaving) throw ABORT; };
    const wait = async (ms) => { await later(ms / speed); chk(); };
    const d = {
      get m() { return m; },
      async say(t) { chk(); $('.op-cap-t', root).textContent = t; $('.op-cap', root).hidden = false; await wait(Math.min(1800, 650 + t.length * 26)); },
      async press(id, fast) {
        chk();
        const main = SHIFTED[id];   // U·W 같은 글자: 실제처럼 SHIFT 를 먼저 누른다
        if (main && !shift) {
          const se = target('key:SHIFT');
          await pointAt(se, k); se.classList.add('op-pressing');
          await wait(fast ? 130 : 220);
          shift = true; render();
          await wait(fast ? 60 : 120); se.classList.remove('op-pressing'); await wait(fast ? 30 : 80);
        }
        const el = target(main || id);
        if (el) { await pointAt(el, k); el.classList.add('op-pressing'); }
        await wait(fast ? 130 : 280);
        if (id.startsWith('key:')) shift = false;
        doAct(id); render();
        if (m.run) { if (el) el.classList.remove('op-pressing'); finger.hidden = true; await playRun(k); chk(); }
        await wait(fast ? 70 : 140);
        if (el) el.classList.remove('op-pressing');
        await wait(fast ? 30 : 110);
      },
      async type(s) { for (const ch of s) await d.press(keyId(ch), true); },
      async jog(axis, mult, clicks) {
        if (m.mode !== 'HND') await d.press('mode:HND');
        if (m.hnd.axis !== axis) await d.press('hnd:axis:' + axis);
        if (m.hnd.mult !== mult) await d.press('hnd:mult:' + mult);
        await pointAt(wheel, k);
        finger.classList.add('turning'); wheel.classList.add('op-pressing');
        const n = Math.abs(clicks), s = Math.sign(clicks);
        const dur = Math.min(2400, Math.max(380, n * (mult === 1 ? 45 : mult === 10 ? 24 : 14))) / speed;
        const frames = Math.max(1, Math.round(dur / 30));
        let done = 0;
        try {
          for (let f = 1; f <= frames; f++) {
            const want = Math.round(n * f / frames), c = want - done;
            if (c) { doAct('hnd:turn', s * c); wheelAng += s * c * 3.6; done = want; render(); }
            await later(30); chk();
          }
        } finally { finger.classList.remove('turning'); wheel.classList.remove('op-pressing'); }
        await wait(120);
      },
    };
    return d;
  }
  function endDemoVisuals() {
    finger.hidden = true; finger.classList.remove('turning');
    $('.op-cap', root).hidden = true;
    $$('.op-pressing', root).forEach((el) => el.classList.remove('op-pressing'));
    root.classList.remove('op-demo');
  }
  async function playDemo() {
    if (mode === 'load') return;
    if (tok) tok.stop = true;
    const k = tok = { stop: false };
    mode = 'demo'; overlay(null); root.classList.add('op-demo');
    restore(); render();
    let failed = false;
    try {
      await st.demo(driver(k));
      await driver(k).say('끝! 이제 직접 해 보세요 ✋');
    } catch (e) {
      if (e !== ABORT) { console.error(e); failed = true; }
    }
    if (k !== tok || leaving) return;
    tok = null;
    if (failed && !triedCanon) {   // 이어받은 상태에서 대본이 안 맞으면 기본 상태로 다시
      triedCanon = true; S0 = await startSnap(stock, st.i); if (leaving) return;
      mode = 'after'; endDemoVisuals(); return playDemo();
    }
    endDemoVisuals();
    restore(); mode = 'after'; overlay(failed ? 'fail' : 'after'); render();
  }
  function stopDemo() {
    if (!tok) return;
    tok.stop = true; tok = null;
    endDemoVisuals(); restore(); mode = 'after'; overlay('after'); render();
  }

  // ---------- 입력 연결
  root.addEventListener('click', (e) => {
    const u = e.target.closest('[data-ui]');
    if (u) {
      const a = u.dataset.ui;
      if (a === 'demo') playDemo();
      else if (a === 'stop') stopDemo();
      else if (a === 'speed') { speed = speed === 1 ? 2 : 1; u.textContent = speed + '×'; }
      else if (a === 'follow') { if (mode !== 'demo') { mode = 'practice'; overlay(null); render(); } }
      else if (a === 'reset') { if (!S0) return; if (tok) { tok.stop = true; tok = null; endDemoVisuals(); } restore(); mode = 'practice'; overlay(null); render(); }
      else if (a === 'hint') { if (mode === 'demo') return; if (mode !== 'practice') { mode = 'practice'; overlay(null); } hintOn = true; render(); }
      else if (a === 'next') {
        e.preventDefault();
        if (tr.done && next) carry = { stock, id: next.id, snap: m.snap() };
        location.hash = next ? '#/op/' + next.id : '#/op';
      }
      return;
    }
    const s = e.target.closest('[data-stock]');
    if (s) {
      if (s.dataset.stock === stock) return;
      stock = s.dataset.stock;
      const P = loadProg(store); P.stock = stock; store.set('op', P);
      $$('[data-stock]', root).forEach((b) => { b.classList.toggle('on', b.dataset.stock === stock); b.setAttribute('aria-pressed', b.dataset.stock === stock); });
      if (tok) { tok.stop = true; tok = null; endDemoVisuals(); }
      mode = 'load';
      startSnap(stock, st.i).then((snap) => { if (leaving) return; S0 = snap; triedCanon = true; restore(); mode = 'ready'; overlay('ready'); render(); });
      return;
    }
    const b = e.target.closest('[data-op]');
    if (!b || b.dataset.op === 'hnd:wheel' || mode === 'demo' || mode === 'load') return;
    panelPress(b.dataset.op, b);
  });
  // 조작반 버튼 하나를 눌렀을 때
  function panelPress(op, el) {
    hideTip();
    if (op === 'key:SHIFT') { shift = !shift; schedule(); return; }
    if (op.startsWith('info:')) {   // 연습에 쓰지 않는 버튼: 하는 일만 알려 준다
      const k = op.slice(5);
      if (el.classList.contains('op-k')) shift = false;
      showTip(INFO[k] + (k === 'ALM' && m.alarm ? ' → 지금 알람은 MDI 키의 RESET 을 누르세요.' : ''), el);
      schedule(); return;
    }
    if (op.startsWith('ui:')) {     // 절삭유 · 급속 속도 · 피드 홀드 (모습만 바뀜)
      const [, k, v] = op.split(':');
      if (k === 'cool') { cool = v; showTip(INFO['COOL_' + v], el); }
      else if (k === 'rapid') { rapid = +v; showTip(INFO.RAPID, el); }
      else if (k === 'hold') {
        if (m.run && mode !== 'demo') { m.msgs = []; m.feedHold(); msgs = m.msgs.slice(); }
        else { holdT = performance.now(); setTimeout(schedule, 1250); }
        showTip(INFO.HOLD, el);
      }
      schedule(); return;
    }
    if (op.startsWith('key:')) {
      if (shift && el.dataset.sh) op = 'key:' + (el.dataset.sh === 'SP' ? ' ' : el.dataset.sh);
      shift = false;
    }
    userAct(op);
    const w = m.msgs.find((x) => x.kind === 'warn' || x.kind === 'alarm' || op.startsWith('mode:'));
    if (w) showTip(w.text, el);
  }
  // 핸들: 끌어 돌리기 · 마우스 휠 · 화살표 키 · −/+ 버튼(누르고 있으면 계속)
  let drag = null;
  const angOf = (e) => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
  const turnBy = (n) => { if (!n || mode === 'demo' || mode === 'load') return; wheelAng += n * 3.6; userAct('hnd:turn', n); };
  wheel.addEventListener('pointerdown', (e) => { if (mode === 'demo') return; e.preventDefault(); wheel.setPointerCapture(e.pointerId); drag = { a: angOf(e), acc: 0 }; wheel.focus({ preventScroll: true }); });
  wheel.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const a = angOf(e); let d = a - drag.a;
    if (d > 180) d -= 360; if (d < -180) d += 360;
    drag.a = a; drag.acc += d;
    const n = Math.trunc(drag.acc / 3.6);
    if (n) { drag.acc -= n * 3.6; turnBy(n); }
  });
  const endDrag = () => { drag = null; };
  wheel.addEventListener('pointerup', endDrag); wheel.addEventListener('pointercancel', endDrag);
  wheel.addEventListener('wheel', (e) => { if (mode === 'demo') return; e.preventDefault(); turnBy(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  wheel.addEventListener('keydown', (e) => {
    const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (n) { e.preventDefault(); turnBy(n); }
  });
  let hold = null;
  const stopHold = () => { if (hold) { clearTimeout(hold.t); clearInterval(hold.i); hold = null; } };
  $$('[data-jog]', root).forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); stopHold();
      const n = +b.dataset.jog; turnBy(n);
      hold = { t: setTimeout(() => { hold.i = setInterval(() => turnBy(n), 70); }, 380) };
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stopHold));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); turnBy(+b.dataset.jog); } });
  });
  // 키보드로 MDI 키
  const KEYSET = new Set('ONGPXZUWFSTMIKR0123456789.-'.split(''));
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || mode === 'demo' || mode === 'load') return;
    const t = e.target;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t.closest && t.closest('.op-wheel')))) return;
    if (!$('#modal').hidden) return;
    const k = e.key;
    let id = null;
    if (k.length === 1 && KEYSET.has(k.toUpperCase())) id = 'key:' + k.toUpperCase();
    else if (k === ';') id = 'key:EOB';
    else if (k === 'Enter' && !(t && t.closest && t.closest('button, a'))) id = 'key:INPUT';
    else if (k === 'Backspace') id = 'key:CAN';
    if (!id) return;
    e.preventDefault();
    const el = target(SHIFTED[id] || id);   // 자판의 U·W 는 SHIFT 글자 키(X·Z)가 눌린 것처럼 보여 준다
    if (el) { el.classList.add('op-pressing'); setTimeout(() => el.classList.remove('op-pressing'), 140); }
    if (id.startsWith('key:')) shift = false;
    userAct(id);
  };
  document.addEventListener('keydown', onKey);

  // ---------- 시작: 이어받은 상태가 있으면 그대로, 아니면 앞 단계 대본을 실행한 기본 상태
  (async () => {
    if (carry && carry.id === st.id && carry.stock === stock) { S0 = carry.snap; carry = null; }
    else { carry = null; triedCanon = true; S0 = await startSnap(stock, st.i); }
    if (leaving) return;
    restore(); mode = 'ready'; overlay('ready'); render();
    if (autoplay) playDemo();
  })();
  fit(); render();

  return () => {
    leaving = true;
    if (tok) tok.stop = true;
    clearTimeout(rq); clearTimeout(tipT); clearInterval(clk); stopHold(); ro.disconnect(); ro2.disconnect();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', hideTip);
  };
}
