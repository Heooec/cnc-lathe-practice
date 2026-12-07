// FANUC 0i-TF(선반) 명령 해석기 — 학습용 부분 구현
// 결과: 이동 목록(moves) + 메시지(알람/경고)
// 좌표: x = 지름값(X), z = Z.  공작물 좌표계(공구보정 방식): Z0 = 가공 끝면 중심
import { word, words } from './parser.js';

export const HOME = { x: 200, z: 150 };          // G28 원점(참고점) 위치 가정
export const TOOLS = {
  1: { name: '외경 황삭 바이트', type: 'turn' },
  3: { name: '외경 정삭 바이트', type: 'turn' },
  5: { name: '홈 바이트 (폭 3mm)', type: 'groove', width: 3 },
  7: { name: '나사 바이트 (60°)', type: 'thread' },
};
export const MACHINE_MAX_RPM = 4000;

const KNOWN_G = new Set([0, 1, 2, 3, 4, 18, 20, 21, 28, 30, 32, 40, 41, 42, 50, 54, 55, 56, 57, 58, 59,
  70, 71, 72, 73, 74, 75, 76, 90, 92, 94, 96, 97, 98, 99]);
const MOTION_G = new Set([0, 1, 2, 3, 32, 90, 92, 94]);
const MAX_MOVES = 200000;

class Alarm extends Error {
  constructor(line, text) { super(text); this.line = line; }
}

