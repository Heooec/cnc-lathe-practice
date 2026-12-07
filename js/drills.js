// 'CNC 선반과 친해지기' 기초 연습: 황삭(G71)·정삭(G70)·홈(G01·G04)·나사(G76) × 3단계
// 데이터는 tools/gen_drills.py 가 만든 data/drills.js. 여기서는 화면용 정보와 작은 치수 그림.
import { DRILLS, DRILL_STOCK } from './data/drills.js';
import { profileSvgPath, polyline, topSegs } from './geom.js';

export const KIND_ORDER = ['rough', 'finish', 'groove', 'thread'];
export const KIND_INFO = {
  rough: { name: '황삭 사이클', code: 'G71', tool: 'T0101 외경 황삭', desc: '소재를 크게 깎아 내고 정삭 여유를 남깁니다.' },
  finish: { name: '정삭 사이클', code: 'G70', tool: 'T0303 외경 정삭', desc: '황삭한 형상을 정삭 공구로 도면 치수대로 마무리합니다.' },
  groove: { name: '홈 가공', code: 'G01·G04', tool: 'T0505 홈 바이트(폭 3)', desc: '홈 바이트를 G01 로 찔러 넣고 G04 로 바닥에서 멈춰 홈을 팝니다.' },
  thread: { name: '나사 가공', code: 'G76', tool: 'T0707 나사 바이트', desc: '나사 바이트로 여러 번 나눠 깎아 나사를 만듭니다.' },
};
export const LEVEL = ['', '쉬움', '보통', '도전'];

for (const d of DRILLS) {
  d.drill = true;
  d.course = 'basic';
  d.stock = DRILL_STOCK;
  d.key = `drill:${d.id}`;
  d.no = d.id;
  d.base = '#/basic/';
  d.name = `${KIND_INFO[d.kind].name} ${d.level}단계`;
}

export { DRILLS, DRILL_STOCK };
export const drillById = (id) => DRILLS.find((d) => d.id === id);
export const drillHref = (d) => `#/basic/${d.id}`;
export const drillsOf = (kind) => DRILLS.filter((d) => d.kind === kind).sort((a, b) => a.level - b.level);

const nf = (v) => String(Math.round(v * 1000) / 1000);

