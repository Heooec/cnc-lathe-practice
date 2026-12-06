// 가공 작업(1차·2차 세팅) 실행 관리 — 애니메이션과 즉시 실행이 같이 사용
import { parseProgram } from '../nc/parser.js';
import { interpret, HOME } from '../nc/interp.js';
import { Material, frameOf, Executor, moveTime, movePoint, rpmOf } from './machine.js';
import { STOCK } from '../data/drawings.js';
import { makeRadiusFn } from '../geom.js';

export const SIDE_NAME = { A: '나사쪽', B: '머리쪽' };
export const sidesOf = (order) => (order === 'A' ? ['A', 'B'] : ['B', 'A']);
export const DEFAULT_GRIP = 20;

export function compile(text) {
  return interpret(parseProgram(text || ''));
}

// 1차 세팅 소재: 끝면 가공 여유 face1 만큼 Z+ 로 나와 있음 (소재 크기는 과정마다: dwg.stock)
export function stockFor(dwg, side) {
  const S = dwg.stock || STOCK;
  const m = new Material();
  const fr = frameOf(side, dwg.L);
  const xe = fr.zToX(S.face1);
  const xo = side === 'A' ? xe - S.len : xe + S.len;
  m.setStock(Math.min(xe, xo), Math.max(xe, xo), S.dia / 2);
  // 기초 연습(홈·나사): 이미 바깥지름이 깎인 소재에서 시작
  if (dwg.start && dwg.start.segs) {
    const R = makeRadiusFn(dwg.start.segs);
    for (let i = Math.max(0, Math.ceil(m.idx(0))); i < m.n; i++) {
      const x = m.xAt(i);
      if (x > dwg.L + 1e-9) break;
      if (m.r[i] > 0) m.r[i] = Math.min(m.r[i], R(x));
    }
  }
  return m;
}

export class Job {
  constructor(dwg, order, texts, grip = DEFAULT_GRIP) {
    this.dwg = dwg;
    this.order = order;
    this.grip = grip;
    // 기초 연습은 한 번 세팅(끝면 쪽)만
    const sides = dwg.drill ? ['A'] : sidesOf(order);
    this.setups = sides.map((side, i) => {
      const comp = compile(texts[i]);
      let t = 0;
      const tEnd = comp.moves.map((m) => (t += (m._t = moveTime(m))));
      return { side, idx: i, comp, moves: comp.moves, fr: frameOf(side, dwg.L), tEnd, total: t, ex: null };
    });
    this.reset();
  }

  reset() {
    this.mat = stockFor(this.dwg, this.setups[0].side);
    this.alarm = null;
    this.done = false;
    this.time = 0;
    this.threads = [];
    for (const su of this.setups) { su.ex = null; su.mat0 = null; su.finished = false; }
    this.startSetup(0);
  }

  startSetup(i) {
    const su = this.setups[i];
    su.mat0 = this.mat.clone();
    su.ex = new Executor(this.mat, su.fr, this.grip, su.moves, { threads: this.threads });
    this.threads = su.ex.threads;
    this.si = i;
    this.mi = 0;
    this.f = 0;
  }

  get setup() { return this.setups[this.si]; }
  get ex() { return this.setup.ex; }

  // 기계 시간 dt(초) 만큼 진행. 이벤트: null | 'block' | 'stop' | 'flip' | 'alarm' | 'done'
  run(dt, { singleBlock = false, stopAtM00 = true } = {}) {
    while (!this.done && !this.alarm) {
      const su = this.setup;
      if (this.mi >= su.moves.length) {
        su.finished = true;
        if (su.comp.alarm) {
          this.alarm = { si: this.si, line: su.comp.alarm.line, text: su.comp.alarm.text, src: 'nc' };
          return 'alarm';
        }
        if (this.si + 1 < this.setups.length) { this.startSetup(this.si + 1); return 'flip'; }
        this.done = true;
        return 'done';
      }
      const m = su.moves[this.mi];
      if (m.k === 'STOP') {
        this.mi++; this.f = 0;
        if (stopAtM00 && !m.opt) return 'stop';
        continue;
      }
      const T = m._t || 0;
      let f1;
      if (T <= 1e-9) f1 = 1;
      else {
        const remain = T * (1 - this.f);
        if (dt >= remain) { f1 = 1; dt -= remain; this.time += remain; }
        else { f1 = this.f + dt / T; this.time += dt; dt = 0; }
      }
      const res = su.ex.advance(this.mi, this.f, f1);
      if (res) {
        this.f = res.frac;
        this.alarm = { si: this.si, line: m.line, text: res.alarm, src: 'sim' };
        return 'alarm';
      }
      this.f = f1;
      if (f1 >= 1) {
        this.mi++; this.f = 0;
        if (singleBlock) {
          const nx = su.moves[this.mi];
          if (!nx || nx.line !== m.line) return 'block';
        }
      }
      if (dt <= 0) return null;
    }
    return this.alarm ? 'alarm' : 'done';
  }

  // 끝까지 즉시 실행
  finish() {
    let ev;
    do { ev = this.run(Infinity, { stopAtM00: false }); } while (ev === 'flip');
    return ev;
  }

  // 현재 공구 위치 (지름 X, Z)
  pos() {
    const su = this.setup;
    const m = su.moves[this.mi];
    if (m) return movePoint(m, this.f);
    const last = su.moves[su.moves.length - 1];
    return last ? { ...last.b } : { ...HOME };
  }

  // 현재 상태 (DRO 용)
  state() {
    const su = this.setup;
    const m = su.moves[Math.min(this.mi, su.moves.length - 1)];
    const p = this.pos();
    const s = m ? m.s : null;
    return {
      setup: this.si, side: su.side, x: p.x, z: p.z,
      line: m ? m.line : null,
      kind: m ? m.k : null,
      tool: s ? s.tool : 0,
      rpm: s ? Math.round(rpmOf(s, Math.abs(p.x))) : 0,
      feed: m ? (m.k === 'THR' ? m.lead : s.F) : 0,
      feedRev: s ? s.feedRev : true,
      sp: s ? s.sp : 0,
      cool: s ? s.cool : false,
      time: this.time,
      setupTime: su.total,
    };
  }

  // 모든 메시지 (NC 해석 + 실행 경고 + 알람)
  messages() {
    const out = [];
    this.setups.forEach((su, i) => {
      for (const m of su.comp.msgs) out.push({ ...m, si: i });
      if (su.ex) for (const m of su.ex.warns) out.push({ ...m, si: i });
    });
    if (this.alarm && this.alarm.src === 'sim') out.push({ level: 'error', line: this.alarm.line, text: this.alarm.text, si: this.alarm.si });
    return out;
  }
}

export function runJob(dwg, order, texts, grip = DEFAULT_GRIP) {
  const job = new Job(dwg, order, texts, grip);
  job.finish();
  return job;
}