export function interpret(parsed) {
  const blocks = parsed.blocks;
  const msgs = [...parsed.messages];
  const moves = [];
  const labels = new Map();
  blocks.forEach((b, i) => { if (b.N != null && !labels.has(b.N)) labels.set(b.N, i); });
  const warned = new Set();
  const warn = (line, text, key) => {
    const k = key || line + ':' + text;
    if (warned.has(k)) return;
    warned.add(k);
    msgs.push({ level: 'warn', line, text });
  };
  const info = (line, text, key) => {
    const k = key || line + ':' + text;
    if (warned.has(k)) return;
    warned.add(k);
    msgs.push({ level: 'info', line, text });
  };

  const st = {
    x: HOME.x, z: HOME.z, sx: 0, sz: 0,
    mot: 0, feedRev: true, F: 0, css: false, S: 0, maxS: null,
    sp: 0, cool: false, tool: 0, ofs: 0,
    g71: null, g75: null, g76: null, cyc: null, ended: false, inG70: false,
  };

  const snap = () => ({ sp: st.sp, css: st.css, S: st.S, maxS: st.maxS, F: st.F, feedRev: st.feedRev,
    tool: st.tool, ofs: st.ofs, cool: st.cool });

  const push = (m) => {
    if (moves.length >= MAX_MOVES) throw new Alarm(m.line, '이동 블록이 너무 많습니다. 절입량(U, P, Q) 값과 소수점을 확인하세요.');
    moves.push(m);
  };
  const rapid = (line, x, z, cyc) => {
    if (Math.abs(x - st.x) < 1e-9 && Math.abs(z - st.z) < 1e-9) return;
    push({ k: 'G00', a: { x: st.x, z: st.z }, b: { x, z }, line, cyc, s: snap() });
    st.x = x; st.z = z;
  };
  const feed = (line, x, z, cyc, kind = 'G01') => {
    if (!(st.F > 0)) throw new Alarm(line, '이송속도(F)가 지정되지 않았습니다. 예: F0.2');
    if (Math.abs(x - st.x) < 1e-9 && Math.abs(z - st.z) < 1e-9) return;
    push({ k: kind, a: { x: st.x, z: st.z }, b: { x, z }, line, cyc, s: snap() });
    st.x = x; st.z = z;
  };
  const thread = (line, x, z, lead, cyc) => {
    if (!(lead > 0)) throw new Alarm(line, '나사 리드(F)가 지정되지 않았습니다.');
    push({ k: 'THR', a: { x: st.x, z: st.z }, b: { x, z }, lead, line, cyc, s: { ...snap(), F: lead } });
    st.x = x; st.z = z;
  };

  // 길이 값: 소수점이 없으면 ㎛ (FANUC 기본)
  const len = (w, line) => {
    if (!w) return undefined;
    if (w.dot || w.v === 0) return w.v;
    warn(line, `${w.a}${w.raw} 에 소수점이 없어 ${w.v / 1000}mm 로 해석했습니다. (FANUC는 소수점이 없으면 ㎛ 단위) → ${w.a}${w.raw}. 로 쓰세요.`);
    return w.v / 1000;
  };

  const target = (b, base = st) => {
    const X = word(b, 'X'), U = word(b, 'U'), Z = word(b, 'Z'), W = word(b, 'W');
    if (X && U) throw new Alarm(b.line, 'X 와 U 를 한 블록에 같이 쓸 수 없습니다.');
    if (Z && W) throw new Alarm(b.line, 'Z 와 W 를 한 블록에 같이 쓸 수 없습니다.');
    let x = base.x, z = base.z;
    if (X) x = len(X, b.line) + st.sx; else if (U) x = base.x + len(U, b.line);
    if (Z) z = len(Z, b.line) + st.sz; else if (W) z = base.z + len(W, b.line);
    return { x, z, hasX: !!(X || U), hasZ: !!(Z || W) };
  };

  // 원호 중심 (x 지름, z) — G02 = (Z 오른쪽, X 위) 평면에서 시계방향
  const arcCenter = (b, a, e, cw) => {
    const Rw = word(b, 'R'), Iw = word(b, 'I'), Kw = word(b, 'K');
    const ar = a.x / 2, er = e.x / 2;
    if (Rw) {
      let R = len(Rw, b.line);
      const major = R < 0;
      R = Math.abs(R);
      const dz = e.z - a.z, dr = er - ar;
      const c = Math.hypot(dz, dr);
      if (c < 1e-9) throw new Alarm(b.line, '원호의 시작점과 끝점이 같습니다.');
      const h = c / 2;
      if (R < h - 0.01) throw new Alarm(b.line, `원호 반지름 R${R} 이 너무 작습니다 (시작점-끝점 거리 ${c.toFixed(3)}).`);
      const s = Math.sqrt(Math.max(0, R * R - h * h));
      const mz = (a.z + e.z) / 2, mr = (ar + er) / 2;
      const nz = -dr / c, nr = dz / c;          // 진행방향 왼쪽 법선
      let sign = cw ? -1 : 1;
      if (major) sign = -sign;
      return { z: mz + nz * s * sign, r: mr + nr * s * sign, R: Math.max(R, h) };
    }
    if (Iw || Kw) {
      const I = Iw ? len(Iw, b.line) : 0, K = Kw ? len(Kw, b.line) : 0;
      const cz = a.z + K, cr = ar + I;
      const R1 = Math.hypot(a.z - cz, ar - cr), R2 = Math.hypot(e.z - cz, er - cr);
      if (Math.abs(R1 - R2) > 0.02) throw new Alarm(b.line, `I, K 로 정한 중심에서 시작점·끝점까지 거리가 다릅니다 (${R1.toFixed(3)} / ${R2.toFixed(3)}).`);
      return { z: cz, r: cr, R: R1 };
    }
    throw new Alarm(b.line, '원호(G02/G03)에는 R 또는 I, K 가 필요합니다.');
  };

  const arcMove = (b, e, cw, line, cyc) => {
    if (!(st.F > 0)) throw new Alarm(line, '이송속도(F)가 지정되지 않았습니다. 예: F0.1');
    const a = { x: st.x, z: st.z };
    const c = arcCenter(b, a, e, cw);
    push({ k: cw ? 'G02' : 'G03', a, b: { x: e.x, z: e.z }, c: { x: c.r * 2, z: c.z }, R: c.R, cw, line, cyc, s: snap() });
    st.x = e.x; st.z = e.z;
  };

  // ---------------- 형상 추출 (G71 용, 실제 실행 없이 기하만)
  const shapeOf = (ns, nf, start, line) => {
    const segs = [];
    const pos = { x: start.x, z: start.z };
    let mot = st.mot === 1 || st.mot === 2 || st.mot === 3 ? st.mot : 0;
    for (let i = ns; i <= nf; i++) {
      const b = blocks[i];
      if (!b.words.length) continue;
      if (b.errors && b.errors.length) throw new Alarm(b.line, b.errors[0]);
      for (const g of words(b, 'G').map((w) => w.v)) {
        if ([0, 1, 2, 3].includes(g)) mot = g;
        else if (![40, 41, 42].includes(g)) throw new Alarm(b.line, `G71 형상 블록(P~Q) 안에는 G${g} 를 쓸 수 없습니다.`);
      }
      if (!['X', 'U', 'Z', 'W'].some((a) => word(b, a))) continue;
      const t = target(b, pos);
      if (mot === 2 || mot === 3) {
        const c = arcCenter(b, pos, t, mot === 2);
        segs.push({ k: 'A', a: { ...pos }, b: { x: t.x, z: t.z }, c: { x: c.r * 2, z: c.z }, R: c.R, cw: mot === 2, line: b.line });
      } else {
        segs.push({ k: 'L', a: { ...pos }, b: { x: t.x, z: t.z }, line: b.line, rapid: mot === 0 });
      }
      pos.x = t.x; pos.z = t.z;
    }
    if (!segs.length) throw new Alarm(line, 'G71 형상 블록(P~Q)에 이동 지령이 없습니다.');
    return segs;
  };

  const arcAngles = (s) => {
    const cr = s.c.x / 2;
    const a0 = Math.atan2(s.a.x / 2 - cr, s.a.z - s.c.z);
    const a1 = Math.atan2(s.b.x / 2 - cr, s.b.z - s.c.z);
    let d = a1 - a0;
    if (s.cw) { while (d > 1e-12) d -= 2 * Math.PI; } else { while (d < -1e-12) d += 2 * Math.PI; }
    return { a0, d, cr };
  };
  const segSample = (s, step = 0.02) => {
    if (s.k === 'L') {
      const n = Math.max(1, Math.ceil(Math.hypot(s.b.z - s.a.z, (s.b.x - s.a.x) / 2) / step));
      const pts = [];
      for (let j = 0; j <= n; j++) pts.push({ z: s.a.z + (s.b.z - s.a.z) * j / n, r: (s.a.x + (s.b.x - s.a.x) * j / n) / 2 });
      return pts;
    }
    const { a0, d, cr } = arcAngles(s);
    const n = Math.max(4, Math.ceil(Math.abs(d) * s.R / step));
    const pts = [];
    for (let j = 0; j <= n; j++) {
      const a = a0 + d * j / n;
      pts.push({ z: s.c.z + s.R * Math.cos(a), r: cr + s.R * Math.sin(a) });
    }
    return pts;
  };

  const doG71 = (b, idx) => {
    const P = word(b, 'P'), Q = word(b, 'Q');
    if (!P || !Q) throw new Alarm(b.line, 'G71 두 번째 블록에는 P(시작 N), Q(끝 N)가 필요합니다.');
    if (!st.g71) throw new Alarm(b.line, 'G71 첫 번째 블록(G71 U_ R_;)이 먼저 있어야 합니다.');
    const ns = labels.get(Math.round(P.v)), nf = labels.get(Math.round(Q.v));
    if (ns == null) throw new Alarm(b.line, `P${P.raw}: N${Math.round(P.v)} 블록이 없습니다.`);
    if (nf == null) throw new Alarm(b.line, `Q${Q.raw}: N${Math.round(Q.v)} 블록이 없습니다.`);
    if (nf < ns) throw new Alarm(b.line, 'Q 블록이 P 블록보다 앞에 있습니다.');
    const Uw = word(b, 'U'), Ww = word(b, 'W'), Fw = word(b, 'F'), Sw = word(b, 'S');
    const du = Uw ? len(Uw, b.line) : 0, dw = Ww ? len(Ww, b.line) : 0;
    if (Fw) st.F = Fw.v;
    if (Sw) st.S = Sw.v;
    if (!(st.F > 0)) throw new Alarm(b.line, 'G71 이송속도(F)가 없습니다.');
    const d = st.g71.U, e = st.g71.R;
    if (!(d > 0.05)) throw new Alarm(b.line, `G71 절입량 U${d} 가 너무 작습니다 (소수점 확인).`);
    if (d > 3) warn(b.line, `G71 절입량 U${d}mm(반경)는 큽니다. 보통 1~2mm.`);
    const start = { x: st.x, z: st.z };
    const segs = shapeOf(ns, nf, start, b.line);
    const nsBlk = blocks[ns];
    const typeII = !!(word(nsBlk, 'Z') || word(nsBlk, 'W'));
    if (!(word(nsBlk, 'X') || word(nsBlk, 'U'))) throw new Alarm(nsBlk.line, `N${nsBlk.N} 블록(G71 형상 첫 블록)에는 X(U)가 있어야 합니다.`);
    if (typeII && Math.abs(dw) > 1e-9) warn(b.line, `G71 Type II(오목·포켓 형상)에서 W${Ww.raw}(Z 방향 정삭 여유)를 주면 포켓의 한쪽 벽을 파고들 수 있습니다. W0. 으로 하세요.`);
    // 단조성 검사
    for (const s of segs) {
      const pts = segSample(s, 0.05);
      for (let j = 1; j < pts.length; j++) {
        if (pts[j].z > pts[j - 1].z + 1e-6) throw new Alarm(s.line, 'G71 형상이 Z 방향으로 되돌아갑니다 (형상은 척 쪽으로만 진행해야 함).');
      }
    }
    if (!typeII) {
      let prev = null;
      for (const s of segs.slice(1)) {
        for (const p of segSample(s, 0.05)) {
          // 허용 0.001 (최소 지령 단위): 반올림한 원호 끝점 때문에 생기는 아주 작은 오목(0.00001mm 정도)은 무시
          if (prev != null && p.r < prev - 1e-3) {
            throw new Alarm(s.line, 'G71 Type I 형상은 지름이 계속 커져야 합니다. 오목한 부분(원호·홈)이 있으면 Type II (첫 블록에 X와 Z(W0.)를 함께 지령)를 쓰세요.');
          }
          prev = p.r;
        }
      }
    }
    // 정삭 여유만큼 평행 이동한 형상
    const off = segs.map((s) => {
      const t = { ...s, a: { x: s.a.x + du, z: s.a.z + dw }, b: { x: s.b.x + du, z: s.b.z + dw } };
      if (s.c) t.c = { x: s.c.x + du, z: s.c.z + dw };
      return t;
    });
    // P(z): 형상 최소 반지름 (격자)
    const dz = 0.01;
    const zHi = start.z;
    let zLo = Infinity;
    for (const s of off) zLo = Math.min(zLo, s.a.z, s.b.z);
    const n = Math.max(2, Math.round((zHi - zLo) / dz) + 1);
    const Pz = new Float64Array(n).fill(Infinity);
    const zi = (z) => (zHi - z) / dz;
    for (const s of off) {
      const pts = segSample(s, 0.02);
      for (let j = 1; j < pts.length; j++) {
        const p0 = pts[j - 1], p1 = pts[j];
        const i0 = zi(p0.z), i1 = zi(p1.z);
        const lo = Math.max(0, Math.ceil(Math.min(i0, i1) - 1e-9)), hi = Math.min(n - 1, Math.floor(Math.max(i0, i1) + 1e-9));
        if (Math.abs(i1 - i0) < 1e-9) {
          const k = Math.round(i0);
          if (k >= 0 && k < n) Pz[k] = Math.min(Pz[k], p0.r, p1.r);
          continue;
        }
        for (let k = lo; k <= hi; k++) {
          const f = (k - i0) / (i1 - i0);
          Pz[k] = Math.min(Pz[k], p0.r + (p1.r - p0.r) * f);
        }
      }
    }
    for (let k = 0; k < n; k++) if (!isFinite(Pz[k])) Pz[k] = k > 0 ? Pz[k - 1] : 0;
    let Pmin = Infinity;
    for (let k = 0; k < n; k++) Pmin = Math.min(Pmin, Pz[k]);
    const rS = start.x / 2;
    const zOf = (k) => zHi - k * dz;
    const cross = (k0, k1, rk) => {   // P 가 rk 를 지나는 z (k0: P<rk, k1: P>=rk)
      const p0 = Pz[k0], p1 = Pz[k1];
      const f = p1 - p0 > 1e-12 ? (rk - p0) / (p1 - p0) : 0;
      return zOf(k0) - Math.min(1, Math.max(0, f)) * dz * Math.sign(k1 - k0);
    };
    const line = b.line;
    const Mz = (k, layer) => {           // layer 층까지 깎은 뒤 재료 상한
      const m = Math.min(layer, Math.ceil((rS - Pz[k]) / d - 1e-9) - 1);
      return rS - Math.max(0, m) * d;
    };
    let layer = 0;
    for (let kk = 1; ; kk++) {
      const rk = rS - kk * d;
      if (rk <= Pmin + 1e-6) break;
      // 구간 찾기
      const runs = [];
      let k = 0;
      while (k < n) {
        if (Pz[k] < rk - 1e-9) {
          const s0 = k;
          while (k < n && Pz[k] < rk - 1e-9) k++;
          runs.push([s0, k - 1]);
        } else k++;
      }
      const use = typeII ? runs : runs.filter((r) => r[0] === 0).slice(0, 1);
      if (!use.length) break;
      for (let ri = 0; ri < use.length; ri++) {
        const [k0, k1] = use[ri];
        const za = k0 === 0 ? zHi : cross(k0, k0 - 1, rk);
        const zb = k1 >= n - 1 ? zOf(n - 1) : cross(k1, k1 + 1, rk);
        if (k0 === 0) {
          if (Math.abs(st.z - zHi) > 1e-9) {
            let top = 0;
            for (let q = 0; q < n; q++) if (zOf(q) >= st.z - 1e-9) top = Math.max(top, Mz(q, layer));
            const rt = Math.max(top + e, st.x / 2);
            rapid(line, rt * 2, st.z, 'G71');
            rapid(line, rt * 2, zHi, 'G71');
          }
          rapid(line, rk * 2, zHi, 'G71');
        } else {
          // 포켓: 위로 피해서 이동
          const kFrom = Math.max(0, Math.min(n - 1, Math.round(zi(st.z))));
          let top = 0;
          for (let q = Math.min(kFrom, k0); q <= Math.max(kFrom, k0); q++) top = Math.max(top, Mz(q, layer));
          const rt = Math.max(top + e, st.x / 2);
          rapid(line, rt * 2, st.z, 'G71');
          rapid(line, rt * 2, za, 'G71');
          rapid(line, (Mz(k0, layer) + e) * 2, za, 'G71');
          feed(line, rk * 2, za, 'G71');
        }
        feed(line, rk * 2, zb, 'G71');
        feed(line, (rk + e) * 2, zb + e, 'G71');
      }
      layer = kk;
      if (!typeII) rapid(line, st.x, zHi, 'G71');
    }
    // 마지막 윤곽(정삭 여유 남김) 가공
    if (Math.abs(st.z - zHi) > 1e-9) {
      let top = 0;
      for (let q = 0; q < n; q++) top = Math.max(top, Mz(q, layer));
      const rt = Math.max(top + e, st.x / 2);
      rapid(line, rt * 2, st.z, 'G71');
      rapid(line, rt * 2, zHi, 'G71');
    }
    const first = off[0];
    rapid(line, first.a.x, first.a.z, 'G71');
    for (const s of off) {
      if (s.k === 'L') {
        if (s.rapid) rapid(line, s.b.x, s.b.z, 'G71'); else feed(line, s.b.x, s.b.z, 'G71');
      } else {
        push({ k: s.cw ? 'G02' : 'G03', a: { x: st.x, z: st.z }, b: { ...s.b }, c: { ...s.c }, R: s.R, cw: s.cw, line, cyc: 'G71', s: snap() });
        st.x = s.b.x; st.z = s.b.z;
      }
    }
    rapid(line, start.x, start.z, 'G71');
    return nf + 1;
  };

  // ---------------- 블록 처리
  const process = (b, idx) => {
    if (!b.words.length) return null;
    if (b.errors && b.errors.length) throw new Alarm(b.line, b.errors[0]);
    if (b.skip) info(b.line, '블록 스킵(/)은 시뮬레이터에서 무시하지 않고 실행합니다.');
    const gs = words(b, 'G').map((w) => w.v);
    for (const g of gs) {
      if (!KNOWN_G.has(g)) throw new Alarm(b.line, `G${g} 는 지원하지 않는 G코드입니다.`);
    }
    if (gs.includes(20)) throw new Alarm(b.line, 'G20(인치)은 지원하지 않습니다. G21(mm)을 사용하세요.');
    if ([72, 73, 74].some((g) => gs.includes(g))) throw new Alarm(b.line, `G${gs.find((g) => [72, 73, 74].includes(g))} 사이클은 아직 지원하지 않습니다. G71/G70 을 쓰고, 홈은 G01 + G04 로 가공하세요.`);
    if (gs.some((g) => [41, 42].includes(g))) info(b.line, '인선 R 보정(G41/G42)은 시뮬레이터에서 날끝 R0(이상적인 점)으로 계산합니다.', 'g4142');
    if (gs.some((g) => g >= 54 && g <= 59)) info(b.line, '공작물 좌표계(G54~G59)는 공구보정 방식 원점(Z0 = 끝면)과 같다고 봅니다.', 'g54');
    if (gs.includes(98)) st.feedRev = false;
    if (gs.includes(99)) st.feedRev = true;
    if (gs.includes(96)) st.css = true;
    if (gs.includes(97)) st.css = false;
    const Fw = word(b, 'F'), Sw = word(b, 'S'), Tw = word(b, 'T');
    const Ms = words(b, 'M').map((w) => w.v);
    const isG50 = gs.includes(50);
    // F (G71/G76/G75 블록의 F 는 각 처리에서)
    if (Fw && !gs.some((g) => [71, 75, 76, 32, 92].includes(g)) && st.mot !== 92) {
      if (Fw.v <= 0) throw new Alarm(b.line, 'F 값은 0보다 커야 합니다.');
      st.F = Fw.v;
      if (st.feedRev && Fw.v > 2) warn(b.line, `F${Fw.raw} 는 회전당 이송(mm/rev)으로는 너무 큽니다. (G99 모드, 보통 0.05~0.3)`);
    }
    if (Sw && !isG50) {
      st.S = Sw.v;
      if (st.css && Sw.v > 400) warn(b.line, `G96 S${Sw.raw}: 절삭속도 ${Sw.v} m/min 은 큽니다 (보통 120~250).`);
    }
    if (isG50 && Sw) {
      st.maxS = Sw.v;
    }
    if (Tw) {
      const v = Math.round(Tw.v);
      let tool, ofs;
      if (v < 100) { tool = v; ofs = v; warn(b.line, `T${Tw.raw}: T0101 처럼 공구번호 2자리 + 보정번호 2자리로 쓰세요.`); }
      else { tool = Math.floor(v / 100); ofs = v % 100; }
      if (tool !== 0) {
        if (!TOOLS[tool]) throw new Alarm(b.line, `T${String(tool).padStart(2, '0')}: 공구 테이블에 없는 공구입니다. (T01 황삭, T03 정삭, T05 홈, T07 나사)`);
        if (ofs !== tool) warn(b.line, `T${Tw.raw}: 공구번호(${tool})와 보정번호(${ofs})가 다릅니다.`);
        if (st.x < 100 || st.z < 50) warn(b.line, '공구 교환은 공작물에서 충분히 떨어진 위치(G28 원점 복귀 후)에서 하세요.');
        st.tool = tool; st.ofs = ofs;
      }
    }
    for (const m of Ms) {
      if (m === 3 || m === 4) {
        st.sp = m;
        if (m === 4) warn(b.line, 'M04(주축 역회전): 일반 외경 가공은 M03(정회전)을 씁니다.');
        if (!(st.S > 0)) warn(b.line, '주축 회전수(S)가 지정되지 않았습니다.');
        if (st.css && st.maxS == null) warn(b.line, 'G96(절삭속도 일정)을 쓸 때는 G50 S_ 로 최고 회전수를 먼저 제한하세요.', 'g96nomax');
      } else if (m === 8) st.cool = true;
      else if (m === 98 || m === 99) throw new Alarm(b.line, `M${m}(보조 프로그램)은 지원하지 않습니다.`);
      else if (![0, 1, 2, 5, 9, 30].includes(m)) warn(b.line, `M${m} 는 시뮬레이터에서 무시합니다.`);
    }

    let jump = null;
    const hasAxis = ['X', 'U', 'Z', 'W'].some((a) => word(b, a));
    if (isG50) {
      if (hasAxis) {
        const t = target(b);
        const Xw = word(b, 'X'), Zw = word(b, 'Z');
        if (Xw) st.sx = st.x - len(Xw, b.line);
        if (Zw) st.sz = st.z - len(Zw, b.line);
        warn(b.line, `G50 좌표계 설정: 현재 공구 위치를 X${Xw ? Xw.raw : '-'} Z${Zw ? Zw.raw : '-'} 로 정했습니다. 시뮬레이터 시작 위치는 G28 원점(X${HOME.x}. Z${HOME.z}.) 입니다.`);
        void t;
      }
    } else if (gs.includes(28) || gs.includes(30)) {
      if (!hasAxis) warn(b.line, 'G28 에 축 지령이 없습니다. 보통 G28 U0. W0.');
      const t = target(b);
      if (word(b, 'X') || word(b, 'Z')) warn(b.line, 'G28 X_ Z_ 는 그 점(중간점)을 거쳐 원점으로 갑니다. 보통 G28 U0. W0. 처럼 증분으로 씁니다.');
      rapid(b.line, t.x, t.z, 'G28');
      rapid(b.line, t.hasX ? HOME.x : st.x, t.hasZ ? HOME.z : st.z, 'G28');
    } else if (gs.includes(4)) {
      const P = word(b, 'P'), X = word(b, 'X'), U = word(b, 'U');
      if (P && P.dot) throw new Alarm(b.line, `G04 P 에는 소수점을 쓰지 않습니다 (P 는 1/1000초 단위: P1000 = 1초). P${P.raw} → P${Math.round(P.v * 1000)} 처럼 쓰세요.`);
      const sec = P ? P.v / 1000 : X ? X.v : U ? U.v : 0;
      if (!(sec > 0)) warn(b.line, 'G04 에 멈출 시간이 없습니다 (예: G04 P1000; = 1초).');
      push({ k: 'DWELL', a: { x: st.x, z: st.z }, b: { x: st.x, z: st.z }, sec, line: b.line, s: snap() });
    } else if (gs.includes(71)) {
      const P = word(b, 'P'), Q = word(b, 'Q');
      if (!P && !Q) {
        const U = word(b, 'U'), R = word(b, 'R');
        if (!U || !R) throw new Alarm(b.line, 'G71 첫 블록은 G71 U(절입량) R(도피량); 형식입니다.');
        st.g71 = { U: len(U, b.line), R: len(R, b.line) };
      } else {
        jump = doG71(b, idx);
      }
    } else if (gs.includes(70)) {
      const P = word(b, 'P'), Q = word(b, 'Q');
      if (!P || !Q) throw new Alarm(b.line, 'G70 에는 P(시작 N), Q(끝 N)가 필요합니다.');
      if (st.inG70) throw new Alarm(b.line, 'G70 안에서 다시 G70 을 쓸 수 없습니다.');
      const ns = labels.get(Math.round(P.v)), nf = labels.get(Math.round(Q.v));
      if (ns == null) throw new Alarm(b.line, `P${P.raw}: N${Math.round(P.v)} 블록이 없습니다.`);
      if (nf == null) throw new Alarm(b.line, `Q${Q.raw}: N${Math.round(Q.v)} 블록이 없습니다.`);
      const start = { x: st.x, z: st.z };
      const motSave = st.mot;
      st.inG70 = true;
      for (let i = ns; i <= nf; i++) {
        const j = process(blocks[i], i);
        if (j != null) throw new Alarm(blocks[i].line, 'G70 형상 블록 안에는 사이클을 쓸 수 없습니다.');
      }
      st.inG70 = false;
      rapid(b.line, start.x, start.z, 'G70');
      st.mot = motSave === 1 || motSave === 2 || motSave === 3 ? 0 : motSave;
    } else if (gs.includes(75)) {
      info(b.line, '이 연습실은 홈을 G75 대신 G01 로 찔러 넣고 G04 P1000 으로 바닥에서 멈춰 가공합니다 (도움말 "홈 가공" 참고).', 'g75');
      const X = word(b, 'X') || word(b, 'U');
      if (!X) {
        const R = word(b, 'R');
        st.g75 = { R: R ? len(R, b.line) : 0.5 };
      } else {
        doG75(b);
      }
    } else if (gs.includes(76)) {
      const X = word(b, 'X') || word(b, 'U');
      if (!X) {
        const P = word(b, 'P'), Q = word(b, 'Q'), R = word(b, 'R');
        if (!P) throw new Alarm(b.line, 'G76 첫 블록은 G76 P(mmrraa) Q(최소 절입량) R(정삭 여유); 형식입니다.');
        if (P.dot) throw new Alarm(b.line, 'G76 P 값에는 소수점을 쓰지 않습니다 (예: P011060).');
        const ps = String(Math.round(P.v)).padStart(6, '0');
        // R(정삭 여유): 소수점이 없으면 ㎛ (R20 = 0.02mm) — 관례적 표기라 경고하지 않음
        st.g76 = { m: parseInt(ps.slice(0, 2), 10), r: parseInt(ps.slice(2, 4), 10), a: parseInt(ps.slice(4, 6), 10),
          Qmin: Q ? Q.v / 1000 : 0.05, R: R ? (R.dot ? R.v : R.v / 1000) : 0.02 };
        if (st.g76.a !== 60) warn(b.line, `G76 공구 각도 ${st.g76.a}°: 미터 나사는 60° 입니다.`);
      } else {
        doG76(b);
      }
    } else {
      // 이동 / 고정 사이클 모달
      const mg = gs.filter((g) => MOTION_G.has(g));
      if (mg.length > 1) throw new Alarm(b.line, `이동 G코드(G${mg.join(', G')})를 한 블록에 같이 쓸 수 없습니다.`);
      if (mg.length) {
        st.mot = mg[0];
        if ([90, 92, 94].includes(mg[0])) st.cyc = { g: mg[0], start: { x: st.x, z: st.z }, X: null, Z: null };
      }
      if (hasAxis) {
        if (st.tool === 0 && st.mot !== 0) throw new Alarm(b.line, '공구가 선택되지 않았습니다. 먼저 T0101 처럼 공구를 선택하세요.');
        const m = st.mot;
        if (m === 0 || m === 1) {
          const t = target(b);
          if (m === 0) rapid(b.line, t.x, t.z); else feed(b.line, t.x, t.z);
        } else if (m === 2 || m === 3) {
          const t = target(b);
          arcMove(b, t, m === 2, b.line);
        } else if (m === 32) {
          const t = target(b);
          const lead = Fw ? Fw.v : st.F;
          if (Fw) st.F = Fw.v;
          thread(b.line, t.x, t.z, lead);
        } else if (m === 90 || m === 92 || m === 94) {
          doBox(b, m, Fw);
        }
      }
    }
    for (const m of Ms) {
      if (m === 5) st.sp = 0;
      else if (m === 9) st.cool = false;
      else if (m === 0 || m === 1) push({ k: 'STOP', a: { x: st.x, z: st.z }, b: { x: st.x, z: st.z }, line: b.line, s: snap(), opt: m === 1 });
      else if (m === 30 || m === 2) st.ended = true;
    }
    return jump;
  };

  // G90 / G92 / G94 (단일 고정 사이클)
  const doBox = (b, g, Fw) => {
    const cyc = st.cyc;
    if (!cyc || cyc.g !== g) throw new Alarm(b.line, `G${g} 사이클 정보가 없습니다.`);
    const S = cyc.start;
    const Xw = word(b, 'X'), Uw = word(b, 'U'), Zw = word(b, 'Z'), Ww = word(b, 'W');
    if (Xw) cyc.X = len(Xw, b.line) + st.sx; else if (Uw) cyc.X = S.x + len(Uw, b.line);
    if (Zw) cyc.Z = len(Zw, b.line) + st.sz; else if (Ww) cyc.Z = S.z + len(Ww, b.line);
    if (word(b, 'R')) throw new Alarm(b.line, `G${g} 테이퍼(R) 지령은 아직 지원하지 않습니다.`);
    if (cyc.X == null || cyc.Z == null) throw new Alarm(b.line, `G${g} 에는 X(U)와 Z(W)가 모두 필요합니다.`);
    if (Math.abs(st.x - S.x) > 1e-6 || Math.abs(st.z - S.z) > 1e-6) {
      cyc.start = { x: st.x, z: st.z };
    }
    const s = cyc.start;
    if (g === 92) {
      const lead = Fw ? Fw.v : st.F;
      if (Fw) st.F = Fw.v;
      if (st.css) warn(b.line, '나사 가공은 G97(회전수 일정)로 하세요. G96 에서는 회전수가 바뀌어 피치가 흐트러집니다.', 'thrcss');
      rapid(b.line, cyc.X, s.z, 'G92');
      thread(b.line, cyc.X, cyc.Z, lead, 'G92');
      rapid(b.line, s.x, cyc.Z, 'G92');
      rapid(b.line, s.x, s.z, 'G92');
      return;
    }
    if (Fw) st.F = Fw.v;
    if (g === 90) {
      rapid(b.line, cyc.X, s.z, 'G90');
      feed(b.line, cyc.X, cyc.Z, 'G90');
      feed(b.line, s.x, cyc.Z, 'G90');
      rapid(b.line, s.x, s.z, 'G90');
    } else {
      rapid(b.line, s.x, cyc.Z, 'G94');
      feed(b.line, cyc.X, cyc.Z, 'G94');
      feed(b.line, cyc.X, s.z, 'G94');
      rapid(b.line, s.x, s.z, 'G94');
    }
  };

  const doG75 = (b) => {
    const t = target(b);
    const Pw = word(b, 'P'), Qw = word(b, 'Q'), Fw = word(b, 'F');
    if (Fw) st.F = Fw.v;
    if (!(st.F > 0)) throw new Alarm(b.line, 'G75 이송속도(F)가 없습니다.');
    if (Pw && Pw.dot) throw new Alarm(b.line, 'G75 P 에는 소수점을 쓰지 않습니다 (예: P1000 = 1mm).');
    if (Qw && Qw.dot) throw new Alarm(b.line, 'G75 Q 에는 소수점을 쓰지 않습니다 (예: Q2500 = 2.5mm).');
    const di = Pw ? Pw.v / 1000 : 0;
    const dk = Qw ? Qw.v / 1000 : 0;
    const e = st.g75 ? st.g75.R : 0.5;
    const tool = TOOLS[st.tool];
    if (!tool || tool.type !== 'groove') warn(b.line, 'G75 홈 가공에는 홈 바이트(T05)를 쓰세요.');
    const S = { x: st.x, z: st.z };
    const zs = [];
    if (!t.hasZ || Math.abs(t.z - S.z) < 1e-9) zs.push(S.z);
    else {
      if (!(dk > 0)) throw new Alarm(b.line, 'G75 에서 Z 를 지령하면 Q(Z 이동량)가 필요합니다.');
      if (tool && tool.width && dk > tool.width + 1e-9) warn(b.line, `G75 Q${Qw.raw}: Z 이동량이 홈 바이트 폭(${tool.width}mm)보다 커서 깎이지 않는 부분이 남습니다.`);
      const dir = Math.sign(t.z - S.z);
      let z = S.z;
      zs.push(z);
      while (Math.abs(t.z - z) > 1e-9) {
        z = Math.abs(t.z - z) > dk ? z + dir * dk : t.z;
        zs.push(z);
      }
    }
    const rs = S.x / 2, rt = t.x / 2;
    if (rt > rs) throw new Alarm(b.line, 'G75 의 X 는 시작점보다 작아야 합니다 (바깥에서 안으로 홈 가공).');
    zs.forEach((z, j) => {
      if (j > 0) rapid(b.line, S.x, z, 'G75');
      let r = rs;
      if (!(di > 0)) {
        feed(b.line, rt * 2, z, 'G75');
      } else {
        while (r > rt + 1e-9) {
          const rn = Math.max(rt, r - di);
          feed(b.line, rn * 2, z, 'G75');
          r = rn;
          if (r > rt + 1e-9) {
            rapid(b.line, (r + e) * 2, z, 'G75');
            feed(b.line, r * 2, z, 'G75');
          }
        }
      }
      rapid(b.line, S.x, z, 'G75');
    });
    rapid(b.line, S.x, S.z, 'G75');
  };

  const doG76 = (b) => {
    if (!st.g76) throw new Alarm(b.line, 'G76 첫 번째 블록(G76 P_ Q_ R_;)이 먼저 있어야 합니다.');
    const t = target(b);
    const Pw = word(b, 'P'), Qw = word(b, 'Q'), Fw = word(b, 'F');
    if (!Pw || !Qw || !Fw) throw new Alarm(b.line, 'G76 두 번째 블록에는 P(나사산 높이), Q(첫 절입량), F(리드)가 필요합니다.');
    if (Pw.dot || Qw.dot) throw new Alarm(b.line, 'G76 의 P, Q 에는 소수점을 쓰지 않습니다 (㎛ 단위, 예: P920 Q350).');
    if (word(b, 'R') && Math.abs(len(word(b, 'R'), b.line)) > 1e-9) throw new Alarm(b.line, '테이퍼 나사(R)는 지원하지 않습니다.');
    const k = Pw.v / 1000, d1 = Qw.v / 1000, lead = Fw.v;
    st.F = lead;
    const tool = TOOLS[st.tool];
    if (!tool || tool.type !== 'thread') warn(b.line, 'G76 나사 가공에는 나사 바이트(T07)를 쓰세요.');
    if (st.css) warn(b.line, '나사 가공은 G97(회전수 일정)로 하세요. G96 에서는 회전수가 바뀌어 피치가 흐트러집니다.', 'thrcss');
    const S = { x: st.x, z: st.z };
    const major = t.x + 2 * k;
    if (S.x < major - 1e-6) throw new Alarm(b.line, `G76 시작점 X${S.x.toFixed(3)} 가 나사 바깥지름(${major.toFixed(3)})보다 작습니다.`);
    if (!(d1 > 0) || !(k > 0)) throw new Alarm(b.line, 'G76 P, Q 값이 올바르지 않습니다.');
    if (d1 > k) warn(b.line, 'G76 첫 절입량(Q)이 나사산 높이(P)보다 큽니다.');
    const { m, Qmin, R: fin } = st.g76;
    const depths = [];
    let nPass = 1, prev = 0;
    while (true) {
      let dn = d1 * Math.sqrt(nPass);
      if (dn - prev < Qmin) dn = prev + Qmin;
      if (dn >= k - fin - 1e-9) break;
      depths.push(dn);
      prev = dn;
      nPass++;
      if (nPass > 200) throw new Alarm(b.line, 'G76 절입 횟수가 너무 많습니다.');
    }
    depths.push(k - fin);
    for (let i = 0; i < Math.max(1, m); i++) depths.push(k);
    for (const dn of depths) {
      const xc = major - 2 * dn;
      rapid(b.line, xc, S.z, 'G76');
      thread(b.line, xc, t.z, lead, 'G76');
      const n0 = moves.length;
      rapid(b.line, S.x, t.z, 'G76');
      // 나사 끝에서 X 로 빠지는 이동: 시뮬레이터가 '자기 나사 홈 안에서 빠짐'과 '단차에 부딪힘'을 구분하도록 바깥지름을 붙인다
      if (moves.length > n0) moves[moves.length - 1].thrMajor = major;
      rapid(b.line, S.x, S.z, 'G76');
    }
  };

  // ---------------- 실행
  let pc = 0;
  let alarm = null;
  try {
    while (pc < blocks.length && !st.ended) {
      const b = blocks[pc];
      const j = process(b, pc);
      pc = j != null ? j : pc + 1;
    }
    if (!st.ended) msgs.push({ level: 'warn', line: blocks.length ? blocks[blocks.length - 1].line : 0, text: '프로그램 끝(M30)이 없습니다.' });
  } catch (err) {
    if (err instanceof Alarm) {
      alarm = { level: 'error', line: err.line, text: err.message };
      msgs.push(alarm);
    } else throw err;
  }
  if (blocks.length && !blocks.some((b) => word(b, 'O'))) msgs.push({ level: 'info', line: 0, text: '프로그램 번호(O____)가 없습니다.' });
  return { moves, msgs, alarm, ended: st.ended };
}
