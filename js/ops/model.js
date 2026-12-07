// CNC 선반 기계 조작 연습 — 기계 상태 모델 (화면 없음, 자동 검증에서도 사용)
//   위치는 정수 µm. X 는 지름값(FANUC 지름 지령). 내부 위치 (mx, mz) = 3번 공구 날끝 위치.
//   공작물은 반지름 윤곽 조각 {a, b, ra, rb, m} 목록 (z: a→b, 반지름 ra→rb, m: 깎인 면).
//   매뉴얼(부산공업고 CNC 선반 조작 및 공구 옵셋 설정)의 화면·키 이름을 따른다.

export const TOOL_INFO = {
  1: { name: '외경 황삭', kind: 'turn', dx: -4326, dz: 2154 },
  3: { name: '외경 정삭', kind: 'turn', dx: 0, dz: 0 },
  5: { name: '홈 바이트(폭 3)', kind: 'groove', dx: 6872, dz: -5318 },
  7: { name: '나사 바이트', kind: 'thread', dx: 2546, dz: 3791 },
};
export const MODES = [['EDIT', '편집'], ['MEM', '자동'], ['MDI', 'MDI'], ['HND', '핸들'], ['JOG', '조그'], ['REF', '원점복귀']];
export const STOCKS = {
  gn: { L: 100, grip: 20, name: '기능사', size: 'φ50×100' },
  sg: { L: 90, grip: 15, name: '산업기사', size: 'φ50×90' },
};
export const MACH = { x: -246318, z: -312574 };   // 날끝 위치 → 기계 좌표 표시
const RAW_R = 25.04;                               // 소재 실제 반지름 (φ50.08)
const CHUCK_R = 46;                                // 척 바깥 반지름(조 포함)
const LIM = { x0: -2000, x1: 80000, z1: 40000 };   // 이동 한계 (µm, 3번 날끝 기준)
const EPS = 1e-9, AREA_EPS = 1e-7;
const T60 = Math.tan(Math.PI / 3), T5 = Math.tan(5 * Math.PI / 180);
// 공구 날 아래 경계: [z 시작, z 끝, 그 점에서 날끝보다 높은 반지름(시작), (끝)]  (날끝 기준 mm)
export const CAP = {
  turn: [[0, 0.05, 0, 0], [0.05, 8, 0, 7.95 * T5]],   // 날끝 아래 0.05 평면(노즈) → 깎은 외경이 평평
  groove: [[0, 3, 0, 0]],                             // 기준 = 척 쪽(왼쪽) 날, 폭 3 은 +Z 쪽 (시뮬레이터와 같음)
  thread: [[-3, 0, 3 * T60, 0], [0, 3, 0, 3 * T60]],
};
const capLeft = (kind) => Math.min(...CAP[kind].map((c) => c[0]));

const lerp = (p, z) => (p.b - p.a < EPS ? p.ra : p.ra + (p.rb - p.ra) * (z - p.a) / (p.b - p.a));
const piece = (p, a, b, m = p.m) => ({ a, b, ra: lerp(p, a), rb: lerp(p, b), m });

// 윤곽 정리: 길이 0 조각 빼기, 이어지는 같은 직선 합치기, 양끝 반지름 0 조각 잘라내기
function tidy(prof) {
  const out = [];
  for (const p of prof) {
    if (p.b - p.a < 1e-7) continue;
    const q = out[out.length - 1];
    if (q && q.m === p.m && Math.abs(q.rb - p.ra) < 1e-9) {
      const s1 = (q.rb - q.ra) / (q.b - q.a), s2 = (p.rb - p.ra) / (p.b - p.a);
      if (Math.abs(s1 - s2) < 1e-9) { out[out.length - 1] = { a: q.a, b: p.b, ra: q.ra, rb: p.rb, m: q.m }; continue; }
    }
    out.push({ ...p });
  }
  while (out.length && out[out.length - 1].ra < 1e-9 && out[out.length - 1].rb < 1e-9) out.pop();
  while (out.length && out[0].ra < 1e-9 && out[0].rb < 1e-9) out.shift();
  return out;
}

