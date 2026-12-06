// 형상 자동 채점: 가공 결과(반지름 격자 + 나사 기록)를 도면과 비교
import { makeRadiusFn, wallXs } from './geom.js';

export const TOL_R = 0.025;          // 일반 치수 허용 (반경) = 지름 ±0.05
const TOL_LEN = 0.05;                // 길이·끝면 위치 허용
const THR_UNDER = 0.3;               // 나사 바깥지름: 지름 -0.3 까지 허용 (보통 -0.1~-0.2 로 가공)
const THR_OVER = 0.02;
const WALL_SKIP = 0.03;
const STEP = 0.05;

const r2 = (v) => Math.round(v * 100) / 100;
const f2 = (v) => r2(v).toFixed(2);

export function gradeJob(dwg, job) {
  const mat = job.mat;
  const R = makeRadiusFn(dwg.part1.segs);
  const walls = wallXs(dwg.part1.segs);
  const L = dwg.L;
  // 위치 표시: 시험 도면은 도면 x, 친해지기는 프로그램에 쓰는 Z 좌표
  const span = (a, b) => (dwg.drill ? `Z${r2(b - L)} ~ Z${r2(a - L)}` : `x ${a}~${b}`);
  const thrSpecs = dwg.part1.threads || [];
  // 나사 바깥지름 허용: 산업기사는 도면의 나사 공차표(예: M16×2 외경 15.962, 0/−0.28), 기능사는 호칭 −0.3 ~ +0.02
  //   (호칭 기준 차이로 적용 → 나사 끝 모따기 구간에서도 같은 폭)
  const tt = dwg.threadTable, tn = (thrSpecs[0] || {}).d;
  const under = tt ? tn - (tt.od + tt.odTol) : THR_UNDER, over = tt ? tt.od - tn : THR_OVER;
  const thrLo = (dt) => dt - under;
  const thrHi = (dt) => dt + over;
  const thrTxt = (dt) => (tt ? `${thrLo(dt).toFixed(3)} ~ ${thrHi(dt).toFixed(3)}` : `${f2(thrLo(dt))} ~ ${f2(thrHi(dt))}`);
  const inThread = (x) => thrSpecs.some((t) => x >= t.x0 - 1e-9 && x <= t.x1 + 1e-9);
  const nearWall = (x) => walls.some((w) => Math.abs(x - w) <= WALL_SKIP) || x <= WALL_SKIP || x >= L - WALL_SKIP;

  // 한 점 판정
  const judge = (x) => {
    const rt = R(x), ra = mat.radiusAt(x);
    if (inThread(x)) {
      const d = 2 * ra, dt = 2 * rt;
      return { rt, ra, ok: d >= thrLo(dt) - 1e-6 && d <= thrHi(dt) + 1e-6, err: ra - rt, thr: true };
    }
    return { rt, ra, ok: Math.abs(ra - rt) <= TOL_R + 1e-6, err: ra - rt };
  };

  // 1) 전체 형상 비교 → 불일치 구간
  const bad = [];
  let total = 0, good = 0;
  for (let x = 0; x <= L + 1e-9; x += STEP) {
    const xx = Math.min(L, x);
    if (nearWall(xx)) continue;
    const j = judge(xx);
    total++;
    if (j.ok) { good++; continue; }
    const last = bad[bad.length - 1];
    const sign = j.err > 0 ? 1 : -1;
    if (last && xx - last.x1 <= STEP * 1.5 + 0.07 && last.sign === sign) {
      last.x1 = xx;
      if (Math.abs(j.err) > Math.abs(last.err)) last.err = j.err;
    } else bad.push({ x0: xx, x1: xx, err: j.err, sign });
  }
  const shapeErrors = bad.map((b) => ({
    x0: b.x0, x1: b.x1, err: b.err,
    kind: b.sign > 0 ? '덜 깎임' : '더 깎임',
    side: (b.x0 + b.x1) / 2 <= dwg.headEnd ? 'B' : 'A',
  }));

  // 2) 길이·끝면 (기초 연습은 끝면이 이미 완성돼 있어 생략)
  const ext = mat.extent();
  const items = [];
  if (dwg.drill) { /* 생략 */ } else if (!ext) {
    items.push({ group: '길이', label: '전체 길이', target: `${L}`, measured: '소재 없음', ok: false });
  } else {
    const faceLo = ext.xlo - mat.dx, faceHi = ext.xhi + mat.dx;
    const okLo = Math.abs(faceLo) <= TOL_LEN, okHi = Math.abs(faceHi - L) <= TOL_LEN;
    items.push({ group: '길이', label: '전체 길이', target: `${L}`, measured: f2(faceHi - faceLo), ok: okLo && okHi && Math.abs(faceHi - faceLo - L) <= TOL_LEN,
      note: !okLo || !okHi ? `머리쪽 끝면 ${f2(faceLo)}, 나사쪽 끝면 ${f2(faceHi)} (도면 0 ~ ${L})` : '' });
  }

  // 3) 형상 요소별 측정
  const grooveOf = (f) => (dwg.grooves || []).find((g) => Math.abs(g.x0 - f.x0) < 1e-6 && Math.abs(g.x1 - f.x1) < 1e-6);
  const sampleRange = (x0, x1) => {
    const pts = [];
    const a = x0 + Math.min(0.1, (x1 - x0) / 4), b = x1 - Math.min(0.1, (x1 - x0) / 4);
    const n = Math.max(2, Math.ceil((b - a) / 0.1));
    for (let k = 0; k <= n; k++) pts.push(a + (b - a) * k / n);
    return pts;
  };
  for (const f of dwg.features || []) {
    const pts = sampleRange(f.x0, f.x1);
    const js = pts.map((x) => ({ x, ...judge(x) }));
    const ok = js.every((j) => j.ok);
    const worst = js.reduce((w, j) => (Math.abs(j.err) > Math.abs(w.err) ? j : w), js[0]);
    const pos = span(f.x0, f.x1);
    if (f.kind === 'cyl') {
      const g = grooveOf(f);
      const dMeas = 2 * worst.ra;
      const thr = thrSpecs.find((t) => f.x0 >= t.x0 - 1e-6 && f.x1 <= t.x1 + 1e-6);
      items.push({
        group: g ? '홈' : thr ? '나사 바깥지름' : '지름',
        label: g ? `홈 φ${f.d} × 폭 ${r2(f.x1 - f.x0)}` : `φ${f.d}`,
        pos, target: thr ? thrTxt(f.d) : `${f.d}`,
        measured: thr && tt ? dMeas.toFixed(3) : f2(dMeas), ok,
      });
    } else if (f.kind === 'taper') {
      const j0 = judge(f.x0 + 0.05), j1 = judge(f.x1 - 0.05);
      const label = Math.abs(f.x1 - f.x0) <= 3.01 && Math.abs(Math.abs(f.d1 - f.d0) / 2 - (f.x1 - f.x0)) < 0.05 ? `모따기 C${r2(f.x1 - f.x0)}` : `테이퍼 φ${f.d0}→φ${f.d1}`;
      items.push({ group: label.startsWith('모따기') ? '모따기' : '테이퍼', label, pos,
        target: `φ${f2(2 * j0.rt)}→φ${f2(2 * j1.rt)}`, measured: `φ${f2(2 * j0.ra)}→φ${f2(2 * j1.ra)}`, ok });
    } else if (f.kind === 'arc') {
      items.push({ group: '원호', label: `R${f.R} (${f.sense === 'cv' ? '볼록' : '오목'})`, pos,
        target: `오차 ±${TOL_R * 2}`, measured: `최대 ${worst.err >= 0 ? '+' : ''}${(worst.err * 2).toFixed(3)}`, ok });
    }
  }

  // 4) 나사
  for (const t of thrSpecs) {
    const label = `M${t.d}×${t.p}`;
    const zones = job.threads.filter((z) => z.hi >= t.x0 && z.lo <= t.x1);
    if (!zones.length) {
      items.push({ group: '나사', label, pos: span(t.x0, t.x1), target: '나사 가공', measured: '없음', ok: false });
      continue;
    }
    const wrongLead = zones.find((z) => Math.abs(z.lead - t.p) > 1e-6);
    const lo = Math.min(...zones.map((z) => z.lo)), hi = Math.max(...zones.map((z) => z.hi));
    const rMin = Math.min(...zones.map((z) => z.rMin));
    const dMin = 2 * rMin;
    const minLo = t.d - 1.4 * t.p, minHi = t.d - 1.1 * t.p;
    const cover = lo <= t.x0 + t.p + 1e-6 && hi >= t.x1 - t.p - 1e-6;
    items.push({ group: '나사', label: `${label} 피치(리드)`, pos: span(t.x0, t.x1), target: `${t.p}`, measured: wrongLead ? `${wrongLead.lead}` : `${t.p}`, ok: !wrongLead });
    items.push({ group: '나사', label: `${label} 골지름`, pos: span(t.x0, t.x1), target: `${f2(minLo)} ~ ${f2(minHi)}`, measured: f2(dMin), ok: dMin >= minLo - 1e-6 && dMin <= minHi + 1e-6 });
    items.push({ group: '나사', label: `${label} 나사 길이`, pos: span(t.x0, t.x1), target: `${r2(t.x1 - t.x0)}`, measured: dwg.drill ? span(f2(Math.max(lo, 0)), f2(Math.min(hi, L))) : `x ${f2(Math.max(lo, 0))}~${f2(Math.min(hi, L))}`, ok: cover });
  }

  // 5) 알람
  const alarmOk = !job.alarm;
  const doneOk = job.done;
  items.unshift({ group: '프로그램', label: '알람 없이 끝까지 실행', target: 'M30', measured: alarmOk ? (doneOk ? '완료' : '미완료') : '알람', ok: alarmOk && doneOk });

  const passed = items.filter((i) => i.ok).length;
  const shapeOk = shapeErrors.length === 0;
  const score = Math.round((100 * (passed + (shapeOk ? 1 : 0))) / (items.length + 1));
  return {
    items, shapeErrors, shapeOk,
    coverage: total ? good / total : 0,
    score,
    pass: shapeOk && items.every((i) => i.ok),
  };
}

