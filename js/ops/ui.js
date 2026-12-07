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
const MODE_EN = { EDIT: 'EDIT', MEM: 'AUTO', MDI: 'MDI', HND: 'HANDLE', JOG: 'JOG', REF: 'ZRN' };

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
    <span class="basic-main"><b>CNC 선반 기계 조작</b><small>공구 터치 · 워크좌표계 · 공구 옵셋을 모션으로 보고 직접 따라 하기 (${STEPS.length}단계, 두 과정 공통)</small></span>
    <span class="basic-codes"><i>MDI</i><i>핸들</i><i>C 입력</i></span>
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
          <p class="hx-lead">시험장 기계 앞에서 당황하지 않도록 — <b>주축 회전 → 공구 터치 → 워크좌표계 → 공구 옵셋(형상)</b>을 매뉴얼 순서대로 <b>모션으로 먼저 보고</b>, 조작반·MDI 키·핸들로 <b>직접 따라 해</b> 봅니다.</p>
          <div class="hx-cta"><a class="btn primary lg" href="#/op/${nx.id}">${done.length ? `${nx.label}단계 이어서 하기 →` : '1단계부터 시작 →'}</a></div>
          <div class="op-stockpick"><span>소재</span>${stockBtns(P.stock)}</div>
          <p class="hx-prog">진행: 완료 <b>${done.length}</b> / ${STEPS.length} 단계 (${STOCKS[P.stock].name} 소재)</p>
        </div>
        <ol class="hx-how">
          <li><b>▶ 모션 보기</b><span>손가락이 누르는 버튼, 돌리는 핸들, 움직이는 공구를 차례로 봅니다.</span></li>
          <li><b>✋ 따라 하기</b><span>조작반·MDI 키·핸들을 직접 눌러 목표를 하나씩 채웁니다.</span></li>
          <li><b>💡 힌트</b><span>틀리거나 막히면 눌러야 할 곳이 반짝입니다.</span></li>
          <li><b>✔ 완료</b><span>17번까지 마치면 공구 옵셋(형상) 표가 완성됩니다.</span></li>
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
      ${[1, 2, 3, 4].map((g) => `<section class="sec">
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
  } else if (!o.loupe) {
    const z = (m.mz) / 1000, r = m.mx / 2000;
    out.push(`<g class="op-tool empty"><rect class="op-tur" x="${n4(z - 9)}" y="${n4(-r - 80)}" width="27" height="54" rx="2" ${NS}/><text class="op-tl" x="${n4(z - 5)}" y="${n4(-r - 30)}">T${p2(m.tool)} 빈 자리</text></g>`);
  }
  return out.join('');
}

// ======================================================================
// 조작반 HTML
function keysHtml() {
  const K = (id, label, cls, span = 1) => `<button type="button" class="op-k ${cls}" data-op="key:${id}"${span > 1 ? ` style="grid-column:span ${span}"` : ''}>${label}</button>`;
  const A = (s) => s.split(' ').map((c) => K(c, c, 'adr')).join('');
  const N = (s) => s.split(' ').map((c) => K(c, c, 'num')).join('');
  return `<div class="op-keys" aria-label="MDI 키">
    ${A('O N G X Z')}${N('7 8 9')}
    ${A('U W F S T')}${N('4 5 6')}
    ${A('M I K R')}${K('EOB', 'EOB<small>;</small>', 'adr')}${N('1 2 3')}
    ${K('POS', 'POS', 'fn')}${K('PROG', 'PROG', 'fn')}${K('OFS', 'OFS<small>SET</small>', 'fn')}${K('UP', '↑', 'fn')}${K('DOWN', '↓', 'fn')}${N('- 0 .')}
    ${K('RESET', 'RESET', 'rst', 2)}${K('CAN', 'CAN', 'fn', 2)}${K('INPUT', 'INPUT', 'inp', 4)}
  </div>`;
}
function panelHtml() {
  const B = (op, t, s, cls = '') => `<button type="button" class="op-b ${cls}" data-op="${op}"><i class="lamp"></i>${t}<small>${s}</small></button>`;
  return `<div class="op-panel">
    <div class="op-pt">모드 선택</div>
    <div class="op-modes">${MODES.map(([k, n]) => B('mode:' + k, n, MODE_EN[k])).join('')}</div>
    <div class="op-pt">주축</div>
    <div class="op-sp">${B('sp:CW', '정회전', 'CW')}${B('sp:STOP', '정지', 'STOP')}${B('sp:CCW', '역회전', 'CCW')}</div>
    <div class="op-run">
      <button type="button" class="op-b tool" data-op="tool">공구 교환<small class="op-tno">T01</small></button>
      <button type="button" class="op-b cyc" data-op="cycle"><i class="lamp"></i>사이클 스타트<small>CYCLE START</small></button>
      <button type="button" class="op-estop" data-op="estop" aria-label="비상 정지"><span>비상<br>정지</span></button>
    </div>
    <div class="op-pt">손으로 하는 일</div>
    <div class="op-hand">
      <button type="button" class="op-b hand" data-op="flip">척 열고 뒤집어 물리기</button>
      <button type="button" class="op-b hand" data-op="measure">캘리퍼스로 외경 재기</button>
    </div>
  </div>`;
}
function mpgHtml() {
  return `<div class="op-mpg">
    <div class="op-pt">핸들 (수동 펄스 발생기)</div>
    <div class="op-sel"><span>축</span><button type="button" class="op-b" data-op="hnd:axis:X">X</button><button type="button" class="op-b" data-op="hnd:axis:Z">Z</button></div>
    <div class="op-sel"><span>배율</span><button type="button" class="op-b" data-op="hnd:mult:1">×1</button><button type="button" class="op-b" data-op="hnd:mult:10">×10</button><button type="button" class="op-b" data-op="hnd:mult:100">×100</button></div>
    <div class="op-whl">
      <button type="button" class="op-jog" data-jog="-1" aria-label="− 방향으로 한 칸">−</button>
      <div class="op-wheel" data-op="hnd:wheel" tabindex="0" role="slider" aria-label="핸들 — 시계 방향으로 돌리면 +, 반대로 돌리면 − (화살표 키로도 돌아감)"><div class="op-dial"><i class="op-knob"></i></div><span class="op-whl-c">− ↺ ↻ +</span></div>
      <button type="button" class="op-jog" data-jog="1" aria-label="+ 방향으로 한 칸">+</button>
    </div>
    <p class="op-mpg-i"></p>
  </div>`;
}

function lcdHtml(m) {
  const H = (t, r = '') => `<div class="op-lh"><b>${t}</b><span>${r}</span></div>`;
  const big = (k, v) => `<div class="op-lb"><span>${k}</span><b>${v}</b></div>`;
  let b = '';
  if (m.screen === 'POS') {
    if (m.posTab === 'ABS') b = H('현재 위치 (절대 좌표)', 'O0001 N0000') + big('X', f3(m.absX())) + big('Z', f3(m.absZ()));
    else if (m.posTab === 'REL') b = H('현재 위치 (상대 좌표)', 'O0001 N0000') + big('U', f3(m.relU())) + big('W', f3(m.relW()));
    else {
      b = H('현재 위치 (종합)', 'O0001 N0000') + `<div class="op-lall">
        <div><i>(상대 좌표)</i><p>U <b>${f3(m.relU())}</b></p><p>W <b>${f3(m.relW())}</b></p></div>
        <div><i>(절대 좌표)</i><p>X <b>${f3(m.absX())}</b></p><p>Z <b>${f3(m.absZ())}</b></p></div>
        <div><i>(기계 좌표)</i><p>X <b>${f3(m.machX())}</b></p><p>Z <b>${f3(m.machZ())}</b></p></div></div>`;
    }
  } else if (m.screen === 'PROG') {
    if (m.mode === 'MDI') b = H('MDI 프로그램', 'O0000') + `<pre class="op-lp">O0000;\n${m.mdi.map(esc).join('\n')}${m.mdi.length ? '\n' : ''}%</pre>`;
    else b = H('프로그램', 'O0001') + '<p class="op-lnote">MDI 모드에서 이 화면에 지령을 쓰고 INPUT 합니다.</p>';
  } else if (m.ofsTab === 'WORK') {
    const wk = (ax) => { for (let i = m.ev.length - 1; i >= 0; i--) if (m.ev[i].type === 'work' && m.ev[i].axis === ax) return m.ev[i].value.toFixed(3); return ''; };
    b = H('워크 좌표계 시프트', 'WORK SHIFT') + `<table class="op-lt"><tr><th></th><th>(시프트)</th><th>(측정)</th></tr>
      <tr><th>X</th><td>${f3(m.shift.x)}</td><td>${wk('X')}</td></tr><tr><th>Z</th><td>${f3(m.shift.z)}</td><td>${wk('Z')}</td></tr></table>
      <p class="op-lrel">(절대) X ${f3(m.absX())}  Z ${f3(m.absZ())}<br>(상대) U ${f3(m.relU())}  W ${f3(m.relW())}</p>`;
  } else {
    const G = m.ofsTab === 'GEOM', tb = G ? m.geom : m.wear;
    let rows = '';
    for (let i = 1; i <= 8; i++) rows += `<tr class="${i === m.ofsCur ? 'cur' : ''}"><th>${G ? 'G' : 'W'} ${String(i).padStart(3, '0')}</th><td>${f3(tb[i].x)}</td><td>${f3(tb[i].z)}</td><td>0.000</td><td>${TOOL_INFO[i] ? 3 : 0}</td></tr>`;
    b = H(G ? '공구 보정 / 형상' : '공구 보정 / 마모', G ? 'GEOMETRY' : 'WEAR') + `<table class="op-lt"><tr><th>번호</th><th>X 축</th><th>Z 축</th><th>반경</th><th>TIP</th></tr>${rows}</table><p class="op-lrel">상대 좌표  U ${f3(m.relU())}  W ${f3(m.relW())}</p>`;
  }
  const sp = m.sp.dir ? `S${m.sp.s} ${m.sp.dir > 0 ? 'CW' : 'CCW'}` : 'S0';
  return `<div class="op-lbody">${b}</div>
    <div class="op-lbuf">&gt;_${esc(m.buf)}<i class="op-caret"></i></div>
    <div class="op-lst"><span>${m.mode}</span><span>${m.alarm ? '<em>ALM</em>' : '****'}</span><span>${sp}</span><span>T${p2(m.tool)}${p2(m.tool)}</span></div>`;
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
      </section>
      <section class="op-nc"><div class="op-lcd" aria-live="off"></div><div class="op-soft"></div>${keysHtml()}</section>
      ${panelHtml()}
      ${mpgHtml()}
    </div>
    <div class="op-finger" hidden aria-hidden="true"></div>
  </div>`;
  const root = $('.op-wrap', app);
  const view = $('.op-view', root), svg = $('.op-svg', root), fx = $('.op-fx', root), lsvg = $('.op-loupe svg', root);
  const wheel = $('.op-wheel', root), dial = $('.op-dial', root), finger = $('.op-finger', root);
  const target = (id) => root.querySelector(`[data-op="${id}"]`);
  const hdr = $('.top');
  if (hdr) root.style.setProperty('--ophdr', hdr.offsetHeight + 'px');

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
    svg.innerHTML = sceneSvg(m, { id: 'opm' });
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
    $('.op-hud', root).innerHTML = `<span><b>T${p2(m.tool)}</b> ${T ? T.name : '빈 자리'}</span><span>${sp}</span><span>${MODES.find(([k]) => k === m.mode)[1]} 모드${m.mode === 'HND' ? ` · ${m.hnd.axis} ×${m.hnd.mult}` : ''}</span>`;
    const al = $('.op-alarm', root);
    al.hidden = !m.alarm;
    if (m.alarm) al.textContent = `⚠ 알람: ${m.alarm.text} → RESET`;
  }
  function renderCtrl() {
    $('.op-lcd', root).innerHTML = lcdHtml(m);
    const actTab = 'soft:' + (m.screen === 'POS' ? m.posTab : m.screen === 'OFS' ? m.ofsTab : 'PRG');
    $('.op-soft', root).innerHTML = m.softkeys().map(([id, l]) => (id ? `<button type="button" class="op-sk${id === actTab ? ' on' : ''}" data-op="${id}">${l}</button>` : '<span class="op-sk none"></span>')).join('');
    const on = (id) => {
      const [k, a, b] = id.split(':');
      if (k === 'mode') return m.mode === a;
      if (k === 'sp') return (a === 'CW' && m.sp.dir > 0) || (a === 'CCW' && m.sp.dir < 0) || (a === 'STOP' && !m.sp.dir);
      if (k === 'hnd') return a === 'axis' ? m.hnd.axis === b : a === 'mult' ? m.hnd.mult === +b : false;
      if (k === 'estop') return m.estop;
      if (k === 'cycle') return !!m.mdi.length && m.mode === 'MDI';
      return false;
    };
    $$('.op-panel [data-op], .op-mpg [data-op]', root).forEach((el) => el.classList.toggle('on', on(el.dataset.op)));
    $('.op-tno', root).textContent = `T${p2(m.tool)}`;
    dial.style.transform = `rotate(${wheelAng}deg)`;
    $('.op-mpg-i', root).textContent = `1칸 = ${f3(m.hnd.mult)} mm${m.hnd.axis === 'X' ? ' (X 는 지름)' : ''} · 시계 방향 = +`;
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
    if (hintOn && mode === 'practice') for (const id of tr.hints()) { const el = target(id); if (el) el.classList.add('op-hint'); }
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
    const ne = m.ev.slice(n0);
    const adv = tr.update();
    if (m.msgs.length) msgs = m.msgs.slice(); else if (id !== 'hnd:turn') msgs = [];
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
    schedule();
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
      extra = `<table class="kv op-sum"><thead><tr><th>형상 옵셋</th><th>X</th><th>Z</th><th></th></tr></thead><tbody>${[1, 3, 5, 7].map(row).join('')}</tbody></table>
        <p class="muted">워크 시프트 X ${f3(m.shift.x)} · Z ${f3(m.shift.z)} — 이제 자동 운전(MEM)으로 프로그램을 돌릴 준비가 됐습니다.</p>`;
    }
    box.innerHTML = `<p>🎉 <b>${st.label}단계 완료!</b> ${next ? `다음: ${esc(next.title)}` : '모든 단계를 마쳤습니다!'}</p>${extra}
      <button type="button" class="btn primary" data-ui="next">${next ? '다음 단계로 →' : '단계 목록으로 →'}</button>`;
    box.hidden = false;
  }

  // ---------- 처음 상태
  function restore() {
    m = Machine.from(S0); tr = new Tracker(st, m);
    msgs = []; uiWarn = null; hintOn = false; noProg = 0; celebrated = false; rate.length = 0;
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
  function stickyBottom() {
    const s = $('.op-stage', root);
    if (getComputedStyle(s).position === 'sticky') return s.getBoundingClientRect().bottom;
    return hdr && getComputedStyle(hdr).position !== 'absolute' ? Math.max(0, hdr.getBoundingClientRect().bottom) : 0;
  }
  async function pointAt(el, k) {
    const chk = () => { if (k.stop) throw ABORT; };
    let r = el.getBoundingClientRect();
    const top = stickyBottom();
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
        const el = target(id);
        if (el) { await pointAt(el, k); el.classList.add('op-pressing'); }
        await wait(fast ? 130 : 280);
        doAct(id); render();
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
    if (b && b.dataset.op !== 'hnd:wheel') userAct(b.dataset.op);
  });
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
  const KEYSET = new Set('ONGXZUWFSTMIKR0123456789.-'.split(''));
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
    const el = target(id);
    if (el) { el.classList.add('op-pressing'); setTimeout(() => el.classList.remove('op-pressing'), 140); }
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
    clearTimeout(rq); stopHold(); ro.disconnect();
    document.removeEventListener('keydown', onKey);
  };
}