/** 날끝 (tz, tr) 에 놓인 공구가 차지하는 곳의 재료를 깎는다. 반환: 새 윤곽과 깎인 양 */
export function clip(prof, tz, tr, kind) {
  const st = { area: 0, depth: 0, z0: Infinity, z1: -Infinity };
  let cur = prof;
  for (const [ca, cb, c0, c1] of CAP[kind]) {
    const za = tz + ca, zb = tz + cb;
    const cap = (z) => tr + c0 + (c1 - c0) * (z - za) / (zb - za);
    const out = [];
    for (const p of cur) {
      if (p.b <= za + EPS || p.a >= zb - EPS) { out.push(p); continue; }
      const s = Math.max(p.a, za), e = Math.min(p.b, zb);
      if (s > p.a + EPS) out.push(piece(p, p.a, s));
      const q = piece(p, s, e);
      const pts = [s, e];
      const d0 = q.ra - cap(s), d1 = q.rb - cap(e);
      if (d0 * d1 < 0) pts.push(s + (e - s) * d0 / (d0 - d1));
      const k0 = cap(s), k1 = cap(e);
      if (k0 * k1 < 0) pts.push(s + (e - s) * k0 / (k0 - k1));
      pts.sort((x, y) => x - y);
      for (let i = 0; i < pts.length - 1; i++) {
        const u = pts[i], v = pts[i + 1];
        if (v - u < EPS) continue;
        const ru = lerp(q, u), rv = lerp(q, v);
        if (lerp(q, (u + v) / 2) > Math.max(0, cap((u + v) / 2)) + 1e-12) {
          const nu = Math.min(ru, Math.max(0, cap(u))), nv = Math.min(rv, Math.max(0, cap(v)));
          out.push({ a: u, b: v, ra: nu, rb: nv, m: true });
          st.area += ((ru - nu) + (rv - nv)) / 2 * (v - u);
          st.depth = Math.max(st.depth, ru - nu, rv - nv);
          st.z0 = Math.min(st.z0, u); st.z1 = Math.max(st.z1, v);
        } else out.push({ a: u, b: v, ra: ru, rb: rv, m: q.m });
      }
      if (e < p.b - EPS) out.push(piece(p, e, p.b));
    }
    cur = out;
  }
  return { prof: tidy(cur), ...st };
}

const fmt3 = (um) => (um / 1000).toFixed(3);

export class Machine {
  constructor(stock = 'gn') {
    const S = STOCKS[stock] || STOCKS.gn;
    this.stock = STOCKS[stock] ? stock : 'gn';
    this.L = S.L; this.grip = S.grip;
    this.zc = -(S.L - S.grip);                     // 척(조) 앞면 z (mm). 처음 끝면 z = 0
    this.prof = [{ a: -S.L, b: 0, ra: RAW_R, rb: RAW_R, m: false }];
    this.side = 1;
    this.mode = 'JOG'; this.screen = 'POS'; this.posTab = 'ABS'; this.ofsTab = 'WEAR'; this.ofsCur = 1;
    this.buf = ''; this.mdi = [];
    this.sp = { dir: 0, s: 0 }; this.sCmd = 0;
    this.tool = 1; this.turret = 0;
    this.mx = 56000; this.mz = 6000;
    this.rel = { x0: this.mx - 152318, z0: this.mz + 48207 };   // 이전 수업에서 남은 상대 좌표
    this.shift = { x: 0, z: 0 };
    this.geom = {}; this.wear = {};
    for (let i = 1; i <= 8; i++) { this.geom[i] = { x: 0, z: 0 }; this.wear[i] = { x: 0, z: 0 }; }
    this.hnd = { axis: 'X', mult: 10 };
    this.alarm = null; this.estop = false;
    this.measured = null; this.cutting = false; this.contact0 = null;
    this.ev = []; this.msgs = []; this.chips = 0;
  }