// 기초 연습 채점: 황삭은 '정삭 여유가 고르게 남았는지', 나머지(정삭·홈·나사)는 도면 형상 그대로 비교
export function gradeDrill(dwg, job) {
  if (dwg.kind !== 'rough') return gradeJob(dwg, job);
  const mat = job.mat;
  const R = makeRadiusFn(dwg.part1.segs);
  const { u, w } = dwg.allow;
  const rs = dwg.stock.dia / 2;
  const L = dwg.L;
  const walls = wallXs(dwg.part1.segs);
  // G71 은 형상을 (X +U, Z +W) 만큼 옮긴 윤곽까지 깎는다
  const exp = (x) => Math.min(rs, R(x - w) + u / 2);
  const skip = (x) => x < 0.3 || x > L - 0.3 || walls.some((wx) => x >= wx - 0.15 && x <= wx + w + 0.15)
    || Math.abs(exp(x + 0.05) - exp(x - 0.05)) > 0.12;   // 가파른 곳(원호 끝 등)은 격자 오차가 커서 제외
  const TOL = 0.04;
  const bad = [];
  let total = 0, good = 0;
  for (let x = 0; x <= L + 1e-9; x += STEP) {
    if (skip(x)) continue;
    const ra = mat.radiusAt(x), e = ra - exp(x);
    total++;
    if (Math.abs(e) <= TOL) { good++; continue; }
    const last = bad[bad.length - 1];
    const sign = e > 0 ? 1 : -1;
    if (last && x - last.x1 <= STEP * 1.5 + 0.07 && last.sign === sign) {
      last.x1 = x;
      if (Math.abs(e) > Math.abs(last.err)) last.err = e;
    } else bad.push({ x0: x, x1: x, err: e, sign });
  }
  const shapeErrors = bad.map((b) => ({ x0: b.x0, x1: b.x1, err: b.err, kind: b.sign > 0 ? '덜 깎임' : '더 깎임', side: 'A' }));
  const items = [];
  const alarmOk = !job.alarm;
  items.push({ group: '프로그램', label: '알람 없이 끝까지 실행', target: 'M30', measured: alarmOk ? (job.done ? '완료' : '미완료') : '알람', ok: alarmOk && job.done });
  // 깎은 지름마다 남은 정삭 여유(지름)
  for (const f of dwg.features || []) {
    if (f.kind !== 'cyl' || Math.abs(f.d / 2 - rs) < 1e-6) continue;
    const xm = (f.x0 + f.x1) / 2;
    const left = 2 * (mat.radiusAt(xm) - R(xm));
    items.push({ group: '정삭 여유', label: `φ${f.d} 부분에 남은 여유`, pos: `Z${r2(f.x1 - L)} ~ Z${r2(f.x0 - L)}`,
      target: `${u.toFixed(2)} (지름)`, measured: left.toFixed(2), ok: Math.abs(left - u) <= 0.06,
      note: left < u - 0.06 ? (left < 0.01 ? '정삭 여유 없이 깎였습니다' : '여유가 너무 적습니다') : left > u + 0.06 ? '덜 깎였습니다' : '' });
  }
  const passed = items.filter((i) => i.ok).length;
  const shapeOk = shapeErrors.length === 0;
  const score = Math.round((100 * (passed + (shapeOk ? 1 : 0))) / (items.length + 1));
  return { items, shapeErrors, shapeOk, coverage: total ? good / total : 0, score, pass: shapeOk && items.every((i) => i.ok) };
}
