// 앱: 라우터 + 화면 (과정 선택 / 목록 / 도면 / 시뮬레이터 / 도움말)
import { COURSES, courseOf, dHref, simHref } from './course.js';
import { polyline, profileSvgPath, fmt } from './geom.js';
import { NCEditor } from './editor.js';
import { Job, SIDE_NAME, sidesOf, DEFAULT_GRIP } from './sim/runner.js';
import { SimView } from './sim/view.js';
import { gradeJob } from './grade.js';
import { mountQuiz, threadDepth } from './quiz.js';
import { mountDwgViewer } from './dwgview.js';
import { TOOLS } from './nc/interp.js';
import { helpHtml } from './help.js';

const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nf = (v) => String(parseFloat((+v).toFixed(3)));
const zf = (v) => { const s = nf(v); return s.includes('.') ? s : s + '.'; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- 저장소
const store = {
  get(k, d) { try { const v = localStorage.getItem('cnc:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cnc:' + k, JSON.stringify(v)); } catch { /* 저장 불가 */ } },
  del(k) { try { localStorage.removeItem('cnc:' + k); } catch { /* */ } },
};

// ---------- 공통 UI
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function openModal(html, onMount, { wide = false, onClose } = {}) {
  const m = $('#modal');
  $('.modal-body', m).innerHTML = html;
  $('.modal-box', m).classList.toggle('wide', wide);
  m.hidden = false;
  const close = () => {
    if (m.hidden) return;
    if (onClose) onClose();
    m.hidden = true; $('.modal-body', m).innerHTML = ''; document.removeEventListener('keydown', key);
  };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  $('.modal-x', m).onclick = close;
  m.onclick = (e) => { if (e.target === m) close(); };
  if (onMount) onMount($('.modal-body', m), close);
  return close;
}
const dwgImg = (d) => d.img;

// PC 화면에서 el 의 높이를 창 아래 끝까지 맞춘다(--fillh). 머리글 높이는 --qtop. 반환값: 정리 함수
function fillHeight(el, min = 380) {
  const fit = () => {
    if (!el.isConnected) return;
    const top = el.getBoundingClientRect().top + scrollY;
    el.style.setProperty('--fillh', Math.max(min, innerHeight - top - 20) + 'px');
    el.style.setProperty('--qtop', ($('.top')?.offsetHeight || 0) + 'px');
  };
  fit();
  addEventListener('resize', fit);
  return () => removeEventListener('resize', fit);
}

function thumbSvg(d) {
  const p1 = profileSvgPath(d.part1.segs, 1, 1, 0, 0);
  let p2 = '', W = d.L;
  if (d.part2) {
    const loop = polyline(d.part2.segs, 0.5);
    const ring = (sg) => 'M' + loop.map(([x, r]) => `${(x + d.asmX).toFixed(2)},${(sg * r).toFixed(2)}`).join('L') + 'Z';
    p2 = `<path class="p2" d="${ring(-1)}"/><path class="p2" d="${ring(1)}"/>`;
    W = Math.max(d.L, d.asmTotal);
  }
  return `<svg viewBox="-3 -32 ${W + 6} 64" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <line class="ax" x1="-3" y1="0" x2="${W + 3}" y2="0"/>
    <path class="p1" d="${p1}"/>${p2}</svg>`;
}

// 과정 선택 카드의 그림: 금속 느낌 부품(기능사는 부품② 조립까지)
function partArtSvg(d, id) {
  const p1 = profileSvgPath(d.part1.segs, 1, 1, 0, 0);
  let p2 = '', W = d.L;
  if (d.part2) {
    const loop = polyline(d.part2.segs, 0.5);
    const ring = (sg) => 'M' + loop.map(([x, r]) => `${(x + d.asmX).toFixed(2)},${(sg * r).toFixed(2)}`).join('L') + 'Z';
    p2 = `<path d="${ring(-1)}" fill="url(#pb-${id})" stroke="#6b4f26" stroke-width=".45"/><path d="${ring(1)}" fill="url(#pb-${id})" stroke="#6b4f26" stroke-width=".45"/>`;
    W = Math.max(d.L, d.asmTotal);
  }
  const stops = (c) => c.map(([o, col]) => `<stop offset="${o}" stop-color="${col}"/>`).join('');
  return `<svg viewBox="-4 -33 ${W + 8} 66" aria-hidden="true">
    <defs><linearGradient id="pa-${id}" x1="0" y1="0" x2="0" y2="1">${stops([[0, '#5d6975'], [0.22, '#c9d2da'], [0.42, '#f6f8fa'], [0.62, '#aeb8c2'], [1, '#56626e']])}</linearGradient>
      <linearGradient id="pb-${id}" x1="0" y1="0" x2="0" y2="1">${stops([[0, '#7a5a2c'], [0.3, '#e3c58f'], [0.5, '#f7e6c2'], [0.75, '#c9a466'], [1, '#6e5025']])}</linearGradient></defs>
    <line x1="-4" y1="0" x2="${W + 4}" y2="0" stroke="#7f8f87" stroke-width=".35" stroke-dasharray="5 1.5 1 1.5"/>
    <path d="${p1}" fill="url(#pa-${id})" stroke="#3e4a55" stroke-width=".45" stroke-linejoin="round"/>${p2}</svg>`;
}

// 첫 화면 캡슐 안의 부품① (세로로 세운 금속 느낌 그림)
function heroPartSvg(d) {
  const p1 = profileSvgPath(d.part1.segs, 1, 1, 0, 0);
  const L = d.L;
  return `<svg viewBox="-34 ${-(L + 4)} 68 ${L + 8}" aria-hidden="true">
    <defs><linearGradient id="hpS" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6f7c88"/><stop offset=".2" stop-color="#c9d2da"/><stop offset=".4" stop-color="#f6f8fa"/>
      <stop offset=".65" stop-color="#aeb8c2"/><stop offset="1" stop-color="#5d6975"/></linearGradient></defs>
    <g transform="rotate(-90)"><path d="${p1}" fill="url(#hpS)" stroke="#3e4a55" stroke-width=".45" stroke-linejoin="round"/></g></svg>`;
}

function progressBadges(d) {
  const best = store.get(`best:${d.key}`, null);
  const qz = store.get(`quiz:${d.key}`, null);
  let h = '';
  if (qz) h += `<span class="tag${qz.score / qz.total >= 0.8 ? ' ok' : ''}">퀴즈 ${qz.score}/${qz.total}</span>`;
  if (best) h += `<span class="tag ${best.pass ? 'ok' : 'ng'}">가공 ${best.pass ? '정답' : best.score + '점'}</span>`;
  return h || '<span class="tag">시작 전</span>';
}

// ---------- 라우터
// 주소: #/ 과정 선택 · #/gn, #/sg 도면 목록 · #/d/7, #/sim/7 기능사(예전 주소 그대로) · #/sg/d/7, #/sg/sim/7 산업기사
//       #/help, #/sg/help 도움말
let cleanup = null;
function route() {
  if (cleanup) { try { cleanup(); } catch { /* */ } cleanup = null; }
  $('#modal').hidden = true;
  const h = location.hash || '#/';
  const m = h.match(/^#\/(?:(gn|sg)\/)?(d|sim)\/(\d+)(?:\/(\w+))?/);
  const hm = h.match(/^#\/(gn|sg)\/?$/);
  const hp = h.match(/^#\/(?:(gn|sg)\/)?help/);
  app.className = '';
  let c = null, nav = '';
  if (hp) { c = COURSES[hp[1] || 'gn']; nav = 'help'; cleanup = pageHelp(c); }
  else if (m && COURSES[m[1] || 'gn'].drawings[+m[3] - 1]) {
    c = COURSES[m[1] || 'gn'];
    const d = c.drawings[+m[3] - 1];
    nav = c.id;
    cleanup = m[2] === 'd' ? pageDrawing(d, m[4]) : pageSim(d);
  } else if (hm) { c = COURSES[hm[1]]; nav = c.id; cleanup = pageHome(c); }
  else cleanup = pageChoose();
  if (c) store.set('course', c.id);
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
  const help = $('.nav a[data-nav=help]');
  if (help) help.href = (c || COURSES[store.get('course', 'gn')] || COURSES.gn).help;
  if (!h.includes('/sim/')) window.scrollTo(0, 0);
  app.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route);

const WAVE = `<svg class="wave" viewBox="0 0 1440 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0,70 C220,140 430,30 720,62 C1010,94 1190,150 1440,48 L1440,150 L0,150 Z" style="fill:var(--bg)"/></svg>`;
const LEAVES = '<i class="leaf l1" aria-hidden="true"></i><i class="leaf l2" aria-hidden="true"></i><i class="leaf l3" aria-hidden="true"></i>';
const STEPS = `<div class="steps">
        <div class="step dark"><span class="rule"></span><small>STEP 01</small><h3>도면 보기</h3><p>도면과 3D 모델로 형상을 이해합니다.</p></div>
        <div class="step"><span class="rule"></span><small>STEP 02</small><h3>퀴즈</h3><p>치수·나사·G코드를 확인합니다.</p></div>
        <div class="step"><span class="rule"></span><small>STEP 03</small><h3>프로그램 작성</h3><p>1차·2차 가공 NC 프로그램을 씁니다.</p></div>
        <div class="step"><span class="rule"></span><small>STEP 04</small><h3>시뮬레이션·채점</h3><p>가공 과정을 보고 도면과 비교합니다.</p></div>
      </div>`;
const passedOf = (c) => c.drawings.filter((d) => (store.get(`best:${d.key}`, null) || {}).pass).length;

// ---------- 첫 화면: 과정 선택 (기능사 / 산업기사)
function pageChoose() {
  document.title = 'CNC 선반 실기 연습실 · 과정 선택';
  app.className = 'home';
  const last = store.get('course', null);
  const art = { gn: COURSES.gn.drawings[0], sg: COURSES.sg.drawings[3] };
  const card = (c) => {
    const n = c.drawings.length, passed = passedOf(c);
    return `<a class="course${last === c.id ? ' last' : ''}" href="${c.home}">
      ${last === c.id ? '<span class="course-last">최근 연습</span>' : ''}
      <span class="course-art">${partArtSvg(art[c.id], c.id)}</span>
      <small class="course-kind">국가기술자격 · ${c.grade}</small>
      <h2>${c.name}</h2>
      <ul class="course-facts">
        <li>도면 <b>${n}</b>개</li>
        <li>소재 φ${c.stock.dia} × ${c.stock.len}</li>
        <li>${c.summary}</li>
      </ul>
      <span class="course-foot"><span class="course-prog">가공 정답 <b>${passed}</b> / ${n}</span><span class="btn primary">${c.short} 연습하기 →</span></span>
    </a>`;
  };
  const row = (k, a, b) => `<tr><th>${k}</th><td>${a}</td><td>${b}</td></tr>`;
  const gd = COURSES.gn.drawings.map((d) => ((d.part1.threads || [])[0] || {}).d).filter(Boolean);
  app.innerHTML = `
  <section class="hx choose">
    <div class="hx-in">
      <div class="hx-txt">
        <span class="rule"></span>
        <h1>CNC 선반 실기 연습실</h1>
        <p class="hx-lead">어떤 시험을 연습할까요? 과정을 고르면 그 과정의 도면 목록으로 들어갑니다. 작성한 프로그램과 진행 기록은 과정마다 따로 저장됩니다.</p>
      </div>
      <div class="courses">${card(COURSES.gn)}${card(COURSES.sg)}</div>
    </div>
    ${LEAVES}
  </section>
  ${WAVE}
  <div class="wrap">
    <section class="sec">
      <div class="sec-h"><span class="rule"></span><h2>두 과정 모두 이렇게 연습해요</h2><p class="muted">도면 읽기 → 프로그램 작성 → FANUC 시뮬레이션 → 자동 채점</p></div>
      ${STEPS}
    </section>
    <section class="sec">
      <div class="sec-h"><span class="rule"></span><h2>과정 비교</h2></div>
      <div class="card ctable-wrap"><table class="kv ctable">
        <thead><tr><th></th><th>기능사</th><th>산업기사</th></tr></thead>
        <tbody>
          ${row('도면', `공개도면 ${COURSES.gn.drawings.length}개`, `CNC 선반 가공작업 도면 ${COURSES.sg.drawings.length}개`)}
          ${row('소재', `φ${COURSES.gn.stock.dia} × ${COURSES.gn.stock.len}`, `φ${COURSES.sg.stock.dia} × ${COURSES.sg.stock.len}`)}
          ${row('CNC 가공 부품', '부품①(수나사 축) — 부품②는 범용 선반(널링)', '축 1개 (길이 88)')}
          ${row('나사', `도면마다 다름 (M${Math.min(...gd)}~M${Math.max(...gd)}, 피치 1.5·2)`, 'M16×2 (수나사 공차표)')}
          ${row('형상 특징', '오목·볼록 원호, 테이퍼, 홈', '각도로 주어진 테이퍼, 오목 원호(R3~R20), 폭/지름 홈')}
        </tbody></table></div>
    </section>
  </div>`;
  return null;
}

// ---------- 목록 (과정별)
function pageHome(c) {
  const DR = c.drawings, S = c.stock;
  document.title = `${c.short} · CNC 선반 실기 연습실`;
  const passed = passedOf(c);
  const quizzed = DR.filter((d) => store.get(`quiz:${d.key}`, null)).length;
  const next = DR.find((d) => !(store.get(`best:${d.key}`, null) || {}).pass) || DR[0];
  const gn = c.id === 'gn';
  app.className = 'home';
  app.innerHTML = `
  <section class="hx">
    <div class="hx-in">
      <div class="hx-txt">
        <a class="hx-back" href="#/">← 과정 선택</a>
        <span class="rule"></span>
        <h1>${c.name}<br>${gn ? '실기 연습실' : 'CNC 선반 연습실'}</h1>
        <p class="hx-lead">${gn ? '공개도면 30개' : `CNC 선반 가공작업 도면 ${DR.length}개`}로 <b>도면 읽기 → 프로그램 작성 → FANUC 시뮬레이션 → 자동 채점</b>까지 한 곳에서 연습합니다. 작성한 프로그램은 이 기기의 브라우저에 자동 저장됩니다.</p>
        <div class="hx-cta">
          <button class="btn primary lg" id="goList">도면 고르기</button>
          <a class="btn ghost lg" href="${c.help}">G코드 도움말</a>
        </div>
        <p class="hx-prog">진행: 가공 정답 <b>${passed}</b> / ${DR.length} 도면</p>
      </div>
      <a class="hx-art" href="${dHref(next)}" aria-label="다음 도전: ${next.name} 열기">
        <span class="capsule">${heroPartSvg(next)}<span class="cap-lbl"><small>다음 도전</small>도면 ${next.no} →</span></span>
      </a>
    </div>
    ${LEAVES}
  </section>
  ${WAVE}
  <div class="wrap">
    <section class="sec">
      <div class="sec-h"><span class="rule"></span><h2>이렇게 연습해요</h2></div>
      ${STEPS}
    </section>
    <section class="panel">
      <div class="panel-txt">
        <span class="rule"></span>
        <h2>가공 조건 <small>(이 사이트 기준)</small></h2>
        <ul class="facts">
          <li>소재: φ${S.dia} × ${S.len} (${gn ? '부품① 만 CNC 가공' : '축 1개, 길이 88'})</li>
          <li>공구: T01 외경 황삭 · T03 외경 정삭 · T05 홈(폭 ${S.grooveW}) · T07 나사(60°)</li>
          <li>원점: 가공하는 끝면 중심 <code>X0 Z0</code> (공구 보정 방식), <code>G50 S_</code> = 최고 회전수 제한</li>
          <li>가공 순서: 기본은 머리쪽 먼저(1차 머리쪽 → 뒤집어서 2차 나사쪽), 나사쪽 먼저도 선택 가능</li>
          ${gn ? '' : '<li>도면은 NS(비례 아님) — 그림 크기가 아니라 치수 숫자로 읽습니다. 나사 M16×2 는 공차표(외경 15.962, 0/−0.28) 안으로.</li>'}
        </ul>
      </div>
      <div class="arches">
        <div class="arch"><b>${passed}<span> / ${DR.length}</span></b><small>가공 정답</small></div>
        <div class="arch"><b>${quizzed}<span> / ${DR.length}</span></b><small>퀴즈 완료</small></div>
      </div>
    </section>
    <section class="sec" id="list">
      <div class="sec-h"><span class="rule"></span><h2>${gn ? '공개도면' : '산업기사 도면'} ${DR.length}개</h2><p class="muted">도면을 누르면 도면 보기 · 퀴즈 · 시뮬레이터로 들어갑니다.</p></div>
      <div class="grid">${DR.map((d) => {
        const t = (d.part1.threads || [])[0];
        return `<a class="dcard" href="${dHref(d)}">
          <h3>도면 ${d.no}<span class="meta">L${nf(d.L)}</span></h3>
          ${thumbSvg(d)}
          <div class="meta">${t ? `M${t.d}×${t.p}` : ''} · ${gn ? `조립 ${nf(d.asmTotal)}mm` : `머리 φ${nf(d.headDia)}`}</div>
          <div class="badges">${progressBadges(d)}</div></a>`;
      }).join('')}</div>
    </section>
  </div>`;
  $('#goList').onclick = () => $('#list').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return null;
}

// ---------- 도면
function machiningInfo(d) {
  const t = (d.part1.threads || [])[0];
  const S = d.stock;
  const gAs = d.grooves.filter((g) => g.side === 'A');
  const gA = gAs.find((g) => t && Math.abs(g.x1 - t.x0) < 1e-6) || gAs[0], gB = d.grooves.find((g) => g.side === 'B');
  const gM = gAs.filter((g) => g !== gA);
  const lastZ = (prog) => {
    const ls = prog.split('\n');
    const k = ls.findIndex((l) => l.startsWith('N100'));
    for (let i = k - 1; i >= 0; i--) { const m = /Z(-?[\d.]+)/.exec(ls[i]); if (m) return parseFloat(m[1]); }
    return null;
  };
  const zA = lastZ(d.programs.A.first), zB = lastZ(d.programs.B.first);
  const xsA = zA != null ? d.L + zA : null, xsB = zB != null ? -zB : null;
  return `<table class="kv">
    <tr><th>소재</th><td>φ${S.dia} × ${S.len}</td></tr>
    <tr><th>1차 끝면 여유</th><td>${nf(S.face1)} mm (처음 물린 소재 끝면이 <code>Z${zf(S.face1)}</code>)</td></tr>
    <tr><th>2차 끝면 여유</th><td>${nf(S.len - S.face1 - d.L)} mm (뒤집은 뒤 끝면이 <code>Z${zf(S.len - S.face1 - d.L)}</code>)</td></tr>
    <tr><th>머리쪽 가공 범위</th><td>끝면(x0) ~ x${nf(xsB)} — φ${nf(d.headDia)} 머리부${gB ? `, 홈 φ${nf(gB.d)}` : ''}</td></tr>
    <tr><th>나사쪽 가공 범위</th><td>x${nf(xsA)} ~ 끝면(x${nf(d.L)}) — 나사${t ? ` M${t.d}×${t.p}` : ''}${gA ? `, 도피 홈 φ${nf(gA.d)}` : ''}${gM.map((g) => `, 홈 φ${nf(g.d)}×${nf(g.x1 - g.x0)}`).join('')}</td></tr>
    ${t ? `<tr><th>나사 가공 값</th><td>바깥지름 φ${(t.d - 0.15).toFixed(2)}, 골지름 φ${(t.d - 2 * threadDepth(t.p)).toFixed(2)}, h=${threadDepth(t.p).toFixed(2)} (G76 P${Math.round(threadDepth(t.p) * 1000)})</td></tr>` : ''}
    ${d.threadTable ? `<tr><th>나사 공차표</th><td>외경 ${d.threadTable.od.toFixed(3)} (0 / ${d.threadTable.odTol}) · 유효경 ${d.threadTable.pd.toFixed(3)} (0 / ${d.threadTable.pdTol})</td></tr>` : ''}
    <tr><th>원점</th><td>각 세팅에서 <b>가공하는 끝면의 중심</b>이 X0 Z0. X 는 지름값.</td></tr>
  </table>
  <p class="small muted">x 는 도면 기준 위치(머리쪽 끝면 = 0). 나사쪽 가공 때 Z = x − ${nf(d.L)}, 머리쪽 가공 때 Z = −x 입니다.</p>`;
}

function section2d(d) {
  const W = d.part2 ? Math.max(d.L, d.asmTotal) : d.L;
  const p1 = profileSvgPath(d.part1.segs, 4, 4, 12, 130);
  let rings = '';
  if (d.part2) {
    const loop = polyline(d.part2.segs, 0.3);
    const ring = (sg) => 'M' + loop.map(([x, r]) => `${(12 + (x + d.asmX) * 4).toFixed(1)},${(130 - sg * r * 4).toFixed(1)}`).join('L') + 'Z';
    rings = `<path d="${ring(1)}" fill="rgba(210,180,140,.6)" stroke="#8b6b3d"/><path d="${ring(-1)}" fill="rgba(210,180,140,.6)" stroke="#8b6b3d"/>`;
  }
  return `<svg viewBox="0 0 ${W * 4 + 24} 260" class="sec2d-svg">
    <line x1="0" y1="130" x2="${W * 4 + 24}" y2="130" stroke="var(--sim-axis)" stroke-dasharray="16 4 3 4"/>
    <path d="${p1}" fill="var(--steel-1)" stroke="var(--steel-edge)"/>${rings}
  </svg>`;
}

function pageDrawing(d, tab0) {
  const c = courseOf(d), DR = c.drawings;
  document.title = `${d.name} · ${c.short} · CNC 선반 실기 연습실`;
  const tabs = [['dwg', '도면'], ['3d', '3D 모델'], ['quiz', '도면 읽기 퀴즈'], ['info', '가공 정보']];
  let tab = tabs.some((t) => t[0] === tab0) ? tab0 : 'dwg';
  let unmount3d = null, cleanup = null;
  const prev = DR[d.no - 2], next = DR[d.no];
  app.innerHTML = `
    <div class="dhead">
      <a class="btn sm" href="${c.home}">← 목록</a>
      <h1>${d.name}</h1>
      <span class="row">${prev ? `<a class="btn sm" id="dPrev" href="${dHref(prev, tab)}">◀ 이전</a>` : ''}${next ? `<a class="btn sm" id="dNext" href="${dHref(next, tab)}">다음 ▶</a>` : ''}</span>
      <a class="btn primary" href="${simHref(d)}">CNC 프로그램 · 시뮬레이션 →</a>
    </div>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-t="${k}">${l}</button>`).join('')}</div>
    <div id="tabbody"></div>`;
  const body = $('#tabbody');
  const show = (k) => {
    tab = k;
    if (unmount3d) { unmount3d(); unmount3d = null; }
    if (cleanup) { cleanup(); cleanup = null; }
    $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === k));
    history.replaceState(null, '', dHref(d, k));
    if ($('#dPrev')) $('#dPrev').href = dHref(prev, k);
    if ($('#dNext')) $('#dNext').href = dHref(next, k);
    if (k === 'dwg') {
      body.innerHTML = `<p class="small muted dwg-note">${d.part2 ? '부품①(수나사 축)을 CNC 선반으로 가공합니다. 부품②(널링 너트)와 조립 모습은 3D 모델 탭에서도 볼 수 있습니다.'
        : `축 부품 1개를 CNC 선반으로 가공합니다 (소재 φ${d.stock.dia}×${d.stock.len}). 도면은 NS(비례 아님)이므로 그림 크기가 아니라 <b>치수 숫자</b>로 읽으세요. 나사 공차표는 [주서·나사표] 버튼.`}</p>
        <div class="dwgfull" id="dwgv"></div>`;
      const host = $('#dwgv');
      const unfit = fillHeight(host, 420);
      const dv = mountDwgViewer(host, dwgImg(d), { alt: d.part2 ? `${d.name} (부품①, 부품②, 조립도)` : d.name, areas: c.areas, area: c.mainArea });
      cleanup = () => { dv.destroy(); unfit(); };
    } else if (k === '3d') {
      body.innerHTML = `<div id="v3host"><div class="v3d" style="display:flex;align-items:center;justify-content:center"><span class="muted">3D 모델 불러오는 중…</span></div></div>
        <div class="card sec2d" style="margin-top:12px"><h3>${d.part2 ? '조립 단면' : '단면'} (2D)</h3>${section2d(d)}<p class="small muted">${d.part2 ? `회색: 부품① (L${nf(d.L)}), 갈색: 부품② — 부품② 가 x${nf(d.asmX)} 위치에서 나사로 결합, 조립 길이 ${nf(d.asmTotal)}mm` : `축 L${nf(d.L)}, 머리부 φ${nf(d.headDia)}, 나사 M16×2`}</p></div>`;
      import('./viewer3d.js').then((m) => {
        if (tab !== '3d') return;
        unmount3d = m.mountViewer($('#v3host'), d);
      }).catch(() => {
        const h = $('#v3host');
        if (h) h.innerHTML = '<div class="card">3D 보기를 불러오지 못했습니다. (three.js 를 인터넷에서 불러옵니다 — 연결을 확인하세요.) 아래 2D 단면을 참고하세요.</div>';
      });
    } else if (k === 'quiz') {
      // 문제 옆(휴대폰은 위)에 도면을 띄워 두고, 문제에 맞는 부분(부품①·②·조립도)으로 옮겨 준다
      body.innerHTML = `<div class="qsplit"><div id="qhost"></div><div class="qdwg" id="qdwg"></div></div>`;
      const unfit = fillHeight($('.qsplit', body));
      const dv = mountDwgViewer($('#qdwg'), dwgImg(d), { alt: d.name, areas: c.areas, area: c.mainArea, foldable: true });
      const areaOf = (q) => (q.tag === 'G코드' ? null : c.id === 'sg' ? (q.tag === '나사표' ? 'note' : 'part')
        : q.tag === '부품②' ? 'p2' : q.tag === '조립' ? 'asm' : 'p1');
      mountQuiz($('#qhost'), d, {
        onQuestion: (q) => { const a = q && areaOf(q); if (a && a !== dv.area) dv.show(a); },
        onFinish: (score, total) => {
          const old = store.get(`quiz:${d.key}`, null);
          if (!old || score / total > old.score / old.total) store.set(`quiz:${d.key}`, { score, total });
        },
      });
      cleanup = () => { dv.destroy(); unfit(); };
    } else {
      body.innerHTML = `<div class="two"><div class="card">${machiningInfo(d)}</div>
        <div class="card"><h3>공구</h3><table class="kv">${Object.entries(TOOLS).map(([n, t]) => `<tr><th>T${String(n).padStart(2, '0')}${String(n).padStart(2, '0')}</th><td>${t.name}</td></tr>`).join('')}</table>
        <p class="small muted">홈 바이트의 기준점은 <b>척 쪽(왼쪽) 날</b>입니다. 폭 3mm 는 끝면 쪽(+Z)으로 있습니다.</p></div></div>`;
    }
  };
  $$('.tabs button').forEach((b) => b.onclick = () => show(b.dataset.t));
  show(tab);
  return () => { if (unmount3d) unmount3d(); if (cleanup) cleanup(); };
}

// ---------- 시뮬레이터
function template(d, order, i) {
  const side = sidesOf(order)[i];
  const S = d.stock, c = courseOf(d);
  const face = i === 0 ? S.face1 : S.len - S.face1 - d.L;
  const on = c.progBase + d.no * 10 + (side === 'A' ? 1 : 2);
  return [
    `O${String(on).padStart(4, '0')};`,
    `(${c.id === 'gn' ? '도면 ' + d.no : d.name} - ${i + 1}차 가공: ${SIDE_NAME[side]})`,
    `(원점 X0 Z0 = ${SIDE_NAME[side]} 끝면 중심, 소재 끝면 Z${zf(face)})`,
    'G28 U0. W0.;',
    'T0101 (외경 황삭);',
    'G50 S1800;',
    'G96 S180 M03;',
    '',
    `(여기에 단면 - G71 황삭 - G70 정삭 - G75 홈${side === 'A' ? ' - G76 나사' : ''} 순서로 작성하세요)`,
    '',
    'G28 U0. W0. M09;',
    'M05;',
    'M30;',
  ].join('\n');
}

function normLine(s) {
  return s.replace(/\([^)]*\)/g, '').replace(/\s+/g, '').replace(/;+$/, '').toUpperCase();
}
function diffLines(a, b) {
  const A = a.split('\n'), B = b.split('\n');
  const na = A.map(normLine), nb = B.map(normLine);
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = na[i] === nb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && na[i] === nb[j]) { out.push(['same', B[j]]); i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push(['add', B[j]]); j++; }
    else { out.push(['del', A[i]]); i++; }
  }
  return out.filter(([k, t]) => !(k !== 'same' && !t.trim()));
}

function pageSim(d) {
  const c = courseOf(d);
  document.title = `${d.name} 시뮬레이터 · ${c.short} · CNC 선반 실기 연습실`;
  app.className = 'wide';
  const pkey = (o, i) => `prog:${d.key}:${o}:${i}`;
  const getText = (o, i) => store.get(pkey(o, i), null) ?? template(d, o, i);
  // 기본 순서: 머리쪽 먼저(1차 머리쪽 → 2차 나사쪽).
  // 순서를 고른 적은 없지만 예전 기본값(나사쪽 먼저)으로 써 둔 프로그램이 있으면 그 순서로 연다
  const wrote = (o) => [0, 1].some((i) => { const t = store.get(pkey(o, i), null); return t !== null && t !== template(d, o, i); });
  let order = store.get(`order:${d.key}`, null) ?? (wrote('A') && !wrote('B') ? 'A' : 'B');
  // 척 물림은 과정마다 따로 기억 (기능사는 예전 키 'grip' 그대로)
  const gripKey = c.id === 'gn' ? 'grip' : `grip:${c.id}`;
  const gripDef = c.grip || DEFAULT_GRIP;
  let grip = store.get(gripKey, gripDef);
  let speed = store.get('speed', 10);
  let cur = 0;
  const t0 = (d.part1.threads || [])[0];

  app.innerHTML = `
    <div class="simbar">
      <h1>${d.name} · CNC 시뮬레이터</h1>
      <label>가공 순서 <select id="order"><option value="B">머리쪽 먼저</option><option value="A">나사쪽 먼저</option></select></label>
      <label title="척이 소재를 무는 길이">척 물림 <input id="grip" type="number" min="10" max="60" step="1"> mm</label>
      <button class="btn sm" id="bDwg">도면 보기</button>
      <a class="btn sm" href="${dHref(d, 'quiz')}">퀴즈</a>
      <a class="btn sm" href="${c.help}" target="_blank" rel="noopener">G코드 도움말</a>
    </div>
    <div class="mobile-tabs"><button data-mt="code" class="on">코드 작성</button><button data-mt="view">가공 화면 · 결과</button></div>
    <div class="sim">
      <section class="pane" id="pCode">
        <div class="pane-h">
          <div class="setup-tabs"><button data-s="0"></button><button data-s="1"></button></div>
          <span style="flex:1"></span>
          <button class="btn sm" id="bModel">모범 답안</button>
          <button class="btn sm" id="bReset" title="빈 틀로 되돌리기">새로</button>
          <button class="btn sm kp-toggle" id="bKp">NC 키패드</button>
        </div>
        <div class="edhost" id="edhost"></div>
        <div class="msgs" id="msgs"></div>
      </section>
      <section class="pane hide-m" id="pView">
        <div class="viewwrap"><canvas id="cv" aria-label="가공 시뮬레이션 화면"></canvas>
          <div class="dro" id="dro"></div>
          <div class="legend"><i style="border-color:var(--feed)"></i>절삭 <i style="border-color:var(--rapid);border-top-style:dashed"></i>급속 <i style="border-color:var(--ghost);border-top-style:dashed"></i>도면</div>
          <div class="banner" id="banner" hidden></div>
        </div>
        <div class="ctrl">
          <button class="btn primary" id="bPlay" title="실행 / 일시정지">▶ 실행</button>
          <button class="btn icon" id="bStep" title="단일 블록 실행">⏭ 한 블록</button>
          <button class="btn icon" id="bEnd" title="끝까지 바로 실행하고 채점">⏩ 끝까지</button>
          <button class="btn icon" id="bRew" title="처음으로">↺</button>
          <label>속도 <select id="speed">${[1, 2, 5, 10, 30, 100].map((v) => `<option value="${v}">×${v}</option>`).join('')}</select></label>
          <span class="sp"></span>
          <label><input type="checkbox" id="cPath" checked> 경로</label>
          <label><input type="checkbox" id="cGhost" checked> 도면</label>
          <button class="btn sm" id="bFit">맞춤</button>
          <button class="btn sm" id="bAll">전체</button>
        </div>
        <div class="result" id="result"></div>
      </section>
    </div>`;

  const ed = new NCEditor($('#edhost'), { onChange: () => { dirty = true; saveSoon(); } });
  const view = new SimView($('#cv'));
  let job = null, playing = false, single = false, dirty = true, raf = 0, last = 0, saveT = 0;

  $('#order').value = order;
  $('#grip').value = grip;
  $('#speed').value = String(speed);

  const setupLabel = (i) => `${i + 1}차: ${SIDE_NAME[sidesOf(order)[i]]}`;
  const renderTabs = () => $$('.setup-tabs button').forEach((b) => {
    const i = +b.dataset.s;
    b.textContent = setupLabel(i);
    b.classList.toggle('on', i === cur);
  });
  const save = () => { clearTimeout(saveT); store.set(pkey(order, cur), ed.value); };
  const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(save, 400); };
  const loadTab = (i) => {
    save();
    cur = i;
    ed.value = getText(order, i);
    renderTabs();
    refreshMarks();
    if (job && job.si === cur && !job.done) ed.setCurrent(job.state().line ?? -1, false); else ed.setCurrent(-1);
  };

  // 메시지
  const lvName = { error: '알람', warn: '경고', info: '참고' };
  const allMsgs = () => (job ? job.messages() : []);
  function refreshMarks() { ed.setMarks(allMsgs().filter((m) => m.si === cur)); }
  function showMsgs() {
    const ms = allMsgs().slice().sort((a, b) => ({ error: 0, warn: 1, info: 2 }[a.level] - { error: 0, warn: 1, info: 2 }[b.level]) || a.si - b.si || a.line - b.line);
    $('#msgs').innerHTML = ms.map((m, k) => `<div class="msg ${m.level}" data-k="${k}"><span class="lv">${lvName[m.level]}</span><span class="ln">${m.si + 1}차 ${m.line + 1}행</span><span>${esc(m.text)}</span></div>`).join('');
    $$('#msgs .msg').forEach((el) => el.onclick = () => {
      const m = ms[+el.dataset.k];
      if (m.si !== cur) loadTab(m.si);
      mobileTab('code');
      ed.focusLine(m.line);
    });
    refreshMarks();
  }

  // 배너·DRO
  function banner(text, kind = 'info', ms = 0) {
    const b = $('#banner');
    b.textContent = text;
    b.className = 'banner ' + kind;
    b.hidden = false;
    clearTimeout(banner._t);
    if (ms) banner._t = setTimeout(() => { b.hidden = true; }, ms);
  }
  const hideBanner = () => { $('#banner').hidden = true; };
  function updateDro() {
    if (!job) { $('#dro').innerHTML = '프로그램을 작성하고 <b>▶ 실행</b>'; return; }
    const s = job.state();
    const su = job.setup;
    const tool = TOOLS[s.tool];
    $('#dro').innerHTML = `<div class="big">X <b>${s.x.toFixed(3)}</b>  Z <b>${s.z.toFixed(3)}</b></div>
      <div>${s.tool ? `T${String(s.tool).padStart(2, '0')} ${tool ? tool.name : ''}` : '공구 없음'}</div>
      <div>S ${s.sp ? s.rpm + ' rpm' : '정지'}  F ${s.kind === 'G00' ? '급속' : s.feed}${s.cool ? '  절삭유' : ''}</div>
      <div>${job.si + 1}차 ${SIDE_NAME[su.side]}  ${s.line != null ? (s.line + 1) + '행' : ''}  ${mmss(s.time)}</div>`;
  }

  // 실행
  function build() {
    save();
    const texts = [getText(order, 0), getText(order, 1)];
    texts[cur] = ed.value;
    job = new Job(d, order, texts, grip);
    dirty = false;
    view.setJob(job, false);
    $('#result').classList.remove('show');
    hideBanner();
    showMsgs();
    if (cur !== 0) loadTab(0);
    const errs = job.setups.map((s) => s.comp.alarm).filter(Boolean);
    if (errs.length) banner(`프로그램에 알람이 있습니다 — 알람 위치까지만 가공합니다`, 'error', 4000);
  }
  function setPlayBtn() { $('#bPlay').textContent = playing ? '⏸ 일시정지' : '▶ 실행'; }
  function stop() { playing = false; cancelAnimationFrame(raf); setPlayBtn(); }
  function frame(t) {
    if (!playing) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    const ev = job.run(dt * speed, { singleBlock: single });
    afterRun(ev);
    if (playing) raf = requestAnimationFrame(frame);
  }
  function afterRun(ev) {
    const s = job.state();
    if (job.si !== cur) loadTab(job.si);
    ed.setCurrent(job.done ? -1 : (s.line ?? -1), playing || single);
    view.draw();
    updateDro();
    if (ev === 'block') stop();
    else if (ev === 'stop') { stop(); banner('M00 프로그램 정지 — ▶ 실행 으로 계속', 'info', 3000); }
    else if (ev === 'flip') { banner('1차 가공 완료 → 공작물을 뒤집어 물리고 2차 가공을 시작합니다', 'info', 3500); view.fit(); showMsgs(); }
    else if (ev === 'alarm') { stop(); showMsgs(); showAlarm(); }
    else if (ev === 'done') { stop(); showMsgs(); finishGrade(); }
  }
  function play() {
    if (playing) { stop(); return; }
    if (!job || dirty || job.done || job.alarm) build();
    single = false; playing = true; last = 0;
    setPlayBtn();
    mobileTab('view');
    raf = requestAnimationFrame(frame);
  }
  function stepBlock() {
    if (playing) stop();
    if (!job || dirty || job.done || job.alarm) build();
    single = true; playing = true; last = 0;
    mobileTab('view');
    setPlayBtn();
    raf = requestAnimationFrame(frame);
  }
  function toEnd() {
    stop();
    if (!job || dirty || job.done || job.alarm) build();
    const ev = job.finish();
    afterRun(ev);
    mobileTab('view');
  }
  function showAlarm() {
    const a = job.alarm;
    banner(`알람 (${a.si + 1}차 ${a.line + 1}행): ${a.text}`, 'error');
    if (a.si !== cur) loadTab(a.si);
    ed.setCurrent(a.line, true);
    $('#result').classList.add('show');
    $('#result').innerHTML = `<div class="score"><div class="num ng">알람</div><div><b>${esc(a.text)}</b><div class="muted small">${a.si + 1}차 가공 프로그램 ${a.line + 1}행. 아래 메시지 목록(코드 작성 화면)을 눌러 위치를 확인하고 고친 뒤 다시 실행하세요.</div></div></div>`;
  }
  function finishGrade() {
    const g = gradeJob(d, job);
    view.errors = g.shapeErrors;
    view.draw();
    const best = store.get(`best:${d.key}`, null);
    if (!best || g.score > best.score || (g.pass && !best.pass)) store.set(`best:${d.key}`, { score: g.score, pass: g.pass, order, at: Date.now() });
    const times = job.setups.map((s) => mmss(s.total)).join(' / ');
    const nWarn = job.messages().filter((m) => m.level === 'warn').length;
    const zOf = (e) => {
      const f = e.side === 'A' ? (x) => x - d.L : (x) => -x;
      const a = f(e.x0), b = f(e.x1);
      return `${SIDE_NAME[e.side]} 가공 Z${Math.max(a, b).toFixed(2)} ~ Z${Math.min(a, b).toFixed(2)}`;
    };
    $('#result').classList.add('show');
    $('#result').innerHTML = `
      <div class="score"><div class="num ${g.pass ? 'ok' : 'ng'}">${g.score}점</div>
        <div><b>${g.pass ? '정답! 도면과 일치합니다 🎉' : '도면과 다른 곳이 있습니다'}</b>
        <div class="muted small">형상 일치 ${(g.coverage * 100).toFixed(1)}% · 가공 시간 ${times} (1차/2차)${nWarn ? ` · 경고 ${nWarn}건 (메시지 확인)` : ''}</div></div></div>
      ${g.shapeErrors.length ? `<div class="small" style="margin-bottom:8px"><b>형상 오류 구간</b> (화면의 빨간 띠):<br>${g.shapeErrors.slice(0, 8).map((e) => `· 도면 x ${e.x0.toFixed(2)}~${e.x1.toFixed(2)} (${zOf(e)}) <b>${e.kind}</b> 최대 ${(e.err * 2 >= 0 ? '+' : '') + (e.err * 2).toFixed(3)} (지름)`).join('<br>')}${g.shapeErrors.length > 8 ? '<br>…' : ''}</div>` : ''}
      <table class="rtable"><thead><tr><th>항목</th><th>목표</th><th>측정</th><th></th></tr></thead><tbody>
      ${g.items.map((i) => `<tr class="${i.ok ? '' : 'ngrow'}"><td>${esc(i.label)}<span class="pos">${esc(i.group)}${i.pos ? ' · ' + esc(i.pos) : ''}</span></td><td>${esc(i.target)}</td><td>${esc(i.measured)}${i.note ? `<div class="small muted">${esc(i.note)}</div>` : ''}</td><td class="${i.ok ? 'ok' : 'ng'}">${i.ok ? '✓' : '✗'}</td></tr>`).join('')}
      </tbody></table>
      <p class="small muted">허용: 지름 ±0.05, 나사 바깥지름 ${d.threadTable ? `${(d.threadTable.od + d.threadTable.odTol).toFixed(3)}~${d.threadTable.od.toFixed(3)} (나사 공차표)` : '−0.3~+0.02'}, 나사 골지름 d−1.4P ~ d−1.1P. 위치 x 는 도면 기준(머리쪽 끝면 0).</p>`;
    if (g.pass) banner('정답입니다! 도면과 일치합니다', 'ok', 4000);
    else banner(`채점 ${g.score}점 — 결과표와 빨간 영역을 확인하세요`, 'error', 4000);
  }

  // 모바일 탭
  function mobileTab(k) {
    $$('.mobile-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mt === k));
    $('#pCode').classList.toggle('hide-m', k !== 'code');
    $('#pView').classList.toggle('hide-m', k !== 'view');
    if (k === 'view') requestAnimationFrame(() => view.resize());
  }
  $$('.mobile-tabs button').forEach((b) => b.onclick = () => mobileTab(b.dataset.mt));

  // 이벤트
  $$('.setup-tabs button').forEach((b) => b.onclick = () => loadTab(+b.dataset.s));
  $('#order').onchange = (e) => {
    save(); stop();
    order = e.target.value;
    store.set(`order:${d.key}`, order);
    cur = 0;
    ed.value = getText(order, 0);
    renderTabs();
    build();
    view.fit();
    updateDro();
    toast(order === 'A' ? '나사쪽 먼저: 1차 = 나사쪽, 2차 = 머리쪽' : '머리쪽 먼저: 1차 = 머리쪽, 2차 = 나사쪽');
  };
  $('#grip').onchange = (e) => {
    grip = Math.max(10, Math.min(60, +e.target.value || gripDef));
    e.target.value = grip;
    store.set(gripKey, grip);
    stop();
    build();
    updateDro();
  };
  $('#speed').onchange = (e) => { speed = +e.target.value; store.set('speed', speed); };
  $('#bPlay').onclick = play;
  $('#bStep').onclick = stepBlock;
  $('#bEnd').onclick = toEnd;
  $('#bRew').onclick = () => { stop(); build(); view.fit(); updateDro(); ed.setCurrent(-1); };
  $('#cPath').onchange = (e) => { view.showPath = e.target.checked; view.draw(); };
  $('#cGhost').onchange = (e) => { view.showGhost = e.target.checked; view.draw(); };
  $('#bFit').onclick = () => view.fit('work');
  $('#bAll').onclick = () => view.fit('all');
  let kp = false;
  $('#bKp').onclick = () => { kp = !kp; ed.setKeypad(kp); $('#bKp').classList.toggle('on', kp); };
  $('#bReset').onclick = () => {
    if (!confirm(`${setupLabel(cur)} 프로그램을 지우고 빈 틀로 되돌릴까요?`)) return;
    ed.value = template(d, order, cur);
    dirty = true; save();
  };
  // 도면 보기 창: 확대·이동 가능, 닫았다 다시 열면 보던 위치 그대로
  let dwgView = null;
  $('#bDwg').onclick = () => {
    let dv = null;
    openModal(`<h2>${d.name}</h2><div class="dwgmodal"></div>`, (b) => {
      dv = mountDwgViewer($('.dwgmodal', b), dwgImg(d), { alt: d.name, areas: c.areas, area: c.mainArea });
      dv.setView(dwgView);
    }, { wide: true, onClose: () => { if (dv) { dwgView = dv.getView(); dv.destroy(); } } });
  };
  $('#bModel').onclick = () => openModel();

  function openModel() {
    save();
    let si = cur;
    const gate = !store.get(`seenModel:${d.key}`, false);
    openModal(`<h2>모범 답안 · ${d.name} (${order === 'A' ? '나사쪽 먼저' : '머리쪽 먼저'})</h2>
      <div id="mgate" ${gate ? '' : 'hidden'}><p>먼저 스스로 작성해 보세요. 모범 답안을 보면 학습 효과가 줄어듭니다.</p><button class="btn primary" id="mShow">그래도 보기</button></div>
      <div id="mbody" ${gate ? 'hidden' : ''}>
        <div class="row" style="margin-bottom:8px"><div class="setup-tabs" id="mtabs"><button data-s="0">${setupLabel(0)}</button><button data-s="1">${setupLabel(1)}</button></div>
          <label class="small"><input type="radio" name="mv" value="diff" checked> 내 프로그램과 비교</label>
          <label class="small"><input type="radio" name="mv" value="full"> 모범 답안만</label>
          <span style="flex:1"></span><button class="btn sm" id="mCopy">편집기에 넣기</button></div>
        <div id="mview"></div>
        <p class="small muted">비교: <span style="color:var(--ok)">+ 초록</span> = 모범 답안에만 있는 줄, <span style="color:var(--ng)">− 빨강</span> = 내 프로그램에만 있는 줄 (공백·주석은 무시). 모범 답안 외에도 정답이 될 수 있는 방법은 여러 가지입니다.</p>
        ${t0 ? `<p class="small muted">나사 M${t0.d}×${t0.p}: 바깥지름 φ${(t0.d - 0.15).toFixed(2)} 로 가공, 골지름 φ${(t0.d - 2 * threadDepth(t0.p)).toFixed(2)} (h = 0.6134P = ${threadDepth(t0.p).toFixed(2)}).</p>` : ''}
      </div>`, (box) => {
      const model = (i) => (i === 0 ? d.programs[order].first : d.programs[order].second).replace(/\n$/, '');
      const render = () => {
        $$('#mtabs button', box).forEach((b) => b.classList.toggle('on', +b.dataset.s === si));
        const mode = $('input[name=mv]:checked', box).value;
        const mine = si === cur ? ed.value : getText(order, si);
        if (mode === 'full') $('#mview', box).innerHTML = `<div class="diff">${model(si).split('\n').map((l) => `<div class="same" style="color:var(--text)">${esc(l)}</div>`).join('')}</div>`;
        else $('#mview', box).innerHTML = `<div class="diff">${diffLines(mine, model(si)).map(([k, t]) => `<div class="${k}">${esc(t) || ' '}</div>`).join('')}</div>`;
      };
      $$('#mtabs button', box).forEach((b) => b.onclick = () => { si = +b.dataset.s; render(); });
      $$('input[name=mv]', box).forEach((r) => r.onchange = render);
      const ms = $('#mShow', box);
      if (ms) ms.onclick = () => { store.set(`seenModel:${d.key}`, true); $('#mgate', box).hidden = true; $('#mbody', box).hidden = false; };
      $('#mCopy', box).onclick = () => {
        if (!confirm(`${setupLabel(si)} 편집기 내용을 모범 답안으로 바꿀까요? (지금 내용은 사라집니다)`)) return;
        store.set(pkey(order, si), model(si));
        if (si === cur) { ed.value = model(si); } else loadTab(si);
        dirty = true;
        render();
        toast('모범 답안을 편집기에 넣었습니다');
      };
      render();
    });
  }

  ed.value = getText(order, 0);
  renderTabs();
  build();          // 처음 소재·척 표시 + 문법 검사 결과
  view.fit();
  updateDro();
  const onKey = (e) => {
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); play(); }
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('pagehide', save);
  return () => { save(); stop(); view.destroy(); document.removeEventListener('keydown', onKey); window.removeEventListener('pagehide', save); };
}

// ---------- 도움말
function pageHelp(c) {
  document.title = `G코드 도움말 · ${c.short} · CNC 선반 실기 연습실`;
  const other = Object.values(COURSES).find((o) => o.id !== c.id);
  app.innerHTML = helpHtml(c.drawings[0], c, other);
  return null;
}

route();
