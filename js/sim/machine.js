// 소재(반지름 격자) + 이동 실행기(재료 제거, 충돌·안전 검사)
// 소재는 부품 좌표 x(도면 기준, 머리쪽 끝 0)에서 반지름 r(x) 배열로 표현 (외경 가공 전용)
import { TOOLS, MACHINE_MAX_RPM } from '../nc/interp.js';

export const RAPID_MM_MIN = 10000;
const JAW_H = 12;          // 조(jaw) 높이
const BODY_R = 90;         // 척 몸체 반지름

export class Material {
  constructor(src) {
    this.x0 = -15;
    this.dx = 0.01;
    this.n = 14001;
    this.r = src ? Float32Array.from(src.r) : new Float32Array(this.n);
  }
  clone() { return new Material(this); }
  idx(x) { return (x - this.x0) / this.dx; }
  xAt(i) { return this.x0 + i * this.dx; }
  setStock(xa, xb, rad) {
    const a = Math.max(0, Math.ceil(this.idx(xa) - 1e-6)), b = Math.min(this.n - 1, Math.floor(this.idx(xb) + 1e-6));
    for (let i = a; i <= b; i++) this.r[i] = rad;
  }
  extent() {
    let lo = -1, hi = -1;
    for (let i = 0; i < this.n; i++) if (this.r[i] > 1e-6) { if (lo < 0) lo = i; hi = i; }
    return lo < 0 ? null : { lo, hi, xlo: this.xAt(lo), xhi: this.xAt(hi) };
  }
  radiusAt(x) {
    const i = Math.round(this.idx(x));
    return i >= 0 && i < this.n ? this.r[i] : 0;
  }
}

export function frameOf(side, L) {
  return side === 'A'
    ? { side, L, zToX: (z) => z + L, xToZ: (x) => x - L, chuckLow: true }
    : { side, L, zToX: (z) => -z, xToZ: (x) => -x, chuckLow: false };
}

export function chuckOf(mat, fr, grip) {
  const ext = mat.extent();
  if (!ext) return null;
  let xa, xb;
  if (fr.chuckLow) { xa = ext.xlo; xb = ext.xlo + grip; } else { xa = ext.xhi - grip; xb = ext.xhi; }
  let rc = 0;
  for (let i = Math.round(mat.idx(xa)); i <= Math.round(mat.idx(xb)); i++) rc = Math.max(rc, mat.r[i] || 0);
  const z1 = fr.xToZ(xa), z2 = fr.xToZ(xb);
  return { xa, xb, zFar: Math.min(z1, z2), zNear: Math.max(z1, z2), rc };
}

// 이동 위치 (분율 f)
export function movePoint(m, f) {
  if (m.k === 'G02' || m.k === 'G03') {
    const { a0, d, cr } = arcParam(m);
    const a = a0 + d * f;
    return { x: 2 * (cr + m.R * Math.sin(a)), z: m.c.z + m.R * Math.cos(a) };
  }
  return { x: m.a.x + (m.b.x - m.a.x) * f, z: m.a.z + (m.b.z - m.a.z) * f };
}

export function arcParam(m) {
  if (m._arc) return m._arc;
  const cr = m.c.x / 2;
  const a0 = Math.atan2(m.a.x / 2 - cr, m.a.z - m.c.z);
  const a1 = Math.atan2(m.b.x / 2 - cr, m.b.z - m.c.z);
  let d = a1 - a0;
  if (m.cw) { while (d > 1e-12) d -= 2 * Math.PI; } else { while (d < -1e-12) d += 2 * Math.PI; }
  m._arc = { a0, d, cr };
  return m._arc;
}

export function moveLength(m) {
  if (m.k === 'G02' || m.k === 'G03') return Math.abs(arcParam(m).d) * m.R;
  return Math.hypot(m.b.z - m.a.z, (m.b.x - m.a.x) / 2);
}

export function rpmOf(s, dia) {
  if (!s.sp) return 0;
  let rpm = s.css ? (1000 * s.S) / (Math.PI * Math.max(dia, 1)) : s.S;
  if (s.maxS) rpm = Math.min(rpm, s.maxS);
  return Math.min(rpm, MACHINE_MAX_RPM);
}

export function moveTime(m) {
  if (m.k === 'DWELL') return m.sec || 0;
  if (m.k === 'STOP') return 0;
  const len = moveLength(m);
  if (m.k === 'G00') return (len / RAPID_MM_MIN) * 60;
  const dia = Math.abs(m.a.x + m.b.x) / 2;
  let rpm = rpmOf(m.s, dia);
  if (!(rpm > 0)) rpm = 300;
  const f = m.k === 'THR' ? m.lead * rpm : m.s.feedRev ? m.s.F * rpm : m.s.F;
  return f > 0 ? (len / f) * 60 : 0;
}