  // ---------- 저장/복원 (단계 처음으로 되돌리기)
  snap() {
    const o = {};
    for (const k of Object.keys(this)) if (!['ev', 'msgs', 'chips'].includes(k)) o[k] = this[k];
    return JSON.parse(JSON.stringify(o));
  }
  static from(s) { const m = new Machine(s.stock); Object.assign(m, JSON.parse(JSON.stringify(s))); m.ev = []; m.msgs = []; m.chips = 0; return m; }

  // ---------- 읽기
  face() { const p = this.prof[this.prof.length - 1]; return p ? p.b : this.zc; }
  rAt(z) { for (const p of this.prof) if (z >= p.a - EPS && z <= p.b + EPS) return lerp(p, Math.min(Math.max(z, p.a), p.b)); return 0; }
  maxR() { return Math.max(0, ...this.prof.map((p) => Math.max(p.ra, p.rb))); }
  pieceAt(z) { return this.prof.find((p) => z >= p.a - EPS && z <= p.b + EPS) || null; }
  tipOf(t = this.tool, mx = this.mx, mz = this.mz) {
    const T = TOOL_INFO[t];
    return T ? { z: (mz + T.dz) / 1000, r: (mx + T.dx) / 2000, d: (mx + T.dx) / 1000, kind: T.kind } : null;
  }
  tip() { return this.tipOf(); }
  relU() { return this.mx - this.rel.x0; }
  relW() { return this.mz - this.rel.z0; }
  machX() { return this.mx + MACH.x; }
  machZ() { return this.mz + MACH.z; }
  absX() { return this.machX() - this.shift.x; }
  absZ() { return this.machZ() - this.shift.z; }
  // 끝면 쪽에 깎은 외경 (반지름, 길이). 없으면 null
  //   공구가 끌려 생긴 아주 얕은 긁힘(0.003 mm 안)은 같은 면으로 보고, 반지름은 가장 큰 값(캘리퍼스가 재는 값)
  cutOD() {
    const f = this.face(), p = this.pieceAt(f - 0.3);
    if (!p || !p.m || p.ra < 1) return null;
    const R0 = Math.max(p.ra, p.rb);
    const near = (q) => q.m && Math.abs(q.ra - R0) < 0.003 && Math.abs(q.rb - R0) < 0.003;
    if (!near(p)) return null;
    const k = this.prof.indexOf(p);
    let i0 = k, i1 = k;
    while (i0 > 0 && near(this.prof[i0 - 1])) i0--;
    while (i1 < this.prof.length - 1 && near(this.prof[i1 + 1])) i1++;
    let r = 0;
    for (let i = i0; i <= i1; i++) r = Math.max(r, this.prof[i].ra, this.prof[i].rb);
    return { r, len: Math.min(this.prof[i1].b, f) - this.prof[i0].a, z0: this.prof[i0].a };
  }
  // 공구 아래 날(터치하는 부분)이 깎은 외경 위에 있는지
  overCut(t = this.tool) {
    const c = this.cutOD(), p = this.tipOf(t);
    if (!c || !p) return false;
    const [z0, z1] = p.kind === 'groove' ? [p.z, p.z + 3] : [p.z - 0.05, p.z + 0.2];
    return z0 >= c.z0 + 0.2 && z1 <= this.face() - 0.1;
  }
  // 공구들이 공작물에서 margin(mm) 이상 떨어져 있는지 (공구대 회전·척 작업 가능)
  clearOf(t, margin) {
    const p = this.tipOf(t);
    if (!p) return true;
    return p.z + capLeft(p.kind) > this.face() + margin || p.r > this.maxR() + margin;
  }
  clearAll(margin) { return [1, 3, 5, 7].every((t) => this.clearOf(t, margin)); }
  /** 그 공구가 닿을 때 기록돼야 할 형상 옵셋 (µm): 깎은 끝면·외경과 워크 시프트 기준 */
  expectGeom(t) {
    const T = TOOL_INFO[t];
    const F = Math.round(this.face() * 1000);
    return { x: -T.dx + MACH.x - this.shift.x, z: F - T.dz + MACH.z - this.shift.z };
  }
  softkeys() {
    if (this.screen === 'POS') return [['soft:ABS', '절대'], ['soft:REL', '상대'], ['soft:ALL', '종합'], [null, ''], ['soft:ORIGIN', '오리진']];
    if (this.screen === 'OFS') return [['soft:WEAR', '마모'], ['soft:GEOM', '형상'], ['soft:WORK', '워크좌표계'], ['soft:CINP', 'C 입력'], ['soft:PINP', '+입력']];
    return [['soft:PRG', '프로그램'], [null, ''], [null, ''], [null, ''], [null, '']];
  }

