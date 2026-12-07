// 모범 프로그램 자동 검증: 두 과정(기능사·산업기사)의 모든 도면 × 가공 순서(A: 나사쪽 먼저, B: 머리쪽 먼저)
import { COURSES, courseOf } from './course.js';
import { runJob } from './sim/runner.js';
import { gradeJob, gradeDrill } from './grade.js';
import { DRILLS } from './drills.js';
import { Machine } from './ops/model.js';
import { STEPS, stepById, demoKit } from './ops/steps.js';
import { Tracker, instantDriver, startSnap } from './ops/flow.js';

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
  // 기초 연습(친해지기) 정답 프로그램 + 빈칸 틀
  if (!only) {
    for (const dr of DRILLS) {
      let row;
      try {
        const job = runJob(dr, 'A', [dr.answer], dr.stock.grip);
        const g = gradeDrill(dr, job);
        const msgs = job.messages().filter((m) => m.level !== 'info');
        const fails = g.items.filter((i) => !i.ok).map((i) => `✗ ${i.group} ${i.label}: 목표 ${i.target} / 측정 ${i.measured}`);
        const shape = g.shapeErrors.map((e) => `✗ 형상 x${e.x0.toFixed(2)}~${e.x1.toFixed(2)} ${e.kind} ${(e.err * 2).toFixed(3)}(지름)`);
        const ms = msgs.map((m) => `[${m.level}] ${m.line + 1}행: ${m.text}`);
        const nBlank = (dr.template.match(/□/g) || []).length;
        const tplOk = nBlank === dr.blanks.length && dr.template.replace(/□/g, '') !== dr.answer;
        row = { no: `친해지기 ${dr.id}`, order: 'A', pass: g.pass && !msgs.some((m) => m.level === 'error') && tplOk, score: g.score,
          time: mmss(job.setups[0].total), detail: [...fails, ...shape, ...ms, tplOk ? '' : '빈칸 틀 이상'].filter(Boolean).join('\n'), warn: msgs.length };
      } catch (err) {
        row = { no: `친해지기 ${dr.id}`, order: 'A', pass: false, score: 0, time: '-', detail: 'EXCEPTION ' + (err && err.stack || err), warn: 0 };
      }
      results.push(row);
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${row.no}</td><td>한 번</td><td class="${row.pass ? 'ok' : 'ng'}">${row.pass ? '통과' : '실패'}</td><td>${row.score}</td><td>${row.time}</td><td><pre></pre></td>`;
      tr.querySelector('pre').textContent = row.detail;
      tbody.appendChild(tr);
    }
  }
  const nPass = results.filter((r) => r.pass).length;
  const nWarn = results.filter((r) => r.warn).length;
  sum.textContent = `통과 ${nPass} / ${results.length}  (경고 있는 경우 ${nWarn})  — ${((performance.now() - t0) / 1000).toFixed(1)}초`;
  const neg = only ? [] : negativeTests();
  const ops = only && !only.split(',').includes('op') ? null : await opsTests();
  window.__testResults = { pass: nPass, total: results.length, warnCases: nWarn, results, neg, ops };
}

// 기계 조작 연습: 단계마다 모션 대본을 그대로 실행하면 목표가 모두 체크되는지 + 틀린 조작을 잡아내는지
async function opsTests() {
  const tb = document.createElement('table');
  tb.innerHTML = '<caption style="text-align:left;font-weight:600;margin-top:20px">기계 조작 연습 — 모션 대본 검증</caption><thead><tr><th>소재·단계</th><th>결과</th><th>내용</th></tr></thead><tbody></tbody>';
  document.body.appendChild(tb);
  const out = [];
  const put = (name, ok, info, okText = '통과', ngText = '실패') => {
    out.push({ name, ok, info });
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${name}</td><td class="${ok ? 'ok' : 'ng'}">${ok ? okText : ngText}</td><td><pre></pre></td>`;
    tr.querySelector('pre').textContent = info;
    tb.tBodies[0].appendChild(tr);
  };
  const f3 = (um) => (um / 1000).toFixed(3);
  for (const stock of ['gn', 'sg']) {
    for (const st of STEPS) {
      let ok = false, info = '';
      try {
        const m = Machine.from(await startSnap(stock, st.i));
        const tr = new Tracker(st, m);
        const warns = [];
        await st.demo(instantDriver(m, (id) => { tr.update(); for (const x of m.msgs) if (x.kind !== 'info') warns.push(`${id}: ${x.text}`); }));
        ok = tr.done && !m.alarm && !warns.length;
        info = (tr.done ? '' : `목표 ${tr.cur + 1} "${st.goals[tr.cur].t}" 미완료 ${tr.bad || ''} `) + warns.join(' / ');
        if (ok) {
          info = `끝면 z ${m.face().toFixed(3)} · 상대 U ${f3(m.relU())} W ${f3(m.relW())}`;
          if (m.measured) info += ` · 실측 φ${m.measured.value.toFixed(2)}`;
          if (/^1[0-7]$/.test(st.id)) info += ' · 형상 ' + [1, 5, 7].map((t) => `${t}번 X${f3(m.geom[t].x)} Z${f3(m.geom[t].z)} (기대 X${f3(m.expectGeom(t).x)} Z${f3(m.expectGeom(t).z)})`).join(', ');
        }
      } catch (e) { info = 'EXCEPTION ' + (e && e.stack || e); }
      put(`${stock === 'gn' ? '기능사' : '산업기사'} ${st.id}`, ok, info);
    }
  }
  // 일부러 틀린 조작
  const { moveTip, touch } = demoKit;
  const at = async (id) => { const st = stepById(id); const m = Machine.from(await startSnap('gn', st.i)); return { st, m, tr: new Tracker(st, m) }; };
  const cases = [
    { name: '3: 터치 전에 W 오리진', id: '3', run: async (d) => { await d.press('key:POS'); await d.press('soft:REL'); await d.press('key:W'); await d.press('soft:ORIGIN'); await moveTip(d, 'X', 40); await touch(d, 'Z'); },
      expect: (m, tr) => !tr.done && /터치하기 전에/.test(tr.bad || '') },
    { name: '3: 주축 정지 상태로 터치 → 충돌', id: '3', run: async (d) => { await d.press('sp:STOP'); await moveTip(d, 'X', 40); await d.jog('Z', 100, -70); },
      expect: (m) => !!m.alarm && m.ev.some((e) => e.type === 'crash') },
    { name: '3: ×100 으로 그대로 터치 → 경고', id: '3', run: async (d) => { await moveTip(d, 'X', 40); const ws = []; d.m.act('hnd:mult:100'); d.m.act('hnd:axis:Z'); d.m.act('hnd:turn', -70); d.ws = d.m.msgs.map((x) => x.text).join(' '); },
      expect: (m, tr, d) => /×100 으로 닿았어요/.test(d.ws) },
    { name: '4: W −0.2 만 옮김 → 미완료', id: '4', run: async (d) => { await moveTip(d, 'X', 54); await d.jog('Z', 100, -2); await moveTip(d, 'X', -1); await moveTip(d, 'X', 54); await d.press('key:W'); await d.press('soft:ORIGIN'); },
      expect: (m, tr) => !tr.done },
    { name: '4: 끝면에 붙은 채 공구 교환 → 거부', id: '4', run: async (d) => { await d.press('tool'); d.ws = d.m.msgs.map((x) => x.text).join(' '); },
      expect: (m, tr, d) => m.tool === 3 && /부딪힐 수/.test(d.ws) },
    { name: '7: 주축 회전 중 뒤집기 → 거부', id: '7', run: async (d) => { await d.jog('Z', 100, 130); await d.press('flip'); },
      expect: (m) => !m.ev.some((e) => e.type === 'flip') },
    { name: '8: (0,0) 아닌 곳에서 X 입력', id: '8', run: async (d) => { await d.press('sp:STOP'); await d.press('measure'); await d.press('sp:CW'); await d.press('key:OFS'); await d.press('soft:WORK'); await d.type('X' + d.m.measured.value.toFixed(2)); await d.press('key:INPUT'); },
      expect: (m, tr) => !tr.done && /\(0,0\)/.test(tr.bad || '') },
    { name: '10: 형상 01번 줄에 C 입력', id: '10', run: async (d) => { await moveTip(d, 'X', 40); await touch(d, 'Z'); await d.press('key:OFS'); await d.press('soft:GEOM'); await d.press('key:Z'); await d.press('soft:CINP'); },
      expect: (m, tr) => !tr.done && /05번/.test(tr.bad || '') },
    { name: '10: 마모 화면에 C 입력', id: '10', run: async (d) => { await moveTip(d, 'X', 40); await touch(d, 'Z'); await d.press('key:OFS'); await d.press('soft:WEAR'); for (let i = 0; i < 4; i++) await d.press('key:DOWN'); await d.press('key:Z'); await d.press('soft:CINP'); },
      expect: (m, tr) => !tr.done && /마모/.test(tr.bad || '') },
    { name: '11: 깎지 않은 외경에 X 터치', id: '11', run: async (d) => { await moveTip(d, 'X', 56); await moveTip(d, 'Z', d.m.face() - 20); await touch(d, 'X'); },
      expect: (m, tr) => !tr.done && /깎지 않은 곳/.test(tr.bad || '') },
    { name: '17: 터치 전에 C 입력', id: '17', run: async (d) => { const c = d.m.cutOD(); await moveTip(d, 'X', c.r * 2 + 4); await moveTip(d, 'Z', d.m.face() - 3); await d.jog('X', 100, -40); await d.press('key:OFS'); await d.press('soft:GEOM'); await d.press('key:X'); await d.press('soft:CINP'); await touch(d, 'X'); },
      expect: (m, tr) => !tr.done && /터치하기 전에 C 입력/.test(tr.bad || '') },
    { name: '1: M04 로 실행', id: '1', run: async (d) => { await d.press('mode:MDI'); await d.press('key:PROG'); await d.type('S1000M04;'); await d.press('key:INPUT'); await d.press('cycle'); },
      expect: (m, tr) => !tr.done && /M03/.test(tr.bad || '') },
    { name: '18: 공구를 빼지 않고 T0505 → 거부', id: '18', run: async (d) => { await d.press('mode:MDI'); await d.press('key:PROG'); await d.type('T0505;'); await d.press('key:INPUT'); await d.press('cycle'); d.ws = d.m.msgs.map((x) => x.text).join(' '); },
      expect: (m, tr, d) => m.tool !== 5 && /부딪힐 수/.test(d.ws) },
    { name: '18: T05 (보정 번호 없이) 실행', id: '18', run: async (d) => { await d.jog('X', 100, 60); await d.press('mode:MDI'); await d.press('key:PROG'); await d.type('T05;'); await d.press('key:INPUT'); await d.type('G97S600M03;'); await d.press('key:INPUT'); await d.press('cycle'); },
      expect: (m, tr) => !tr.done && m.tool === 5 && /T0505/.test(tr.bad || '') },
    { name: '19: G00 으로 바닥까지 → 충돌', id: '19', run: async (d) => { await d.type('G00X52.Z-15.;'); await d.press('key:INPUT'); await d.type('G00X46.;'); await d.press('key:INPUT'); await d.press('cycle'); },
      expect: (m) => !!m.alarm && /G00/.test(m.alarm.text) },
    { name: '19: X46 소수점 빠짐 → 안내', id: '19', run: async (d) => { await d.type('G00X52.Z-15.;'); await d.press('key:INPUT'); await d.type('G01X46F0.07;'); await d.press('key:INPUT'); },
      expect: (m, tr) => !tr.done && /소수점/.test(tr.bad || '') },
    { name: '19: G04 없이 실행 → 미완료', id: '19', run: async (d) => { for (const l of ['G00X52.Z-15.;', 'G01X46.F0.07;', 'G00X52.;']) { await d.type(l); await d.press('key:INPUT'); } await d.press('cycle'); },
      expect: (m, tr) => !tr.done && /G04/.test(tr.bad || '') },
    { name: '19: G04 P1. (소수점) → 알람', id: '19', run: async (d) => { for (const l of ['G00X52.Z-15.;', 'G01X46.F0.07;', 'G04P1.;', 'G00X52.;']) { await d.type(l); await d.press('key:INPUT'); } await d.press('cycle'); },
      expect: (m, tr) => !tr.done && !!m.alarm && /소수점/.test(m.alarm.text) },
    { name: '20: 두 번째를 Z-10. 에서 → 폭 틀림', id: '20', run: async (d) => { for (const l of ['Z-10.;', 'G01X46.F0.07;', 'G04P1000;', 'G00X52.;']) { await d.type(l); await d.press('key:INPUT'); } await d.press('cycle'); },
      expect: (m, tr) => !tr.done && /Z-15 ~ Z-10/.test(tr.bad || '') },
  ];
  for (const c of cases) {
    let ok = false, info = '';
    try {
      const { m, tr } = await at(c.id);
      const d = instantDriver(m, () => tr.update());
      await c.run(d);
      tr.update();
      ok = !!c.expect(m, tr, d);
      info = `목표 ${tr.cur}/${tr.step.goals.length} ${tr.bad || ''} ${m.alarm ? '알람: ' + m.alarm.text : ''}`;
    } catch (e) { info = 'EXCEPTION ' + (e && e.stack || e); }
    put('틀린 조작 ' + c.name, ok, info, '잡아냄', '놓침');
  }
  return { pass: out.filter((r) => r.ok).length, total: out.length, results: out };
}