export class Executor {
  constructor(mat, fr, grip, moves, opts = {}) {
    this.m = mat;
    this.fr = fr;
    this.moves = moves;
    this.grip = grip;
    this.chuck = chuckOf(mat, fr, grip);
    this.threads = opts.threads ? opts.threads.map((t) => ({ ...t })) : [];
    this.warns = [];
    this.warned = new Set();
    this.check = opts.check !== false;
  }
  warn(m, key, text) {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.warns.push({ level: 'warn', line: m.line, text });
  }
  // 이동 i 를 분율 f0→f1 만큼 실행. 충돌하면 {alarm} 반환
  advance(i, f0, f1) {
    const m = this.moves[i];
    if (m.k === 'DWELL' || m.k === 'STOP' || f1 <= f0) return null;
    const len = moveLength(m) * (f1 - f0);
    const n = Math.max(1, Math.ceil(len / 0.05));
    let prev = movePoint(m, f0);
    const tool = TOOLS[m.s.tool] || { type: 'turn' };
    for (let j = 1; j <= n; j++) {
      const f = f0 + (f1 - f0) * j / n;
      const p = movePoint(m, f);
      const res = this.applyStep(m, tool, prev, p);
      if (res) return { ...res, frac: f };
      prev = p;
    }
    return null;
  }
  applyStep(m, tool, p0, p1) {
    const fr = this.fr, mat = this.m;
    const r0 = p0.x / 2, r1 = p1.x / 2;
    // 척 충돌
    if (this.check && this.chuck) {
      const ch = this.chuck;
      const w = tool.type === 'groove' ? tool.width : 0;
      for (const [z, r] of [[p0.z, r0], [p1.z, r1]]) {
        const zl = z, zh = z + w;
        if (zh >= ch.zFar - 1e-6 && zl <= ch.zNear + 1e-6 && r < ch.rc + JAW_H) {
          return { alarm: '척(조)과 충돌했습니다. 물림 길이 또는 가공 위치를 확인하세요.' };
        }
        if (zl < ch.zFar - 1e-6 && r < BODY_R) return { alarm: '척 몸체와 충돌했습니다.' };
      }
    }
    if (m.k === 'THR') {
      if (tool.type !== 'thread') this.warn(m, 'thrtool', '나사 가공은 나사 바이트(T07)로 하세요.');
      if (this.check && !m.s.sp) return { alarm: '주축이 정지한 상태에서 나사 가공을 했습니다. (M03 확인)' };
      const xa = fr.zToX(p0.z), xb = fr.zToX(p1.z);
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
      const rt = Math.min(r0, r1);
      // 소재가 있는 곳만 나사 구간으로 기록
      const ia = Math.round(mat.idx(lo)), ib = Math.round(mat.idx(hi));
      let any = false;
      for (let i = ia; i <= ib; i++) if (mat.r[i] > rt + 1e-6) { any = true; break; }
      if (!any) return null;
      let z = this.threads.find((t) => Math.abs(t.lead - m.lead) < 1e-9 && t.lo <= hi + 0.5 && t.hi >= lo - 0.5);
      if (!z) { z = { lo, hi, lead: m.lead, rMin: rt }; this.threads.push(z); }
      else { z.lo = Math.min(z.lo, lo); z.hi = Math.max(z.hi, hi); z.rMin = Math.min(z.rMin, rt); }
      return null;
    }
    const xa = fr.zToX(p0.z), xb = fr.zToX(p1.z);
    // G76 나사 끝에서 빠지는 이동: 그 자리가 나사 바깥지름 이하(방금 깎은 나사 홈, 나사 골보다 얕은 도피 홈)면
    // 공구가 자기 나사 홈을 따라 빠지는 것이므로 충돌 아님. 바깥지름보다 큰 곳(단차·어깨)은 아래에서 충돌 처리.
    if (m.thrMajor && tool.type === 'thread' && Math.abs(xb - xa) < 1e-7) {
      const i = Math.round(mat.idx(xa));
      if (i < 0 || i >= mat.n || mat.r[i] <= m.thrMajor / 2 + 0.02) return null;
    }
    let depth = 0;
    let deepCols = 0;
    let brkCols = 0;
    let through = null;
    const cut = (i, rt) => {
      if (i < 0 || i >= mat.n) return;
      const old = mat.r[i];
      const nr = Math.max(rt, 0);
      if (old > nr + 1e-7) {
        if (old - nr > depth) depth = old - nr;
        if (old - nr > 5) deepCols++;
        if (old - nr > 10) brkCols++;
        mat.r[i] = nr;
        if (nr <= 0 && through == null) through = i;
      }
    };
    if (tool.type === 'groove') {
      const w = tool.width;
      const rt = Math.min(r0, r1);
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
      // 홈 바이트: 기준 = 척 쪽 날. 공구 폭은 +Z 쪽(끝면 쪽)으로 펼쳐짐
      const wl = fr.side === 'A' ? lo : lo - w;
      const wh = fr.side === 'A' ? hi + w : hi;
      // 기울어진 이동은 두 끝 중 높은 쪽 반지름을 사용(보수적으로 덜 깎음)
      const rr = Math.abs(r1 - r0) < 1e-9 ? rt : Math.max(r0, r1);
      const ia = Math.ceil(mat.idx(wl) - 1e-6), ib = Math.floor(mat.idx(wh) + 1e-6);
      if (Math.abs(r1 - r0) > 1e-9 && Math.abs(xb - xa) < 1e-9) {
        for (let i = ia; i <= ib; i++) cut(i, rt);
      } else {
        for (let i = ia; i <= ib; i++) cut(i, rr);
      }
      if (this.check && depth > 0.05 && Math.abs(xb - xa) > 0.02) this.warn(m, 'groovelat', '홈 바이트로 옆(Z) 방향 절삭을 했습니다. 홈 바이트는 X 방향으로 절입하세요.');
    } else {
      const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
      if (hi - lo < 1e-7) {
        // 순수 X 방향 이동(단면·단차): 가장 가까운 칸
        cut(Math.round(mat.idx(xa)), Math.min(r0, r1));
      } else {
        // 칸 중심이 이동 구간 안에 있을 때만 보간 (가파른 원호 끝에서 과삭 방지)
        const ia = Math.ceil(mat.idx(lo) - 1e-6), ib = Math.floor(mat.idx(hi) + 1e-6);
        for (let i = ia; i <= ib; i++) {
          const x = mat.xAt(i);
          const t = (x - xa) / (xb - xa);
          cut(i, r0 + (r1 - r0) * t);
        }
      }
      if (this.check && tool.type === 'thread' && depth > 0.01) return { alarm: '나사 바이트가 공작물에 부딪혔습니다(나사 가공 이외의 절삭). 나사 끝의 도피 홈, 나사 시작·끝 Z 위치, 접근 경로를 확인하세요.' };
      if (this.check && depth > 0.05 && p1.z > p0.z + 0.02 && Math.abs(r1 - r0) < (p1.z - p0.z)) {
        this.warn(m, 'backcut', '+Z 방향(끝면 쪽)으로 이송하며 절삭했습니다. 외경 바이트는 척 쪽(-Z)으로 가공하는 것이 원칙입니다.');
      }
    }
    if (this.check && depth > 0.02 && m.k === 'G00') return { alarm: '급속이송(G00) 중 공작물과 충돌했습니다. 절삭 이동은 G01 로 하세요.' };
    if (this.check && depth > 0.002 && !m.s.sp) return { alarm: '주축이 정지한 상태에서 절삭했습니다. (M03 확인)' };
    // 절입 깊이 경고: Z 방향 이송으로 반경 5mm 넘게 1mm 이상 계속 깎을 때 (단면·홈·정삭 여유 면 제외)
    const zDom = Math.abs(p1.z - p0.z) > Math.abs(r1 - r0) + 1e-9;
    if (zDom && tool.type === 'turn' && m.k !== 'G00') {
      if (this._deepMove !== m) { this._deepMove = m; this._deepLen = 0; this._brkLen = 0; }
      this._deepLen += deepCols * mat.dx;
      this._brkLen += brkCols * mat.dx;
      if (this.check && this._brkLen > 1) return { alarm: `절입 깊이(반경 ${depth.toFixed(1)}mm)가 너무 커서 공구가 파손되었습니다. 좌표의 소수점과 절입량을 확인하세요.` };
      if (this.check && this._deepLen > 1) this.warn(m, 'deep', `한 번에 반경 ${depth.toFixed(1)}mm 넘게 깊이 절삭했습니다. 절입량을 줄이세요 (보통 1~2mm).`);
    }
    if (through != null) this.detach(through);
    return null;
  }
  detach(i) {
    const r = this.m.r;
    if (this.fr.chuckLow) { for (let k = i; k < this.m.n; k++) r[k] = 0; }
    else { for (let k = i; k >= 0; k--) r[k] = 0; }
  }
}

// 전체 실행 (애니메이션 없이) → 최종 소재, 알람 위치
export function runAll(mat, fr, grip, moves) {
  const ex = new Executor(mat, fr, grip, moves);
  for (let i = 0; i < moves.length; i++) {
    const res = ex.advance(i, 0, 1);
    if (res) return { ex, alarm: { move: i, frac: res.frac, line: moves[i].line, text: res.alarm } };
  }
  return { ex, alarm: null };
}