  // ---------- 메시지·사건
  say(kind, text) { this.msgs.push({ kind, text }); }
  crash(text) {
    this.alarm = { text }; this.sp = { dir: 0, s: 0 }; this.cutting = false;
    this.ev.push({ type: 'crash', text });
    this.say('alarm', text + ' — RESET 을 누르고, 필요하면 [이 단계 처음부터]로 되돌리세요.');
  }
  blocked() {
    if (this.estop) { this.say('warn', '비상 정지 중입니다. 비상 정지 버튼을 다시 눌러 풀고 RESET 을 누르세요.'); return true; }
    if (this.alarm) { this.say('warn', '알람 상태입니다. MDI 키의 RESET 을 누르세요.'); return true; }
    return false;
  }

  /** 모든 조작은 여기로: id = 'mode:MDI', 'key:S', 'soft:REL', 'sp:CW', 'tool', 'cycle', 'estop', 'hnd:axis:Z', 'hnd:mult:10', 'hnd:turn', 'flip', 'measure' */
  act(id, arg) {
    this.msgs = []; this.chips = 0;
    const [k, a, b] = id.split(':');
    if (k === 'estop') return this.toggleEstop();
    if (k === 'key') return this.key(a);
    if (k === 'soft') return this.soft(a);
    if (k === 'hnd') {
      if (a === 'axis') { this.hnd.axis = b; this.ev.push({ type: 'hnd', axis: b }); return; }
      if (a === 'mult') { this.hnd.mult = +b; this.ev.push({ type: 'hnd', mult: +b }); return; }
      if (a === 'turn') return this.turn(arg | 0);
    }
    if (k === 'mode') { this.mode = a; this.ev.push({ type: 'mode', mode: a }); if (a === 'JOG' || a === 'REF') this.say('info', '이 연습에서는 핸들(HANDLE) 모드로 공구를 움직입니다.'); return; }
    if (this.blocked()) return;
    if (k === 'sp') return this.spindleBtn(a);
    if (k === 'tool') return this.indexNext();
    if (k === 'cycle') return this.cycleStart();
    if (k === 'flip') return this.flip();
    if (k === 'measure') return this.measure();
  }

  toggleEstop() {
    this.estop = !this.estop;
    if (this.estop) {
      this.alarm = { text: '비상 정지' }; this.sp = { dir: 0, s: 0 }; this.cutting = false;
      this.ev.push({ type: 'estop' });
      this.say('alarm', '비상 정지! 모든 동작이 멈췄습니다. 다시 누르면 풀리고, RESET 으로 알람을 지웁니다.');
    } else this.say('info', '비상 정지를 풀었습니다. RESET 을 누르세요.');
  }