// 일부러 틀린 프로그램 → 채점기가 잡아내는지 확인
function negativeTests() {
  const d1 = COURSES.gn.drawings[0];
  const d7 = COURSES.gn.drawings[6];
  const s12 = COURSES.sg.drawings[11];    // 산업기사 12: 나사쪽에 R20 오목 원호 → Type II
  const P = (d) => (d.drill ? [d.answer] : [d.programs.A.first, d.programs.A.second]);
  const cases = [
    { name: 'G70 정삭 생략', d: d1, edit: ([a, b]) => [a.replace('G70 P10 Q100;', ''), b], expect: (g) => !g.pass && g.shapeErrors.some((e) => e.kind === '덜 깎임') },
    { name: '나사 피치 틀림', d: d1, edit: ([a, b]) => [a.replace(/F1\.5;/, 'F2.;'), b], expect: (g) => g.items.some((i) => i.label.includes('피치') && !i.ok) },
    { name: 'M03 누락', d: d1, edit: ([a, b]) => [a.replace('G96 S180 M03', 'G96 S180'), b], expect: (g, j) => j.alarm && /주축/.test(j.alarm.text) },
    { name: '소수점 누락(X52 Z2)', d: d1, edit: ([a, b]) => [a.replace('G00 X52. Z2.', 'G00 X52 Z2'), b], expect: (g, j) => j.alarm && j.messages().some((m) => /소수점/.test(m.text)) },
    { name: 'G00 으로 절삭', d: d1, edit: ([a, b]) => [a.replace('G01 X-1. F0.15', 'G00 X-1.'), b], expect: (g, j) => j.alarm && /급속/.test(j.alarm.text) },
    { name: '공구 선택 누락', d: d1, edit: ([a, b]) => [a.replace('T0101 (외경 황삭);', ''), b], expect: (g, j) => j.alarm && /공구/.test(j.alarm.text) },
    { name: '홈 가공 생략', d: d1, edit: ([a, b]) => [a.replace(/G01 X[\d.]+ F0\.07;/g, ''), b], expect: (g) => g.items.some((i) => i.group === '홈' && !i.ok) },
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
  // 기초 연습: 틀린 답을 잡아내는지
  const D = (id) => DRILLS.find((x) => x.id === id);
  cases.push(
    { name: '친해지기 r1 정삭 여유 없음(U0 W0)', d: D('r1'), drill: true, edit: ([a]) => [a.replace('U0.4 W0.1 F0.2', 'U0. W0. F0.2')], expect: (g) => !g.pass && g.items.some((i) => i.group === '정삭 여유' && !i.ok) },
    { name: '친해지기 r2 테이퍼 지름 소수점 누락(X34)', d: D('r2'), drill: true, edit: ([a]) => [a.replace('X34. Z-28.', 'X34 Z-28.')], expect: (g) => !g.pass },
    { name: '친해지기 f1 G70 안 함', d: D('f1'), drill: true, edit: ([a]) => [a.replace('G70 P10 Q100;', '')], expect: (g) => !g.pass && g.shapeErrors.some((e) => e.kind === '덜 깎임') },
    { name: '친해지기 f3 원호 방향 반대(G03→G02)', d: D('f3'), drill: true, edit: ([a]) => [a.replace('G03 X32. Z-14. R2.', 'G02 X32. Z-14. R2.')], expect: (g) => !g.pass },
    { name: '친해지기 g1 홈 위치 틀림(Z-10)', d: D('g1'), drill: true, edit: ([a]) => [a.replace('G00 X60. Z-13. M08', 'G00 X60. Z-10. M08')], expect: (g) => !g.pass },
    { name: '친해지기 g1 G04 P 소수점(P1.)', d: D('g1'), drill: true, edit: ([a]) => [a.replace('G04 P1000;', 'G04 P1.;')], expect: (g, j) => j.alarm && /소수점/.test(j.alarm.text) },
    { name: '친해지기 g1 G75 로 가공 → 채점 + 안내만', d: D('g1'), drill: true, edit: ([a]) => [a.replace(/G01 X24\. F0\.07;\s*G04 P1000;\s*G00 X32\.;/, 'G75 R0.5;\nG75 X24. Z-13. P1000 Q2500 F0.07;')], expect: (g, j) => g.pass && !j.alarm && j.messages().some((m) => m.level === 'info' && /G75/.test(m.text)) },
    { name: '친해지기 t1 골지름 얕음(X19.)', d: D('t1'), drill: true, edit: ([a]) => [a.replace('G76 X18.16', 'G76 X19.')], expect: (g) => g.items.some((i) => i.label.includes('골지름') && !i.ok) },
    { name: '친해지기 빈칸 남김', d: D('g2'), drill: true, edit: () => [D('g2').template], expect: (g, j) => !g.pass && !!j.setups[0].comp.alarm },
  );
  const out = [];
  for (const c of cases) {
    let ok = false, info = '';
    try {
      const texts = c.edit(P(c.d));
      const job = runJob(c.d, 'A', texts, c.grip || (c.drill ? c.d.stock.grip : courseOf(c.d).grip));
      const g = c.drill ? gradeDrill(c.d, job) : gradeJob(c.d, job);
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