// 작은 치수 그림 (Z 좌표 기준: 끝면 Z0 이 오른쪽). 학생이 프로그램에 그대로 쓰는 숫자(Z, φ)를 표시
export function drillSketch(d, { big = false } = {}) {
  const L = d.L, rs = d.stock.dia / 2;
  const zx = (x) => x - L;                       // 도면 x → Z
  const path = profileSvgPath(d.part1.segs, 1, 1, -L, 0);
  const out = [];
  // 소재 윤곽(점선), 척
  out.push(`<rect class="sk-stock" x="${-L - 7}" y="${-rs}" width="${L + 7}" height="${2 * rs}"/>`);
  out.push(`<rect class="sk-jaw" x="${-L - 7}" y="${-rs - 4}" width="6" height="4"/><rect class="sk-jaw" x="${-L - 7}" y="${rs}" width="6" height="4"/>`);
  out.push(`<path class="sk-part" d="${path}"/>`);
  out.push(`<line class="sk-ax" x1="${-L - 8}" y1="0" x2="7" y2="0"/>`);
  // 나사: 골지름 가는 선
  for (const t of d.part1.threads || []) {
    const rr = t.d / 2 - 0.6134 * t.p;
    for (const sg of [-1, 1]) out.push(`<line class="sk-thr" x1="${zx(t.x0)}" y1="${sg * rr}" x2="${zx(t.x1) - 1}" y2="${sg * rr}"/>`);
  }
  // 라벨
  const ends = [];          // 줄마다 마지막 라벨의 오른쪽 끝 — 겹치면 아랫줄로
  let maxRow = 0;
  const zs = d.dims.filter((m) => m.t === 'z').sort((a, b) => a.x - b.x);
  const rAt = (x) => {
    let best = 0;
    for (const [px, pr] of polyline(topSegs(d.part1.segs), 0.5)) if (Math.abs(px - x) < 0.3) best = Math.max(best, pr);
    return best;
  };
  for (const m of zs) {
    const z = zx(m.x);
    const label = `Z${nf(z)}`, half = label.length * 0.78 + 0.5;
    let row = 0;
    while (ends[row] != null && ends[row] > z - half) row++;
    ends[row] = z + half;
    maxRow = Math.max(maxRow, row);
    const yb = rAt(m.x);
    const ty = rs + 5.2 + row * 3.4;
    out.push(`<line class="sk-ext" x1="${z}" y1="${yb + 0.6}" x2="${z}" y2="${ty - 2.4}"/>`);
    out.push(`<text class="sk-z" x="${z}" y="${ty}" text-anchor="middle">${label}</text>`);
  }
  // 폭이 좁은 부분의 φ 라벨은 소재 위로 끌어올림 — 서로 겹치면 한 줄 더 위로
  const upRow = new Map(), upEnds = [];
  for (const m of d.dims.filter((m) => m.t === 'd' && !m.stock && m.x1 - m.x0 < 7).sort((a, b) => a.x0 - b.x0)) {
    const z = zx((m.x0 + m.x1) / 2), half = (nf(m.d).length + 1) * 0.78 + 0.5;
    let row = 0;
    while (upEnds[row] != null && upEnds[row] > z - half) row++;
    upEnds[row] = z + half;
    upRow.set(m, Math.min(row, 1));
  }
  for (const m of d.dims) {
    if (m.t === 'd') {
      const z = zx((m.x0 + m.x1) / 2), r = m.d / 2;
      if (m.stock) { out.push(`<text class="sk-d sk-dim" x="${z}" y="${-r - 1.4}" text-anchor="middle">소재 φ${nf(m.d)}</text>`); continue; }
      if (upRow.has(m)) {
        const ty = -rs - 1.8 - upRow.get(m) * 3.1;
        out.push(`<line class="sk-ext" x1="${z}" y1="${-r - 0.5}" x2="${z}" y2="${ty + 0.8}"/>`);
        out.push(`<text class="sk-d" x="${z}" y="${ty}" text-anchor="middle">φ${nf(m.d)}</text>`);
      } else out.push(`<text class="sk-d" x="${z}" y="${-r - 1.4}" text-anchor="middle">φ${nf(m.d)}</text>`);
    } else if (m.t === 'R') {
      const z = zx(m.x);
      out.push(`<line class="sk-ext" x1="${z}" y1="${-m.r}" x2="${z + 2.2}" y2="${-m.r - 3}"/>`);
      out.push(`<text class="sk-r" x="${z + 2.4}" y="${-m.r - 3.4}">R${nf(m.R)}</text>`);
    } else if (m.t === 'C') {
      const z = zx(m.x);
      out.push(`<text class="sk-r" x="${z + 0.8}" y="${-m.r - 1.2}">${m.c}</text>`);
    } else if (m.t === 'M') {
      const z = zx((m.x0 + m.x1) / 2);
      const r = (d.part1.threads[0] || { d: 20 }).d / 2;
      out.push(`<text class="sk-m" x="${z}" y="${r + 3.4}" text-anchor="middle">${m.text}</text>`);
    }
  }
  out.push(`<text class="sk-o" x="1.2" y="-1.2">Z0</text>`);
  const top = upEnds.length > 1 ? 9 : 7;
  return `<svg class="sketch${big ? ' big' : ''}" viewBox="${-L - 9} ${-rs - top} ${L + 18} ${2 * rs + top + 7.5 + maxRow * 3.4}" role="img" aria-label="${d.name} 형상 그림">${out.join('')}</svg>`;
}

// 목록 카드(첫 화면·과정 화면·친해지기 화면 공통)
export function drillsGrid(store, { compact = false } = {}) {
  return `<div class="drills${compact ? ' compact' : ''}">${KIND_ORDER.map((k, i) => {
    const info = KIND_INFO[k];
    const list = drillsOf(k);
    const done = list.filter((d) => (store.get(`best:${d.key}`, null) || {}).pass).length;
    return `<div class="dk${i === 0 ? ' dark' : ''}">
      <div class="dk-h"><span class="dk-code">${info.code}</span><span class="dk-done">${done} / ${list.length}</span></div>
      <h3>${info.name}</h3>
      ${compact ? '' : `<p>${info.desc}</p>`}
      <div class="dk-lv">${list.map((d) => {
        const b = store.get(`best:${d.key}`, null);
        return `<a class="lv${b && b.pass ? ' ok' : ''}" href="${drillHref(d)}" title="${d.title}"><b>${d.level}</b><span>${LEVEL[d.level]}</span>${b && b.pass ? '<i aria-label="통과">✓</i>' : ''}</a>`;
      }).join('')}</div></div>`;
  }).join('')}</div>`;
}
