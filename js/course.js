// 과정(기능사 / 산업기사) 목록. 각 도면에 과정 정보(소재·주소·저장 키·도면 그림)를 붙인다.
import * as GN from './data/drawings.js';
import * as SG from './data/drawings_sg.js';

const pad = (n) => String(n).padStart(2, '0');

function setup(id, mod, o) {
  const c = { id, ...o, stock: mod.STOCK, drawings: mod.DRAWINGS };
  for (const d of mod.DRAWINGS) {
    d.course = id;
    d.stock = mod.STOCK;
    d.key = o.keyPrefix + d.no;                 // 저장 키 (기능사는 예전과 같이 번호만 → 기존 기록 유지)
    d.base = o.base;                            // 주소 앞부분
    d.name = `${o.dwgName} ${d.no}`;            // 화면에 쓰는 이름
    d.img = o.img(d.no);
    if (d.headDia == null) d.headDia = 2 * Math.max(...d.part1.segs.flatMap((s) => s.p.map((p) => p[1])));
  }
  return c;
}

export const COURSES = {
  gn: setup('gn', GN, {
    name: '컴퓨터응용선반기능사', short: '기능사', grade: '기능사',
    home: '#/gn', base: '#/', help: '#/help', keyPrefix: '', dwgName: '공개도면',
    img: (n) => `img/dwg/dwg${pad(n)}.png`, areas: 'gn', mainArea: 'p1',
    progBase: 0, grip: 20, partName: '부품①',
    summary: '부품①(수나사 축) + 부품②(널링 너트) 조립',
  }),
  sg: setup('sg', SG, {
    name: '컴퓨터응용가공산업기사', short: '산업기사', grade: '산업기사',
    home: '#/sg', base: '#/sg/', help: '#/sg/help', keyPrefix: 'sg', dwgName: '산업기사 도면',
    img: (n) => `img/dwg_sg/sg${pad(n)}.png`, areas: 'sg', mainArea: 'part',
    progBase: 5000, grip: 15, partName: '축',
    summary: '축 1개 (CNC 선반 가공작업) · M16×2 나사',
  }),
};

export const courseOf = (d) => COURSES[d && d.course] || COURSES.gn;
export const dHref = (d, tab) => `${d.base}d/${d.no}${tab ? '/' + tab : ''}`;
export const simHref = (d) => `${d.base}sim/${d.no}`;
export const ALL_DRAWINGS = [...COURSES.gn.drawings, ...COURSES.sg.drawings];
