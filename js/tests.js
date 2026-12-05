// 모범 프로그램 자동 검증: 두 과정(기능사·산업기사)의 모든 도면 × 가공 순서(A: 나사쪽 먼저, B: 머리쪽 먼저)
import { COURSES, courseOf } from './course.js';
import { runJob } from './sim/runner.js';
import { gradeJob } from './grade.js';

const tbody = document.querySelector('#tbl tbody');
const sum = document.querySelector('#sum');
const results = [];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

async function main() {
  // ?d=1,7 → 기능사 1·7번, ?d=sg12 → 산업기사 12번 (섞어도 됨)
  const only = new URLSearchParams(location.search).get('d');
  const all = [...COURSES.gn.drawings, ...COURSES.sg.drawings];
  const list = only ? all.filter((d) => only.split(',').includes(d.key)) : all;
  const label = (d) => (d.course === 'gn' ? String(d.no) : `산업 ${d.no}`);
  const t0 = performance.now();
  for (const dwg of list) {
    for (const order of ['A', 'B']) {
      const p = dwg.programs[order];
      let row;
      try {
        const job = runJob(dwg, order, [p.first, p.second], courseOf(dwg).grip);
        const g = gradeJob(dwg, job);
        const msgs = job.messages().filter((m) => m.level !== 'info');
        const fails = g.items.filter((i) => !i.ok).map((i) => `✗ ${i.group} ${i.label} ${i.pos || ''}: 목표 ${i.target} / 측정 ${i.measured} ${i.note || ''}`);
        const shape = g.shapeErrors.map((e) => `✗ 형상 x${e.x0.toFixed(2)}~${e.x1.toFixed(2)} ${e.kind} ${(e.err * 2).toFixed(3)}(지름)`);
        const ms = msgs.map((m) => `[${m.level}] ${m.si + 1}차 ${m.line + 1}행: ${m.text}`);
        row = { no: label(dwg), order, pass: g.pass && !msgs.some((m) => m.level === 'error'), score: g.score,
          time: job.setups.map((s) => mmss(s.total)).join(' / '), detail: [...fails, ...shape, ...ms].join('\n'), warn: msgs.length };
      } catch (err) {
        row = { no: label(dwg), order, pass: false, score: 0, time: '-', detail: 'EXCEPTION ' + (err && err.stack || err), warn: 0 };
      }
      results.push(row);
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${row.no}</td><td>${row.order === 'A' ? '나사쪽 먼저' : '머리쪽 먼저'}</td><td class="${row.pass ? 'ok' : 'ng'}">${row.pass ? '통과' : '실패'}</td><td>${row.score}</td><td>${row.time}</td><td><pre></pre></td>`;
      tr.querySelector('pre').textContent = row.detail;
      tbody.appendChild(tr);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const nPass = results.filter((r) => r.pass).length;
  const nWarn = results.filter((r) => r.warn).length;
  sum.textContent = `통과 ${nPass} / ${results.length}  (경고 있는 경우 ${nWarn})  — ${((performance.now() - t0) / 1000).toFixed(1)}초`;
  const neg = only ? [] : negativeTests();
  window.__testResults = { pass: nPass, total: results.length, warnCases: nWarn, results, neg };
}

// 일부러 틀린 프로그램 → 채점기가 잡아내는지 확인
function negativeTests() {
  const d1 = COURSES.gn.drawings[0];
  const d7 = COURSES.gn.drawings[6];
  const s12 = COURSES.sg.drawings[11];    // 산업기사 12: 나사쪽에 R20 오목 원호 → Type II
  const P = (d) => [d.programs.A.first, d.programs.A.second];
  const cases = [
    { name: 'G70 정삭 생략', d: d1, edit: ([a, b]) => [a.replace('G70 P10 Q100;', ''), b], expect: (g) => !g.pass && g.shapeErrors.some((e) => e.kind === '덜 깎임') },
    { name: '나사 피치 틀림', d: d1, edit: ([a, b]) => [a.replace(/F1\.5;/, 'F2.;'), b], expect: (g) => g.items.some((i) => i.label.includes('피치') && !i.ok) },
    { name: 'M03 누락', d: d1, edit: ([a, b]) => [a.replace('G96 S180 M03', 'G96 S180'), b], expect: (g, j) => j.alarm && /주축/.test(j.alarm.text) },
    { name: '소수점 누락(X52 Z2)', d: d1, edit: ([a, b]) => [a.replace('G00 X52. Z2.', 'G00 X52 Z2'), b], expect: (g, j) => j.alarm && j.messages().some((m) => /소수점/.test(m.text)) },
    { name: 'G00 으로 절삭', d: d1, edit: ([a, b]) => [a.replace('G01 X-1. F0.15', 'G00 X-1.'), b], expect: (g, j) => j.alarm && /급속/.test(j.alarm.text) },
    { name: '공구 선택 누락', d: d1, edit: ([a, b]) => [a.replace('T0101 (외경 황삭);', ''), b], expect: (g, j) => j.alarm && /공구/.test(j.alarm.text) },
    { name: '홈 가공 생략', d: d1, edit: ([a, b]) => [a.replace(/G75 X[^;]*;/, ''), b], expect: (g) => g.items.some((i) => i.group === '홈' && !i.ok) },
    { name: '척 물림 70mm', d: d1, grip: 70, edit: (p) => p, expect: (g, j) => j.alarm && /척/.test(j.alarm.text) },
    { name: 'Type II 에 W0.1', d: d7, edit: ([a, b]) => [a.replace(/(G71 P10 Q100 U0\.4) W0\. /, '$1 W0.1 '), b], expect: (g, j) => !g.pass && j.messages().some((m) => /Type II/.test(m.text)) },
    { name: 'G76 P 소수점', d: d1, edit: ([a, b]) => [a.replace('P920', 'P0.92'), b], expect: (g, j) => j.alarm && /소수점/.test(j.alarm.text) },
    { name: '골지름 너무 깊음', d: d1, edit: ([a, b]) => [a.replace('G76 X26.16', 'G76 X25.'), b], expect: (g) => g.items.some((i) => i.label.includes('골지름') && !i.ok) },
    { name: '2차 단면 생략(길이 초과)', d: d1, edit: ([a, b]) => [a, b.replace(/G94 X-1\.[^]*?Z0\.;/, '')], expect: (g, j) => !g.pass },
    { name: '산업 12 오목 원호를 Type I 로', d: s12, edit: ([a, b]) => [a.replace('N10 G00 X0. W0.;', 'N10 G00 X0.;'), b], expect: (g, j) => j.alarm && /Type I/.test(j.alarm.text) },
    { name: '산업 12 나사 끝이 단차 속(Z-23)', d: s12, edit: ([a, b]) => [a.replace('G76 X13.54 Z-15.', 'G76 X13.54 Z-23.'), b], expect: (g, j) => j.alarm && /나사 바이트/.test(j.alarm.text) },
    { name: '산업 12 나사 외경 공차 밖(φ16)', d: s12, edit: ([a, b]) => [a.replace('X15.85 Z-1.;', 'X16. Z-1.;'), b], expect: (g) => !g.pass },
  ];
  const tb = document.createElement('table');
  tb.innerHTML = '<thead><tr><th>틀린 프로그램</th><th>잡아냄?</th><th>내용</th></tr></thead><tbody></tbody>';
  document.body.append(Object.assign(document.createElement('h2'), { textContent: '채점기 확인 (틀린 프로그램을 잡아내야 함)' }), tb);
  const out = [];
  for (const c of cases) {
    let ok = false, info = '';
    try {
      const texts = c.edit(P(c.d));
      const job = runJob(c.d, 'A', texts, c.grip || courseOf(c.d).grip);
      const g = gradeJob(c.d, job);
      ok = !!c.expect(g, job);
      info = (job.alarm ? `알람: ${job.alarm.text}` : `점수 ${g.score}, ${g.items.filter((i) => !i.ok).map((i) => i.label).join(', ')} ${g.shapeErrors.length ? '형상오류 ' + g.shapeErrors.length : ''}`);
    } catch (e) { info = 'EXCEPTION ' + e; }
    out.push({ name: c.name, ok, info });
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${c.name}</td><td class="${ok ? 'ok' : 'ng'}">${ok ? '잡아냄' : '놓침'}</td><td></td>`;
    tr.lastChild.textContent = info;
    tb.tBodies[0].appendChild(tr);
  }
  return out;
}
main();