  // ---------- MDI 키
  key(a) {
    if (a === 'RESET') {
      if (this.estop) return this.say('warn', '비상 정지 버튼을 먼저 풀어 주세요.');
      const had = !!this.alarm;
      this.alarm = null; this.mdi = []; this.cutting = false;
      this.ev.push({ type: 'reset' });
      return this.say('info', had ? '알람을 지웠습니다.' : 'RESET');
    }
    if (a === 'POS' || a === 'PROG' || a === 'OFS') { this.screen = a; this.ev.push({ type: 'screen', screen: a }); return; }
    if (a === 'CAN') { this.buf = this.buf.slice(0, -1); return; }
    if (a === 'UP' || a === 'DOWN') {
      if (this.screen === 'OFS' && this.ofsTab !== 'WORK') this.ofsCur = Math.min(8, Math.max(1, this.ofsCur + (a === 'UP' ? -1 : 1)));
      return;
    }
    if (a === 'INPUT') return this.input();
    const ch = a === 'EOB' ? ';' : a;
    if (ch.length === 1 && this.buf.length < 24) this.buf += ch;
  }

  input() {
    const b = this.buf;
    if (this.screen === 'PROG') {
      if (this.mode !== 'MDI') return this.say('warn', 'MDI 모드에서 입력할 수 있습니다. 먼저 [MDI] 모드를 누르세요.');
      if (!b) return this.say('warn', '입력할 내용이 없습니다. 키로 먼저 쓰세요 (예: S1000 M03;).');
      const words = b.replace(/;/g, '').match(/[A-Z][-+]?[\d.]*/g) || [];
      const block = words.join(' ') + ';';
      this.mdi.push(block); this.buf = '';
      this.ev.push({ type: 'mdiInput', text: block });
      return;
    }
    if (this.screen === 'OFS') {
      const m = b.match(/^([XZUW])(-?\d*\.?\d*)$/);
      if (!m || m[2] === '' || m[2] === '-' || m[2] === '.') return this.say('warn', this.ofsTab === 'WORK' ? '측정값을 축과 함께 쓰세요 (예: X49.74 또는 Z0).' : '축과 값을 함께 쓰세요 (예: X1.234). 상대 좌표를 넣을 때는 X(또는 Z)만 쓰고 [C 입력].');
      const ax = m[1] === 'U' ? 'X' : m[1] === 'W' ? 'Z' : m[1], um = Math.round(parseFloat(m[2]) * 1000);
      if (this.ofsTab === 'WORK') {
        if (ax === 'X') this.shift.x = this.machX() - um; else this.shift.z = this.machZ() - um;
        this.buf = '';
        this.ev.push({ type: 'work', axis: ax, value: um / 1000, u: this.relU(), w: this.relW() });
        return this.say('info', `워크 시프트 ${ax}: 지금 공구 위치를 ${ax}${fmt3(um)} 로 맞췄습니다.`);
      }
      const tb = this.ofsTab === 'GEOM' ? this.geom : this.wear;
      tb[this.ofsCur][ax.toLowerCase()] = um; this.buf = '';
      this.ev.push({ type: 'ofsInput', tab: this.ofsTab, row: this.ofsCur, axis: ax, value: um });
      return;
    }
    this.say('warn', '이 화면에서는 INPUT 을 쓰지 않습니다.');
  }

