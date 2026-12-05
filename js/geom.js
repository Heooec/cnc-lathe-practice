// 도면 형상(반단면 세그먼트) 유틸리티
// 세그먼트: {t:'L', p:[[x,r],[x,r]]} 또는 {t:'A', p:[[x,r],[xm,rm],[x,r]], c:[cx,cr], r:R}

export function arcSweep(seg) {
  const [[x0, y0], [xm, ym], [x1, y1]] = seg.p;
  const [cx, cy] = seg.c;
  const a0 = Math.atan2(y0 - cy, x0 - cx);
  const am = Math.atan2(ym - cy, xm - cx);
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  const norm = (a) => { while (a < 0) a += 2 * Math.PI; while (a >= 2 * Math.PI) a -= 2 * Math.PI; return a; };
  let d1 = norm(a1 - a0);
  const dm = norm(am - a0);
  if (dm > d1) d1 -= 2 * Math.PI;
  return { a0, d: d1 };
}

export function segPoints(seg, step = 0.25) {
  if (seg.t === 'L') return [seg.p[0], seg.p[1]];
  const { a0, d } = arcSweep(seg);
  const n = Math.max(4, Math.ceil(Math.abs(d) * seg.r / step));
  const [cx, cy] = seg.c;
  const pts = [];
  for (let j = 0; j <= n; j++) {
    const a = a0 + d * j / n;
    pts.push([cx + seg.r * Math.cos(a), cy + seg.r * Math.sin(a)]);
  }
  return pts;
}

export function polyline(segs, step = 0.25) {
  const out = [];
  for (const s of segs) {
    let pts = segPoints(s, step);
    if (out.length) {
      const l = out[out.length - 1];
      if (Math.hypot(l[0] - pts[0][0], l[1] - pts[0][1]) < 1e-6) pts = pts.slice(1);
    }
    out.push(...pts);
  }
  return out;
}

// 윗면(바깥 윤곽) 세그먼트만: 축 위(r=0) 세그먼트 제외
export function topSegs(segs) {
  return segs.filter((s) => !(s.t === 'L' && Math.abs(s.p[0][1]) < 1e-9 && Math.abs(s.p[1][1]) < 1e-9));
}

// x 에서의 반지름 (윗면, 수직 벽 제외). 범위 밖이면 0
export function makeRadiusFn(segs) {
  const top = topSegs(segs).filter((s) => {
    const xs = s.p.map((p) => p[0]);
    return Math.max(...xs) - Math.min(...xs) > 1e-6;
  });
  return (x) => {
    let best = -1;
    for (const s of top) {
      const xa = Math.min(s.p[0][0], s.p[s.p.length - 1][0]);
      const xb = Math.max(s.p[0][0], s.p[s.p.length - 1][0]);
      if (x < xa - 1e-9 || x > xb + 1e-9) continue;
      let r;
      if (s.t === 'L') {
        const [[x0, r0], [x1, r1]] = s.p;
        r = r0 + (r1 - r0) * (x - x0) / (x1 - x0);
      } else {
        const [cx, cr] = s.c;
        const dx = x - cx;
        const h = Math.sqrt(Math.max(0, s.r * s.r - dx * dx));
        const above = s.p[1][1] >= cr;
        r = above ? cr + h : cr - h;
      }
      if (r > best) best = r;
    }
    return Math.max(best, 0);
  };
}

// 수직 벽(단차·끝면) x 위치 목록
export function wallXs(segs) {
  const xs = [];
  for (const s of topSegs(segs)) {
    if (s.t !== 'L') continue;
    const [[x0, r0], [x1, r1]] = s.p;
    if (Math.abs(x1 - x0) < 1e-6 && Math.abs(r1 - r0) > 1e-6) xs.push(x0);
  }
  return xs;
}

export const fmt = (v, d = 3) => {
  let s = (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
  s = s.replace(/0+$/, '');
  if (s.endsWith('.')) return s;
  return s;
};

// 도면 형상을 SVG path 로 (위·아래 대칭, 미리보기용)
export function profileSvgPath(segs, sx = 1, sy = 1, ox = 0, oy = 0) {
  const pts = polyline(topSegs(segs), 0.5);
  const up = pts.map(([x, r]) => [ox + x * sx, oy - r * sy]);
  const dn = pts.slice().reverse().map(([x, r]) => [ox + x * sx, oy + r * sy]);
  const all = up.concat(dn);
  return 'M' + all.map(([a, b]) => a.toFixed(2) + ',' + b.toFixed(2)).join('L') + 'Z';
}
