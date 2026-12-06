// 2D 가공 화면 (캔버스): 소재·척·공구·경로·도면 윤곽 표시, 확대/이동/핀치
import { polyline, topSegs } from '../geom.js';
import { movePoint, arcParam } from './machine.js';

const css = (name, fb) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;

export class SimView {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.job = null;
    this.scale = 4;        // px / mm (CSS 픽셀)
    this.ox = 0; this.oy = 0;
    this.showPath = true;
    this.showGhost = true;
    this.errors = null;    // 채점 결과 형상 오류 구간
    this.ptrs = new Map();
    this._bind();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas);
    this.resize();
  }

  destroy() { this._ro.disconnect(); }

  setJob(job, refit = true) {
    this.job = job;
    this.errors = null;
    if (refit) this.fit();
    this.draw();
  }

  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    this.w = r.width; this.h = r.height;
    this.cv.width = Math.round(r.width * dpr);
    this.cv.height = Math.round(r.height * dpr);
    this.dpr = dpr;
    if (!this._fitted || !this.userMoved) this.fit(this.fitMode || 'work');
    this.draw();
  }

  // 보기 맞춤: 'work' = 공작물 중심, 'all' = 원점 복귀 위치까지
  fit(mode = 'work') {
    if (!this.w) return;
    let z0 = -105, z1 = 12, r0 = -36, r1 = 40;
    const dw = this.job && this.job.dwg;
    if (dw && dw.drill) { z0 = -(dw.L + 18); z1 = 10; r0 = -26; r1 = 30; }   // 기초 연습: 짧은 공작물
    if (mode === 'all') { z0 = -110; z1 = 160; r0 = -40; r1 = 105; }
    const s = Math.min(this.w / (z1 - z0), this.h / (r1 - r0));
    this.scale = s;
    this.ox = (this.w - (z1 - z0) * s) / 2 - z0 * s;
    this.oy = (this.h - (r1 - r0) * s) / 2 + r1 * s;
    this._fitted = true;
    this.userMoved = false;
    this.fitMode = mode;
    this.draw();
  }

  sx(z) { return this.ox + z * this.scale; }
  sy(r) { return this.oy - r * this.scale; }

  zoomAt(px, py, k) {
    const z = (px - this.ox) / this.scale, r = (this.oy - py) / this.scale;
    this.scale = Math.min(400, Math.max(0.5, this.scale * k));
    this.ox = px - z * this.scale;
    this.oy = py + r * this.scale;
    this.userMoved = true;
    this.draw();
  }

  _bind() {
    const cv = this.cv;
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const b = cv.getBoundingClientRect();
      this.zoomAt(e.clientX - b.left, e.clientY - b.top, Math.pow(1.0015, -e.deltaY));
    }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    cv.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      const b = cv.getBoundingClientRect();
      if (this.ptrs.size === 1) {
        this.ox += e.clientX - p.x; this.oy += e.clientY - p.y;
        if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 0) this.userMoved = true;
        p.x = e.clientX; p.y = e.clientY;
        this.draw();
      } else if (this.ptrs.size === 2) {
        const [a, c] = [...this.ptrs.values()];
        const d0 = Math.hypot(a.x - c.x, a.y - c.y);
        const m0 = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
        p.x = e.clientX; p.y = e.clientY;
        const [a2, c2] = [...this.ptrs.values()];
        const d1 = Math.hypot(a2.x - c2.x, a2.y - c2.y);
        const m1 = { x: (a2.x + c2.x) / 2, y: (a2.y + c2.y) / 2 };
        this.ox += m1.x - m0.x; this.oy += m1.y - m0.y;
        if (d0 > 10) this.zoomAt(m1.x - b.left, m1.y - b.top, d1 / d0);
        else this.draw();
      }
    });
    const up = (e) => this.ptrs.delete(e.pointerId);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('dblclick', () => this.fit());
  }

  colors() {
    return {
      bg: css('--sim-bg', '#f7f9fb'),
      grid: css('--sim-grid', '#e3e8ee'),
      axis: css('--sim-axis', '#8a96a3'),
      steel1: css('--steel-1', '#dfe5eb'),
      steel2: css('--steel-2', '#9aa7b4'),
      edge: css('--steel-edge', '#5d6b78'),
      chuck: css('--chuck', '#4b5563'),
      jaw: css('--jaw', '#6b7280'),
      ghost: css('--ghost', '#0ea5e9'),
      rapid: css('--rapid', '#e11d48'),
      feed: css('--feed', '#2563eb'),
      insert: css('--insert', '#f2b705'),
      holder: css('--holder', '#374151'),
      text: css('--text', '#1f2937'),
      err: css('--err', '#dc2626'),
      thread: css('--thread', '#334155'),
    };
  }

  draw() {
    if (!this.w) return;
    const ctx = this.ctx;
    const C = this.colors();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, this.w, this.h);
    this.drawGrid(ctx, C);
    if (!this.job) return;
    const job = this.job;
    const su = job.setup;
    const fr = su.fr;
    this.drawChuck(ctx, C, su.ex && su.ex.chuck);
    this.drawMaterial(ctx, C, job.mat, fr);
    this.drawThreads(ctx, C, job, fr);
    if (this.showGhost) this.drawGhost(ctx, C, fr);
    if (this.errors) this.drawErrors(ctx, C, fr);
    this.drawOrigin(ctx, C);
    if (this.showPath) this.drawPath(ctx, C, su, job.mi, job.f);
    const p = job.pos();
    const st = job.state();
    this.drawTool(ctx, C, st.tool, p);
  }

  drawGrid(ctx, C) {
    const s = this.scale;
    let step = 1;
    for (const v of [1, 2, 5, 10, 20, 50, 100]) { step = v; if (v * s >= 40) break; }
    const z0 = Math.floor(-this.ox / s / step) * step, z1 = (this.w - this.ox) / s;
    const r0 = Math.floor((this.oy - this.h) / s / step) * step, r1 = this.oy / s;
    ctx.lineWidth = 1;
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    for (let z = z0; z <= z1; z += step) { const x = Math.round(this.sx(z)) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, this.h); }
    for (let r = r0; r <= r1; r += step) { const y = Math.round(this.sy(r)) + 0.5; ctx.moveTo(0, y); ctx.lineTo(this.w, y); }
    ctx.stroke();
    // 축 중심선 (일점쇄선)
    ctx.strokeStyle = C.axis;
    ctx.setLineDash([12, 3, 2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, this.sy(0) + 0.5); ctx.lineTo(this.w, this.sy(0) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.axis;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(`눈금 ${step}mm`, 8, this.h - 8);
  }

  drawOrigin(ctx, C) {
    const x = this.sx(0), y = this.sy(0);
    ctx.strokeStyle = C.text; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.stroke();
    ctx.fillStyle = C.text;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('X0 Z0', x + 7, y + 14);
    // 축 방향 표시
    const bx = this.w - 70, by = this.h - 18;
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + 40, by); ctx.moveTo(bx + 34, by - 4); ctx.lineTo(bx + 40, by); ctx.lineTo(bx + 34, by + 4);
    ctx.moveTo(bx, by); ctx.lineTo(bx, by - 40); ctx.moveTo(bx - 4, by - 34); ctx.lineTo(bx, by - 40); ctx.lineTo(bx + 4, by - 34);
    ctx.stroke();
    ctx.fillText('+Z', bx + 44, by + 4);
    ctx.fillText('+X', bx - 6, by - 44);
  }

  drawChuck(ctx, C, ch) {
    if (!ch) return;
    const JAW = 12;
    ctx.fillStyle = C.chuck;
    const zb = ch.zFar;
    ctx.fillRect(this.sx(zb - 400), this.sy(90), (400) * this.scale, 180 * this.scale);
    ctx.fillStyle = C.jaw;
    for (const sg of [1, -1]) {
      const ra = ch.rc, rb = ch.rc + JAW;
      const y0 = this.sy(sg > 0 ? rb : -ra), y1 = this.sy(sg > 0 ? ra : -rb);
      ctx.fillRect(this.sx(ch.zFar), y0, (ch.zNear - ch.zFar) * this.scale, y1 - y0);
      // 조 계단
      const y2 = this.sy(sg > 0 ? rb + 10 : -rb), y3 = this.sy(sg > 0 ? rb : -rb - 10);
      ctx.fillRect(this.sx(ch.zFar), y2, Math.max(4, (ch.zNear - ch.zFar) * 0.5) * this.scale, y3 - y2);
    }
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('척', this.sx(zb) - 22, this.sy(0) + 4);
  }

  // 소재: 열(0.01mm) 을 화면 픽셀 단위로 묶어 최대값으로 그림
  drawMaterial(ctx, C, mat, fr) {
    const ext = mat.extent();
    if (!ext) return;
    const zA = fr.xToZ(ext.xlo), zB = fr.xToZ(ext.xhi);
    const zl = Math.max(Math.min(zA, zB), (-this.ox) / this.scale - 1);
    const zr = Math.min(Math.max(zA, zB), (this.w - this.ox) / this.scale + 1);
    if (zr <= zl) return;
    const colsPerPx = 1 / (this.scale * mat.dx);
    const bucket = Math.max(1, Math.floor(colsPerPx));
    const pts = [];
    const xl = fr.zToX(zl), xr = fr.zToX(zr);
    let i0 = Math.max(ext.lo, Math.floor(mat.idx(Math.min(xl, xr))));
    const i1 = Math.min(ext.hi, Math.ceil(mat.idx(Math.max(xl, xr))));
    for (let i = i0; i <= i1; i += bucket) {
      let m = 0;
      for (let k = i; k < Math.min(i + bucket, i1 + 1); k++) if (mat.r[k] > m) m = mat.r[k];
      const xa = mat.xAt(i) - mat.dx / 2, xb = mat.xAt(Math.min(i + bucket, i1 + 1)) - mat.dx / 2;
      pts.push([fr.xToZ(xa), fr.xToZ(xb), m]);
    }
    if (fr.side === 'B') pts.reverse().forEach((p) => { const t = p[0]; p[0] = p[1]; p[1] = t; });
    const g = ctx.createLinearGradient(0, this.sy(25), 0, this.sy(-25));
    g.addColorStop(0, C.steel2); g.addColorStop(0.35, C.steel1); g.addColorStop(0.5, C.steel1); g.addColorStop(1, C.steel2);
    ctx.fillStyle = g;
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    let first = true;
    for (const [za, zb, r] of pts) {
      if (first) { ctx.moveTo(this.sx(za), this.sy(0)); first = false; }
      ctx.lineTo(this.sx(za), this.sy(r)); ctx.lineTo(this.sx(zb), this.sy(r));
    }
    for (let k = pts.length - 1; k >= 0; k--) {
      const [za, zb, r] = pts[k];
      ctx.lineTo(this.sx(zb), this.sy(-r)); ctx.lineTo(this.sx(za), this.sy(-r));
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  drawThreads(ctx, C, job, fr) {
    const mat = job.mat;
    ctx.strokeStyle = C.thread;
    ctx.lineWidth = 1;
    const ext = mat.extent();
    if (!ext) return;
    for (const t of job.threads) {
      const step = t.lead;
      const half = (step / 2) * this.scale;
      ctx.beginPath();
      for (let x = Math.max(t.lo, ext.xlo) + step / 2; x <= Math.min(t.hi, ext.xhi) - step / 2 + 1e-9; x += step) {
        const r = Math.min(mat.radiusAt(x - step / 2), mat.radiusAt(x + step / 2));
        if (r <= t.rMin + 1e-6) continue;
        const X = this.sx(fr.xToZ(x));
        // 위·아래 톱니 (나사산 단면)
        for (const sg of [1, -1]) {
          const y0 = this.sy(sg * r), y1 = this.sy(sg * t.rMin);
          ctx.moveTo(X - half, y0); ctx.lineTo(X, y1); ctx.lineTo(X + half, y0);
        }
      }
      ctx.stroke();
    }
  }

  drawGhost(ctx, C, fr) {
    const segs = this.job.dwg.part1.segs;
    const pts = polyline(topSegs(segs), 0.3);
    ctx.strokeStyle = C.ghost;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    for (const sg of [1, -1]) {
      ctx.beginPath();
      pts.forEach(([x, r], k) => {
        const X = this.sx(fr.xToZ(x)), Y = this.sy(sg * r);
        if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  drawErrors(ctx, C, fr) {
    ctx.fillStyle = 'rgba(220,38,38,.28)';
    ctx.strokeStyle = C.err;
    for (const e of this.errors) {
      const za = fr.xToZ(e.x0 - 0.05), zb = fr.xToZ(e.x1 + 0.05);
      const x0 = this.sx(Math.min(za, zb)), x1 = this.sx(Math.max(za, zb));
      const w = Math.max(4, x1 - x0);
      ctx.fillRect(x0 - (w - (x1 - x0)) / 2, this.sy(30), w, 60 * this.scale);
    }
  }

  drawPath(ctx, C, su, mi, f) {
    const moves = su.moves;
    const lw = 1;
    const seg = (m, fEnd) => {
      if (m.k === 'G02' || m.k === 'G03') {
        const n = Math.max(4, Math.ceil(Math.abs(arcParam(m).d) * m.R * this.scale / 4));
        for (let j = 0; j <= n; j++) {
          const p = movePoint(m, (fEnd * j) / n);
          const X = this.sx(p.z), Y = this.sy(p.x / 2);
          if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
        }
      } else {
        const p = movePoint(m, fEnd);
        ctx.moveTo(this.sx(m.a.z), this.sy(m.a.x / 2));
        ctx.lineTo(this.sx(p.z), this.sy(p.x / 2));
      }
    };
    const last = Math.min(mi, moves.length - 1);
    ctx.lineWidth = lw;
    // 급속
    ctx.strokeStyle = C.rapid;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i <= last; i++) {
      const m = moves[i];
      if (m.k !== 'G00') continue;
      seg(m, i < mi ? 1 : f);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // 절삭
    ctx.strokeStyle = C.feed;
    ctx.beginPath();
    for (let i = 0; i <= last; i++) {
      const m = moves[i];
      if (m.k === 'G00' || m.k === 'DWELL' || m.k === 'STOP') continue;
      seg(m, i < mi ? 1 : f);
    }
    ctx.stroke();
  }

  // 공구 그림 (날끝 = 프로그램 위치)
  drawTool(ctx, C, tool, p) {
    const X = this.sx(p.z), Y = this.sy(p.x / 2), s = this.scale;
    const poly = (pts, fill) => {
      ctx.beginPath();
      pts.forEach(([z, r], k) => { const a = X + z * s, b = Y - r * s; if (k) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1; ctx.stroke();
    };
    if (tool === 5) {
      poly([[-1.5, 12], [4.5, 12], [4.5, 45], [-1.5, 45]], C.holder);
      poly([[0, 0], [3, 0], [3, 12], [0, 12]], C.insert);
    } else if (tool === 7) {
      poly([[-4, 6], [8, 6], [8, 40], [-4, 40]], C.holder);
      poly([[0, 0], [2.9, 5], [2.9, 7], [-2.9, 7], [-2.9, 5]], C.insert);
    } else if (tool === 1 || tool === 3) {
      if (tool === 1) {
        poly([[3, 6], [16, 6], [16, 42], [3, 42]], C.holder);
        poly([[0, 0], [7.97, 0.7], [8.67, 8.67], [0.7, 7.97]], C.insert);
      } else {
        poly([[4, 8], [16, 8], [16, 42], [4, 42]], C.holder);
        poly([[0, 0], [8.2, 5.7], [11.5, 13.5], [3.3, 7.8]], C.insert);
      }
    } else {
      // 공구 없음: 십자 표시
      ctx.strokeStyle = C.text; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X - 6, Y); ctx.lineTo(X + 6, Y); ctx.moveTo(X, Y - 6); ctx.lineTo(X, Y + 6); ctx.stroke();
    }
    // 날끝 점
    ctx.fillStyle = C.err;
    ctx.beginPath(); ctx.arc(X, Y, 2.2, 0, Math.PI * 2); ctx.fill();
  }
}