  soft(a) {
    if (this.screen === 'POS') {
      if (a === 'ABS' || a === 'REL' || a === 'ALL') { this.posTab = a; this.ev.push({ type: 'posTab', tab: a }); return; }
      if (a === 'ORIGIN') {
        if (this.posTab === 'ABS') return this.say('warn', '오리진은 [상대] 좌표 화면에서 합니다.');
        const ax = this.buf;
        if (ax !== 'U' && ax !== 'W') return this.say('warn', '먼저 축 키 U 또는 W 를 누른 뒤 [오리진] 을 누르세요.');
        const before = ax === 'U' ? this.relU() : this.relW();
        if (ax === 'U') this.rel.x0 = this.mx; else this.rel.z0 = this.mz;
        this.buf = '';
        const c = this.cutOD();
        this.ev.push({ type: 'origin', axis: ax, before, mx: this.mx, mz: this.mz, tool: this.tool, face: this.face(), tip: this.tip(), cut: c });
        return this.say('info', `상대 좌표 ${ax} 를 0 으로 맞췄습니다.`);
      }
      return;
    }
    if (this.screen === 'OFS') {
      if (a === 'WEAR' || a === 'GEOM' || a === 'WORK') { this.ofsTab = a; this.ev.push({ type: 'ofsTab', tab: a }); return; }
      if (a === 'CINP' || a === 'PINP') {
        if (this.ofsTab === 'WORK') return this.say('warn', '워크좌표계 화면에서는 측정값을 쓰고 INPUT 을 누릅니다.');
        const tb = this.ofsTab === 'GEOM' ? this.geom : this.wear;
        if (a === 'CINP') {
          const ax = { X: 'X', U: 'X', Z: 'Z', W: 'Z' }[this.buf];
          if (!ax) return this.say('warn', '먼저 축 키 X 또는 Z 를 누른 뒤 [C 입력] 을 누르세요.');
          const v = ax === 'X' ? this.relU() : this.relW();
          tb[this.ofsCur][ax.toLowerCase()] = v; this.buf = '';
          this.ev.push({ type: 'cinput', tab: this.ofsTab, row: this.ofsCur, axis: ax, value: v, tool: this.tool });
          return this.say('info', `${this.ofsTab === 'GEOM' ? '형상' : '마모'} ${String(this.ofsCur).padStart(3, '0')} ${ax} 에 상대 좌표 ${ax === 'X' ? 'U' : 'W'} ${fmt3(v)} 를 넣었습니다.`);
        }
        const m = this.buf.match(/^([XZ])(-?\d*\.?\d*)$/);
        if (!m || !m[2]) return this.say('warn', '더할 값을 축과 함께 쓰세요 (예: X0.02).');
        tb[this.ofsCur][m[1].toLowerCase()] += Math.round(parseFloat(m[2]) * 1000); this.buf = '';
        this.ev.push({ type: 'ofsInput', tab: this.ofsTab, row: this.ofsCur, axis: m[1], add: true });
      }
    }
  }

  // ---------- 주축·공구·운전
  spindleBtn(a) {
    if (a === 'STOP') { if (this.sp.dir) this.ev.push({ type: 'spindle', dir: 0 }); this.sp = { dir: 0, s: 0 }; this.cutting = false; return; }
    if (this.mode !== 'HND' && this.mode !== 'JOG') return this.say('warn', '주축 버튼은 수동 모드(핸들·조그)에서 씁니다. MDI 에서는 M03 으로 돌립니다.');
    if (!this.sCmd) return this.say('warn', '회전수(S)가 정해지지 않았습니다. 먼저 MDI 에서 S1000 M03 을 실행하세요.');
    const dir = a === 'CW' ? 1 : -1;
    this.sp = { dir, s: this.sCmd };
    this.ev.push({ type: 'spindle', dir, s: this.sCmd });
    if (dir < 0) this.say('warn', '역회전(CCW)입니다. 이 공구들은 정회전(CW)으로 깎습니다.');
  }
  indexTo(t) {
    if (!this.clearAll(2)) return this.say('warn', '공구대가 돌면 다른 공구가 공작물에 부딪힐 수 있어요. 먼저 X·Z 를 + 쪽으로 충분히 빼세요.'), false;
    const n = ((t - this.tool) % 8 + 8) % 8;
    this.turret += n; this.tool = t; this.cutting = false;
    this.ev.push({ type: 'tool', t });
    this.say('info', TOOL_INFO[t] ? `T${String(t).padStart(2, '0')} ${TOOL_INFO[t].name}` : `${t}번 자리는 비어 있습니다 (공구 없음).`);
    return true;
  }
  indexNext() {
    if (this.mode !== 'HND' && this.mode !== 'JOG') return this.say('warn', '공구 교환 버튼은 수동 모드(핸들·조그)에서 씁니다.');
    this.indexTo(this.tool % 8 + 1);
  }
  cycleStart() {
    if (this.mode === 'MEM') return this.say('warn', '자동 운전할 프로그램이 없습니다. 이 단계는 MDI 모드에서 합니다.');
    if (this.mode !== 'MDI') return this.say('warn', '사이클 스타트는 MDI(또는 자동) 모드에서 프로그램을 실행합니다.');
    const txt = this.mdi.join('');
    if (!txt) return this.say('warn', 'MDI 프로그램이 비어 있습니다. 쓰고 INPUT 으로 넣은 뒤 누르세요.');
    const words = txt.replace(/[;\s]/g, '').match(/[A-Z][-+]?[\d.]*/g) || [];
    const other = [];
    let s = null, t = null; const ms = [];
    for (const w of words) {
      const L = w[0], v = parseFloat(w.slice(1));
      if (L === 'S') s = v; else if (L === 'M') ms.push(v); else if (L === 'T') t = v; else if (L !== 'O' && L !== 'N') other.push(w);
    }
    if (s != null) this.sCmd = Math.round(s);
    if (t != null && !this.indexTo(t >= 100 ? Math.floor(t / 100) : t)) { this.mdi = []; return; }
    for (const v of ms) {
      if (v === 3 || v === 4) {
        if (!this.sCmd) { this.say('warn', '회전수 S 가 없습니다 (예: S1000 M03;).'); continue; }
        this.sp = { dir: v === 3 ? 1 : -1, s: this.sCmd };
        this.ev.push({ type: 'spindle', dir: this.sp.dir, s: this.sCmd });
      } else if (v === 5) { this.sp = { dir: 0, s: 0 }; this.ev.push({ type: 'spindle', dir: 0 }); }
    }
    if (other.length) this.say('info', `${other.join(' ')} — 이 연습에서는 S·M·T 지령만 실행합니다.`);
    this.mdi = [];
    this.ev.push({ type: 'cycle', text: txt });
    this.say('info', this.sp.dir ? `실행 완료: 주축 ${this.sp.s} rpm ${this.sp.dir > 0 ? '정회전(CW)' : '역회전(CCW)'}` : '실행 완료');
  }

  // ---------- 핸들 이동 (클릭 수 ±n, 1클릭 = 배율 µm, X 는 지름)
  turn(clicks) {
    if (!clicks) return;
    if (this.blocked()) return;
    if (this.mode !== 'HND') return this.say('warn', '핸들은 HANDLE(핸들) 모드에서만 움직입니다.');
    const ax = this.hnd.axis, mult = this.hnd.mult, total = clicks * mult, dir = Math.sign(total);
    const sub = Math.min(mult, 10), T = TOOL_INFO[this.tool];
    let moved = 0, warnDeep = false;
    while (moved !== total) {
      const inc = dir * Math.min(sub, Math.abs(total - moved));
      const nx = this.mx + (ax === 'X' ? inc : 0), nz = this.mz + (ax === 'Z' ? inc : 0);
      if (nx < LIM.x0 || nx > LIM.x1 || nz > LIM.z1) { this.say('warn', '이동 한계입니다.'); break; }
      const p = this.tipOf(this.tool, nx, nz);
      if (p) {
        if (p.z + capLeft(p.kind) < this.zc + 0.5 && p.r < CHUCK_R) { this.crash('공구가 척(조)에 부딪혔습니다!'); break; }
        const res = clip(this.prof, p.z, p.r, T.kind);
        if (res.area > AREA_EPS) {
          if (!this.sp.dir) { this.crash('주축이 멈춘 상태에서 공구가 공작물에 닿았습니다 (충돌)!'); break; }
          if (!this.cutting) {
            this.contact0 = { mx: nx, mz: nz };
            this.ev.push({ type: 'touch', axis: ax, dir, mult, tool: this.tool, mx: nx, mz: nz, z: p.z, r: p.r, face: this.face(), onCut: ax === 'X' && this.overCut(this.tool) });
            // 면 전체로 닿는 터치(맞닿는 폭 1 mm 넘음)만 경고. 미리 정한 깊이(−0.3)로 모서리부터 깎아 들어가는 것은 괜찮다
            if (mult >= 100 && (ax === 'X' ? res.z1 - res.z0 : res.depth) > 1.0) this.say('warn', '×100 으로 닿았어요. 닿기 직전에는 ×10 → ×1 로 줄여서 살짝 터치하세요.');
          }
          const travel = Math.abs(ax === 'X' ? nx - this.contact0.mx : nz - this.contact0.mz) / 1000;
          if (travel > 0.05 && (ax === 'X' ? res.z1 - res.z0 : res.depth) > 1.0) warnDeep = true;
          this.prof = res.prof; this.cutting = true; this.chips++;
        } else this.cutting = false;
      }
      this.mx = nx; this.mz = nz; moved += inc;
    }
    if (warnDeep) this.say('warn', '한 번에 너무 깊이 깎고 있어요 (절입 1 mm 넘음). 매뉴얼은 0.3 mm 씩입니다.');
    this.ev.push({ type: 'move', axis: ax });
  }

  /** 지금 공구를 axis 의 − 방향으로 움직일 때 처음 닿기까지 거리 (µm). 없으면 null */
  gap(axis) {
    const T = TOOL_INFO[this.tool];
    if (!T) return null;
    const hit = (d) => {
      const p = this.tipOf(this.tool, this.mx - (axis === 'X' ? d : 0), this.mz - (axis === 'Z' ? d : 0));
      return clip(this.prof, p.z, p.r, T.kind).area > AREA_EPS;
    };
    if (hit(0)) return 0;
    let lo = 0, hi = null;
    for (let d = 1000; d <= 120000; d += 1000) { if (hit(d)) { hi = d; break; } lo = d; }
    if (hi == null) return null;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (hit(mid)) hi = mid; else lo = mid; }
    return hi;
  }

  // ---------- 척·측정
  flip() {
    if (this.sp.dir) return this.say('warn', '주축이 도는 중에는 척을 열 수 없습니다. 먼저 [정지].');
    if (!this.clearAll(5)) return this.say('warn', '공구가 공작물과 가깝습니다. Z 를 + 쪽으로 충분히(5 mm 이상) 빼고 뒤집으세요.');
    const zr = this.face(), zl = this.prof[0].a, base = this.zc - this.grip;
    this.prof = tidy(this.prof.slice().reverse().map((p) => ({ a: base + (zr - p.b), b: base + (zr - p.a), ra: p.rb, rb: p.ra, m: p.m })));
    this.L = zr - zl;
    this.side = this.side === 1 ? 2 : 1; this.cutting = false;
    this.ev.push({ type: 'flip', side: this.side });
    this.say('info', `공작물을 뒤집어 물렸습니다 (물림 ${this.grip} mm). 이제 반대쪽 끝면을 깎습니다.`);
  }
  measure() {
    if (this.sp.dir) return this.say('warn', '측정은 주축을 멈춘 뒤에 합니다 (안전 수칙: 회전 중 손 금지).');
    if (!this.clearOf(this.tool, 1)) return this.say('warn', '공구가 끝면에 붙어 있어 캘리퍼스를 댈 수 없어요. Z 를 + 쪽으로 조금 빼세요.');
    const c = this.cutOD();
    const r = c && c.len >= 2 ? c.r : this.rAt(this.face() - 1);
    const value = Math.round(r * 200) / 100;
    this.measured = { value, machined: !!(c && c.len >= 2), z: c && c.len >= 2 ? Math.max(c.z0, this.face() - 4) + Math.min(2, c.len / 2) : this.face() - 3, r };
    this.ev.push({ type: 'measure', value, machined: this.measured.machined });
    this.say('info', `캘리퍼스 측정: φ${value.toFixed(2)}${this.measured.machined ? ' (깎은 외경)' : ' (깎지 않은 소재)'}`);
  }
}
