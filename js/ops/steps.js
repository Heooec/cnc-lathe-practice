// CNC 선반 기계 조작 연습 — 단계 정의 (매뉴얼 1~17번)
//   goals: 순서대로 보여 주는 할 일. ok(m, E, S) 가 참이 되면 체크 (m 지금 기계, E 이 단계 사건, S 단계 시작 때 기계)
//   hint(m): 힌트로 반짝일 조작 id 목록, bad(m, E, S): 잘못한 것이 보이면 안내 문장
//   demo(d): 모션 보기 대본 (같은 대본으로 '단계 시작 상태'도 만든다)
import { TOOL_INFO } from './model.js';

const p2 = (n) => String(n).padStart(2, '0');
const lastEv = (E, f, before = E.length) => { for (let i = Math.min(before, E.length) - 1; i >= 0; i--) if (f(E[i])) return { e: E[i], i }; return null; };
export const keyId = (ch) => (ch === ';' ? 'key:EOB' : 'key:' + ch);
const f3 = (um) => (um / 1000).toFixed(3);

// ---------- 힌트 도우미
const typeHint = (target) => (m) => {
  if (!target.startsWith(m.buf)) return ['key:CAN'];
  const ch = target[m.buf.length];
  return ch ? [keyId(ch)] : [];
};
function hndHint(m, axis, touch) {
  if (m.mode !== 'HND') return ['mode:HND'];
  if (m.hnd.axis !== axis) return ['hnd:axis:' + axis];
  if (touch) {
    const g = m.gap(axis);
    if (g != null) {
      const want = g > 1000 ? 100 : g > 60 ? 10 : 1;
      if (m.hnd.mult !== want) return ['hnd:mult:' + want];
    }
  }
  return ['hnd:wheel'];
}
const posHint = (m) => (m.screen !== 'POS' ? ['key:POS'] : m.posTab === 'ABS' ? ['soft:REL'] : []);
const originHint = (ax) => (m) => posHint(m).concat(m.screen === 'POS' && m.posTab !== 'ABS' ? (m.buf === ax ? ['soft:ORIGIN'] : [m.buf ? 'key:CAN' : 'key:' + ax]) : []);
const geomHint = (row) => (m) => (m.screen !== 'OFS' ? ['key:OFS'] : m.ofsTab !== 'GEOM' ? ['soft:GEOM'] : m.ofsCur !== row ? [m.ofsCur > row ? 'key:UP' : 'key:DOWN'] : []);
const cinpHint = (row, ax) => (m) => { const g = geomHint(row)(m); return g.length ? g : m.buf === ax ? ['soft:CINP'] : [m.buf ? 'key:CAN' : 'key:' + ax]; };

// ---------- 모션 대본 도우미
async function moveBy(d, axis, um) {
  const s = Math.sign(um);
  let r = Math.abs(Math.round(um));
  for (const k of [100, 10, 1]) { const n = Math.floor(r / k); if (n) { await d.jog(axis, k, s * n); r -= n * k; } }
}
const moveTip = (d, axis, mm) => { const p = d.m.tip(); return moveBy(d, axis, Math.round(mm * 1000) - Math.round((axis === 'X' ? p.d : p.z) * 1000)); };
async function touch(d, axis) {
  let g = d.m.gap(axis);
  if (g == null) throw new Error('닿을 곳이 없습니다');
  if (g > 600) await d.jog(axis, 100, -Math.floor((g - 500) / 100));
  g = d.m.gap(axis);
  if (g > 40) await d.jog(axis, 10, -Math.floor((g - 30) / 10));
  g = d.m.gap(axis);
  await d.say('닿기 직전 — ×1 로 한 칸씩 (0.001 mm)');
  if (g > 0) await d.jog(axis, 1, -g);
}
async function posOrigin(d, ax) {
  await d.press('key:POS');
  await d.press('soft:REL');
  await d.press('key:' + ax);
  await d.press('soft:ORIGIN');
}

// ---------- 단계 묶음
function stepZTouch(id, label, side2) {
  return {
    id, label, grp: 2, title: (side2 ? '[반대쪽] ' : '') + '끝면(Z) 터치 → W 오리진',
    manual: 'Z 축 표면 터치 → POS → 상대좌표 → "W" → 오리진',
    text: '3번 공구 날끝을 끝면에 살짝 대어(터치) 그 자리를 상대 좌표 W 0 으로 정합니다. 멀리서는 ×100, 가까워지면 ×10, 닿기 직전에는 ×1 로 천천히. 칩이 살짝 나면 멈춥니다.',
    goals: [
      { t: '핸들 X 로 날끝을 끝면 앞으로 (지름 40 근처, 외경보다 아래)', hint: (m) => hndHint(m, 'X'),
        ok: (m) => { const p = m.tip(); return !!p && p.r < m.rAt(m.face() - 0.5) - 1 && p.z > m.face() - 0.01; } },
      { t: '핸들 Z(−) 로 끝면에 살짝 터치 — 칩이 날 때까지', hint: (m) => hndHint(m, 'Z', true),
        ok: (m, E) => E.some((e) => e.type === 'touch' && e.axis === 'Z' && e.dir < 0 && e.tool === 3) },
      { t: 'POS → [상대] 화면', hint: posHint, ok: (m) => m.screen === 'POS' && m.posTab !== 'ABS' },
      { t: '"W" (SHIFT → Z) → [오리진]  (W 가 0.000 이 됨)', hint: originHint('W'),
        ok: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'W'); if (!o) return false; const t = lastEv(E, (e) => e.type === 'touch' && e.axis === 'Z', o.i); return !!t && t.e.mz === o.e.mz; },
        bad: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'W'); return o && !lastEv(E, (e) => e.type === 'touch' && e.axis === 'Z', o.i) ? '터치하기 전에 W 오리진을 했어요. 끝면에 터치한 뒤, Z 를 움직이지 말고 다시 W → [오리진].' : null; } },
    ],
    async demo(d) {
      await d.say('핸들 모드 — X 축 ×100 으로 날끝을 끝면 앞(지름 40)으로');
      await moveTip(d, 'X', 40);
      await d.say('Z 축으로 바꿔 끝면에 다가갑니다 (×100 → ×10 → ×1)');
      await touch(d, 'Z');
      await d.say('칩이 살짝! 터치 완료 → POS → 상대 → SHIFT+Z (W) → 오리진');
      await posOrigin(d, 'W');
    },
  };
}
function stepZCut(id, label, side2) {
  return {
    id, label, grp: 2, title: (side2 ? '[반대쪽] ' : '') + 'Z −0.3 끝면 깎기 → W 오리진',
    manual: 'Z 축 "-0.3" 절삭 → POS → 상대좌표 → "W" → 오리진',
    text: '날끝을 외경 위로 올린 뒤 Z 를 −0.3 (W −0.300) 옮기고, X 를 내려 끝면을 가운데(X0 아래)까지 깎습니다. 깎은 끝면이 진짜 기준면이므로 다시 W 오리진.',
    goals: [
      { t: '핸들 X(+) 로 날끝을 외경 위로 올리기', hint: (m) => hndHint(m, 'X'),
        ok: (m) => { const p = m.tip(); return !!p && p.r > m.maxR() + 0.3; } },
      { t: 'Z 를 −0.3 이동 (상대 W −0.300)', hint: (m) => hndHint(m, 'Z'), ok: (m) => m.relW() === -300 },
      { t: 'X(−) 를 내려 끝면을 가운데까지 깎기', hint: (m) => hndHint(m, 'X'), ok: (m, E, S) => m.face() <= S.face() - 0.25 },
      { t: 'X(+) 로 공구 빼기 (Z 는 그대로)', hint: (m) => hndHint(m, 'X'),
        ok: (m, E, S) => m.face() <= S.face() - 0.25 && m.tip().r > m.maxR() + 0.2 },
      { t: '"W" (SHIFT → Z) → [오리진]  (깎은 끝면이 W 0)', hint: originHint('W'),
        ok: (m, E) => E.some((e) => e.type === 'origin' && e.axis === 'W' && Math.abs(e.before + 300) <= 5 && Math.abs(e.face * 1000 - e.mz) <= 3),
        bad: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'W'); if (!o) return null; if (Math.abs(o.e.face * 1000 - o.e.mz) > 3) return '날끝이 깎은 끝면 위치가 아닐 때 오리진을 했어요. 끝면을 다 깎은 그 Z 에서 W → [오리진] 하세요.'; if (Math.abs(o.e.before + 300) > 5) return `W 가 −0.300 이 아니었어요 (${f3(o.e.before)}). [이 단계 처음부터] 로 다시 해 보세요.`; return null; } },
    ],
    async demo(d) {
      await d.say('X 를 올려 날끝을 외경 위로');
      await moveTip(d, 'X', 54);
      await d.say('Z 를 −0.3 (×100 으로 3칸) → W −0.300');
      await moveBy(d, 'Z', -300 - d.m.relW());
      await d.say('X 를 내려 끝면을 가운데까지 깎습니다');
      await moveTip(d, 'X', -1);
      await d.say('X 를 올려 공구를 빼고 (Z 는 그대로)');
      await moveTip(d, 'X', 54);
      await d.say('POS → 상대 → SHIFT+Z (W) → 오리진');
      await posOrigin(d, 'W');
    },
  };
}
function stepXTouch(id, label, side2) {
  return {
    id, label, grp: 2, title: (side2 ? '[반대쪽] ' : '') + '외경(X) 터치 → U 오리진',
    manual: 'X 축 표면 터치 → POS → 상대좌표 → "U" → 오리진',
    text: '날끝을 끝면에서 3~5 mm 왼쪽, 외경 위에 두고 X 를 내려 외경에 살짝 터치합니다. 그 자리를 상대 좌표 U 0 으로.',
    goals: [
      { t: '핸들 Z(−) 로 날끝을 끝면에서 3~5 mm 왼쪽으로 (외경 위에서)', hint: (m) => hndHint(m, 'Z'),
        ok: (m) => { const p = m.tip(); return !!p && p.z < m.face() - 2 && p.z > m.face() - 15 && p.r > m.rAt(p.z); } },
      { t: '핸들 X(−) 로 외경에 살짝 터치', hint: (m) => hndHint(m, 'X', true),
        ok: (m, E) => E.some((e) => e.type === 'touch' && e.axis === 'X' && e.dir < 0 && e.tool === 3) },
      { t: 'POS → [상대] 화면', hint: posHint, ok: (m) => m.screen === 'POS' && m.posTab !== 'ABS' },
      { t: '"U" (SHIFT → X) → [오리진]  (U 가 0.000 이 됨)', hint: originHint('U'),
        ok: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'U'); if (!o) return false; const t = lastEv(E, (e) => e.type === 'touch' && e.axis === 'X', o.i); return !!t && t.e.mx === o.e.mx; },
        bad: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'U'); return o && !lastEv(E, (e) => e.type === 'touch' && e.axis === 'X', o.i) ? '외경에 터치하기 전에 U 오리진을 했어요. 터치한 뒤 X 를 움직이지 말고 다시 U → [오리진].' : null; } },
    ],
    async demo(d) {
      await d.say('Z 를 끝면에서 4 mm 왼쪽으로 (날끝은 외경 위)');
      await moveBy(d, 'Z', Math.round((d.m.face() - 4) * 1000) - d.m.mz);
      await d.say('X 를 내려 외경에 터치 (×100 → ×10 → ×1)');
      await touch(d, 'X');
      await d.say('터치 완료 → POS → 상대 → SHIFT+X (U) → 오리진');
      await posOrigin(d, 'U');
    },
  };
}
function stepXCut(id, label, side2) {
  return {
    id, label, grp: 2, title: (side2 ? '[반대쪽] ' : '') + 'X −0.3 외경 깎기 → U 오리진',
    manual: 'X 축 "-0.3" 절삭 → POS → 상대좌표 → "U" → 오리진',
    text: 'Z 를 끝면 밖으로 뺀 뒤 X 를 −0.3 (U −0.300, 지름) 옮기고 Z 를 왼쪽으로 5~10 mm 움직여 외경을 깎습니다. 이 깎은 지름을 나중에 캘리퍼스로 잽니다.',
    goals: [
      { t: '핸들 Z(+) 로 끝면 밖(오른쪽)으로', hint: (m) => hndHint(m, 'Z'), ok: (m) => m.tip().z > m.face() + 0.5 },
      { t: 'X 를 −0.3 이동 (상대 U −0.300)', hint: (m) => hndHint(m, 'X'), ok: (m) => m.relU() === -300 },
      { t: 'Z(−) 로 5~10 mm 깎기', hint: (m) => hndHint(m, 'Z'),
        ok: (m) => { const c = m.cutOD(); return !!c && c.len >= 5 && Math.abs(c.r * 2000 - (m.rel.x0 - 300)) <= 3; } },
      { t: 'Z(+) 로 빼기 (X 는 그대로)', hint: (m) => hndHint(m, 'Z'),
        ok: (m) => { const c = m.cutOD(); return !!c && c.len >= 5 && m.tip().z > m.face() + 0.5; } },
      { t: '"U" (SHIFT → X) → [오리진]  (깎은 지름이 U 0)', hint: originHint('U'),
        ok: (m, E) => E.some((e) => e.type === 'origin' && e.axis === 'U' && Math.abs(e.before + 300) <= 5 && e.cut && e.cut.len >= 5 && Math.abs(e.cut.r * 2000 - e.mx) <= 3),
        bad: (m, E) => { const o = lastEv(E, (e) => e.type === 'origin' && e.axis === 'U'); if (!o) return null; if (!o.e.cut || o.e.cut.len < 5) return '외경을 5 mm 이상 깎은 뒤에 U 오리진을 하세요.'; if (Math.abs(o.e.cut.r * 2000 - o.e.mx) > 3) return '깎은 지름과 날끝 X 가 달라요. 깎은 뒤 X 를 움직이지 말고 U → [오리진].'; return null; } },
    ],
    async demo(d) {
      await d.say('Z 를 끝면 밖(+2 mm)으로');
      await moveBy(d, 'Z', Math.round((d.m.face() + 2) * 1000) - d.m.mz);
      await d.say('X 를 −0.3 (×100 으로 3칸) → U −0.300');
      await moveBy(d, 'X', -300 - d.m.relU());
      await d.say('Z 를 왼쪽으로 8 mm — 외경을 깎습니다');
      await d.jog('Z', 100, -100);
      await d.say('Z 를 오른쪽으로 빼고 (X 는 그대로)');
      await d.jog('Z', 100, 100);
      await d.say('POS → 상대 → SHIFT+X (U) → 오리진');
      await posOrigin(d, 'U');
    },
  };
}
function stepIndex(id, T) {
  return {
    id, label: id, grp: 4, title: `${T}번 공구 교환`, manual: `${T}번 공구 교환`,
    text: '공구대가 돌 때 다른 공구가 공작물에 닿지 않도록 공구를 먼저 빼고 [공구 교환] 버튼을 눌러 공구를 바꿉니다. 외경에 닿아 있으면 X(+) 로 먼저 조금 뺀 뒤 Z(+) 로 빼야 외경이 긁히지 않습니다.',
    goals: [
      { t: '핸들로 공구 빼기 — 외경에 닿아 있으면 X(+) 먼저, 그다음 Z(+)', hint: (m) => { const p = m.tip(); return p && p.z < m.face() && p.r < m.maxR() + 0.5 ? hndHint(m, 'X') : hndHint(m, 'Z'); },
        ok: (m) => m.clearAll(2) || m.tool === T },
      { t: `[공구 교환] → T${p2(T)} ${TOOL_INFO[T].name}`, hint: () => ['tool'], ok: (m) => m.tool === T },
    ],
    async demo(d) {
      const p = d.m.tip();
      if (p && p.z < d.m.face()) { await d.say('외경에 닿아 있으니 X 를 먼저 조금 올리고'); await d.jog('X', 100, 20); }
      await d.say('Z 를 + 쪽으로 10 mm 빼서 공구대가 돌 자리를 만듭니다');
      await d.jog('Z', 100, 100);
      await d.say(`[공구 교환] 을 눌러 ${T}번 공구가 올 때까지`);
      for (let k = 0; k < 8 && d.m.tool !== T; k++) await d.press('tool');
      if (d.m.tool !== T) throw new Error('공구 교환 안 됨');
    },
  };
}
function stepZOffset(id, T) {
  const thread = TOOL_INFO[T].kind === 'thread';
  return {
    id, label: id, grp: 4, title: `${T}번 공구 Z 터치 → 형상 Z (C 입력)`,
    manual: 'Z 축 터치 → OFFSET → 형상 → "Z" → C 입력',
    text: `${T}번 공구로 깎아 둔 끝면에 터치하고, 그 자리의 상대 좌표 W 값을 형상 옵셋 ${p2(T)}번 Z 에 넣습니다 (Z → [C 입력]).` + (thread ? ' 나사 바이트는 날끝을 깎은 외경 바로 아래(끝면 모서리)에 두고 Z 로 터치합니다.' : TOOL_INFO[T].kind === 'groove' ? ' 홈 바이트는 척 쪽(왼쪽) 날이 기준이라, 왼쪽 날이 끝면에 닿습니다.' : ''),
    goals: [
      { t: '주축 정회전(CW) 확인', hint: () => ['sp:CW'], ok: (m) => m.sp.dir === 1 },
      thread
        ? { t: '핸들 X 로 날끝을 깎은 외경 바로 아래로 (지름으로 0.01~0.05 작게)', hint: (m) => hndHint(m, 'X'),
          ok: (m) => { const c = m.cutOD(), p = m.tip(); return !!c && p.r < c.r - 0.0004 && p.r > c.r - 0.03 && p.z > m.face(); } }
        : { t: '핸들 X 로 날끝을 끝면 앞으로 (외경보다 아래)', hint: (m) => hndHint(m, 'X'),
          ok: (m) => { const p = m.tip(); return p.r < m.rAt(m.face() - 0.5) - 1 && p.z > m.face() - 0.01; } },
      { t: '핸들 Z(−) 로 끝면에 살짝 터치', hint: (m) => hndHint(m, 'Z', true),
        ok: (m, E) => E.some((e) => e.type === 'touch' && e.axis === 'Z' && e.dir < 0 && e.tool === T) },
      { t: `OFFSET → [형상] → 커서를 ${p2(T)}번으로 (↑↓)`, hint: geomHint(T), ok: (m) => m.screen === 'OFS' && m.ofsTab === 'GEOM' && m.ofsCur === T },
      { t: '"Z" → [C 입력]', hint: cinpHint(T, 'Z'),
        ok: (m, E) => cinOk(m, E, T, 'Z', zTouch(T)),
        bad: (m, E) => cinBad(m, E, T, 'Z', zTouch(T)) },
    ],
    async demo(d) {
      await d.say(thread ? '나사 바이트: 날끝을 끝면 모서리 높이로' : '날끝을 끝면 앞(외경보다 아래)으로');
      const c = d.m.cutOD();
      await moveTip(d, 'X', thread ? c.r * 2 - 0.02 : 40);
      await d.say('Z 로 끝면에 터치 (×100 → ×10 → ×1)');
      await touch(d, 'Z');
      await d.say(`OFFSET → 형상 → 커서 ${p2(T)}번 → Z → C 입력`);
      await d.press('key:OFS');
      await d.press('soft:GEOM');
      for (let k = 0; k < 8 && d.m.ofsCur !== T; k++) await d.press(d.m.ofsCur > T ? 'key:UP' : 'key:DOWN');
      await d.press('key:Z');
      await d.press('soft:CINP');
    },
  };
}
function stepXOffset(id, T) {
  return {
    id, label: id, grp: 4, title: `${T}번 공구 X 터치 → 형상 X (C 입력)`,
    manual: 'X 축 터치 → OFFSET → 형상 → "X" → C 입력',
    text: `${T}번 공구로 깎아 둔 외경(φ, U 0 인 지름)에 터치하고, 상대 좌표 U 값을 형상 옵셋 ${p2(T)}번 X 에 넣습니다 (X → [C 입력]). 깎지 않은 소재 외경에 대면 0.3 mm 틀어집니다.`,
    goals: [
      { t: '날을 깎은 외경 위로 (끝면에서 1~3 mm 왼쪽)', hint: (m) => { const p = m.tip(); return p.r <= m.maxR() ? hndHint(m, 'X') : hndHint(m, 'Z'); },
        ok: (m) => m.overCut(T) && m.tip().r > m.cutOD().r },
      { t: '핸들 X(−) 로 깎은 외경에 살짝 터치', hint: (m) => hndHint(m, 'X', true),
        ok: (m, E) => E.some((e) => e.type === 'touch' && e.axis === 'X' && e.dir < 0 && e.tool === T && e.onCut),
        bad: (m, E) => (E.some((e) => e.type === 'touch' && e.axis === 'X' && e.tool === T && !e.onCut) ? '깎지 않은 곳에 터치했어요. 끝면 가까이 깎아 둔 외경(φ' + (m.cutOD() ? (m.cutOD().r * 2).toFixed(2) : '') + ') 위에서 터치하세요.' : null) },
      { t: `OFFSET → [형상] → 커서 ${p2(T)}번`, hint: geomHint(T), ok: (m) => m.screen === 'OFS' && m.ofsTab === 'GEOM' && m.ofsCur === T },
      { t: '"X" → [C 입력]', hint: cinpHint(T, 'X'),
        ok: (m, E) => cinOk(m, E, T, 'X', xTouch(T)),
        bad: (m, E) => cinBad(m, E, T, 'X', xTouch(T)) },
    ],
    async demo(d) {
      await d.say('X 를 올리고, Z 를 끝면에서 조금 왼쪽(깎은 외경 위)으로');
      const c = d.m.cutOD();
      await moveTip(d, 'X', c.r * 2 + 4);
      await moveTip(d, 'Z', d.m.face() - (TOOL_INFO[T].kind === 'groove' ? 4 : 3));
      await d.say('X 로 깎은 외경에 터치 (×100 → ×10 → ×1)');
      await touch(d, 'X');
      await d.say(`OFFSET → 형상 ${p2(T)}번 → X → C 입력`);
      await d.press('key:OFS');
      await d.press('soft:GEOM');
      for (let k = 0; k < 8 && d.m.ofsCur !== T; k++) await d.press(d.m.ofsCur > T ? 'key:UP' : 'key:DOWN');
      await d.press('key:X');
      await d.press('soft:CINP');
    },
  };
}
const zTouch = (T) => (e) => e.type === 'touch' && e.axis === 'Z' && e.dir < 0 && e.tool === T;
const xTouch = (T) => (e) => e.type === 'touch' && e.axis === 'X' && e.dir < 0 && e.tool === T && e.onCut;
// C 입력은 터치한 뒤에 한 것만 인정
function cinOk(m, E, T, ax, isTouch) {
  const t = E.findIndex(isTouch);
  return t >= 0 && E.some((e, i) => i > t && e.type === 'cinput' && e.tab === 'GEOM' && e.row === T && e.axis === ax && Math.abs(e.value - m.expectGeom(T)[ax.toLowerCase()]) <= 20);
}
function cinBad(m, E, T, ax, isTouch) {
  const c = lastEv(E, (e) => e.type === 'cinput' && e.axis === ax);
  if (!c) return null;
  if (!lastEv(E, isTouch, c.i)) return `터치하기 전에 C 입력을 했어요. 먼저 ${ax === 'Z' ? '끝면' : '깎은 외경'}에 터치한 뒤, 움직이지 말고 다시 ${ax} → [C 입력].`;
  if (c.e.tab !== 'GEOM') return '마모 화면에 넣었어요. [형상] 화면에서 하세요.';
  if (c.e.row !== T) return `${p2(c.e.row)}번 줄에 넣었어요. 커서를 ${p2(T)}번으로 옮겨 다시 ${ax} → [C 입력].`;
  const diff = c.e.value - m.expectGeom(T)[ax.toLowerCase()];
  if (Math.abs(diff) > 20) return `값이 ${f3(Math.abs(diff))} mm 어긋나요. 터치한 그 자리에서 움직이지 말고 C 입력해야 하고, 그 사이에 상대 좌표를 오리진하면 안 됩니다.`;
  return null;
}

export const GROUPS = { 1: 'STEP 1 주축 회전', 2: 'STEP 2 공구 세팅·원점', 3: 'STEP 3 워크좌표계', 4: 'STEP 4 형상 옵셋' };

export const STEPS = [
  {
    id: '1', label: '1', grp: 1, title: '주축(스핀들) 정회전 시작 — MDI', manual: 'MDI → PROG → "S1000 M03;" → INPUT → 사이클 스타트',
    text: 'MDI 모드에서 회전수 1000 rpm, 정회전(M03) 지령을 써 넣고 실행합니다. 키는 S·1·0·0·0·M·0·3·EOB(;) 순서로 누릅니다.',
    goals: [
      { t: '[MDI] 모드 선택', hint: () => ['mode:MDI'], ok: (m) => m.mode === 'MDI' },
      { t: 'PROG 키 → MDI 프로그램 화면', hint: () => ['key:PROG'], ok: (m) => m.screen === 'PROG' },
      { t: '"S1000 M03;" 쓰기', hint: typeHint('S1000M03;'), ok: (m, E) => m.buf.replace(/\s/g, '') === 'S1000M03;' || E.some((e) => e.type === 'mdiInput') },
      { t: 'INPUT 으로 넣기', hint: () => ['key:INPUT'], ok: (m, E) => E.some((e) => e.type === 'mdiInput' && /S1000/.test(e.text) && /M0?3(?!\d)/.test(e.text)) },
      { t: '[사이클 스타트] → 주축 1000 rpm 정회전', hint: () => ['cycle'], ok: (m) => m.sp.dir === 1 && m.sp.s === 1000,
        bad: (m) => (m.sp.dir === 1 && m.sp.s !== 1000 ? `회전수가 ${m.sp.s} rpm 이에요. S1000 으로 다시.` : m.sp.dir < 0 ? 'M04(역회전)가 아니라 M03(정회전)입니다.' : null) },
    ],
    async demo(d) {
      await d.say('[MDI] 모드를 누릅니다');
      await d.press('mode:MDI');
      await d.say('PROG 키 → MDI 프로그램 화면');
      await d.press('key:PROG');
      await d.say('S1000 M03; 를 차례로 누릅니다');
      await d.type('S1000M03;');
      await d.say('INPUT 으로 넣고');
      await d.press('key:INPUT');
      await d.say('[사이클 스타트] — 주축이 1000 rpm 으로 정회전!');
      await d.press('cycle');
    },
  },
  {
    id: '2', label: '2', grp: 2, title: '핸들 모드 · 3번 공구 · 주축 확인', manual: 'HANDLE → 3번 공구로 교환 → 스핀들 정회전(CW) 확인',
    text: '[핸들] 모드로 바꾸고 [공구 교환] 버튼으로 3번 공구(외경 정삭)를 불러옵니다. 주축이 정회전(CW) 중인지 확인합니다. 3번 공구가 기준 공구입니다.',
    goals: [
      { t: '[핸들] 모드', hint: () => ['mode:HND'], ok: (m) => m.mode === 'HND' },
      { t: '[공구 교환] → T03 외경 정삭', hint: () => ['tool'], ok: (m) => m.tool === 3 },
      { t: '주축 정회전(CW) 확인 — 멈춰 있으면 [정회전]', hint: () => ['sp:CW'], ok: (m, E) => m.sp.dir === 1 && m.tool === 3 },
    ],
    async demo(d) {
      await d.say('[핸들] 모드');
      await d.press('mode:HND');
      await d.say('[공구 교환] 을 눌러 3번 공구가 올 때까지 (1 → 2 → 3)');
      for (let k = 0; k < 8 && d.m.tool !== 3; k++) await d.press('tool');
      if (d.m.tool !== 3) throw new Error('공구 교환 안 됨');
      await d.say('주축이 정회전(CW) 1000 rpm 으로 도는지 확인!');
    },
  },
  stepZTouch('3', '3'), stepZCut('4', '4'), stepXTouch('5', '5'), stepXCut('6', '6'),
  {
    id: '7', label: '7', grp: 2, title: '공작물 뒤집어 물리기', manual: '공작물을 뒤집어서 물림 → 3~6번 과정 반복',
    text: '공구를 멀리 빼고 주축을 멈춘 뒤 척을 열어 공작물을 뒤집어 물립니다. 다시 정회전하고 반대쪽 끝면도 3~6번을 똑같이 합니다.',
    goals: [
      { t: '핸들 Z(+) 로 공구를 멀리 빼기 (5 mm 이상)', hint: (m) => hndHint(m, 'Z'), ok: (m, E) => m.clearAll(5) || E.some((e) => e.type === 'flip') },
      { t: '주축 [정지]', hint: () => ['sp:STOP'], ok: (m, E) => m.sp.dir === 0 || E.some((e) => e.type === 'flip') },
      { t: '척을 열고 뒤집어 물리기', hint: () => ['flip'], ok: (m, E) => E.some((e) => e.type === 'flip') },
      { t: '주축 [정회전]', hint: () => ['sp:CW'], ok: (m, E) => E.some((e) => e.type === 'flip') && m.sp.dir === 1 },
    ],
    async demo(d) {
      await d.say('Z 를 + 쪽으로 13 mm 빼고');
      await d.jog('Z', 100, 130);
      await d.say('주축 [정지]');
      await d.press('sp:STOP');
      await d.say('척을 열고 공작물을 뒤집어 물립니다');
      await d.press('flip');
      await d.say('다시 [정회전] — 이제 반대쪽 끝면을 3~6번처럼');
      await d.press('sp:CW');
    },
  },
  stepZTouch('7-3', '7·3', true), stepZCut('7-4', '7·4', true), stepXTouch('7-5', '7·5', true), stepXCut('7-6', '7·6', true),
  {
    id: '8', label: '8', grp: 3, title: '(0,0) 이동 → 워크좌표계 측정 입력', manual: '공구를 (0,0)으로 이동 → OFFSET → 워크좌표계 → 측정부에 실측 크기 입력 → INPUT',
    text: '주축을 멈추고 깎은 외경을 캘리퍼스로 잽니다. 다시 정회전하고 3번 공구를 상대 좌표 (U0, W0) — 깎은 지름과 끝면이 만나는 모서리 — 로 옮긴 뒤, 워크좌표계 화면에 실측 지름(X)과 Z0 을 넣습니다.',
    goals: [
      { t: '주축 [정지] → [캘리퍼스로 측정]', hint: (m) => (m.sp.dir ? ['sp:STOP'] : ['measure']), ok: (m, E) => E.some((e) => e.type === 'measure' && e.machined) },
      { t: '주축 다시 [정회전]', hint: () => ['sp:CW'], ok: (m, E) => E.some((e) => e.type === 'measure') && m.sp.dir === 1 },
      { t: '핸들로 상대 좌표 U 0.000 · W 0.000 으로', hint: (m) => hndHint(m, m.relW() !== 0 ? 'Z' : 'X'), ok: (m) => m.relU() === 0 && m.relW() === 0 },
      { t: 'OFFSET → [워크좌표계]', hint: (m) => (m.screen !== 'OFS' ? ['key:OFS'] : ['soft:WORK']), ok: (m) => m.screen === 'OFS' && m.ofsTab === 'WORK' },
      { t: '실측 지름: "X 실측값" → INPUT', hint: (m) => (m.measured ? typeHint('X' + m.measured.value.toFixed(2))(m).concat(m.buf === 'X' + m.measured.value.toFixed(2) ? ['key:INPUT'] : []) : ['measure']),
        ok: (m, E) => E.some((e) => e.type === 'work' && e.axis === 'X' && m.measured && Math.abs(e.value - m.measured.value) <= 0.005 && e.u === 0 && e.w === 0),
        bad: (m, E) => wkBad(m, E, 'X') },
      { t: '끝면: "Z0" → INPUT', hint: (m) => typeHint('Z0')(m).concat(m.buf === 'Z0' ? ['key:INPUT'] : []),
        ok: (m, E) => E.some((e) => e.type === 'work' && e.axis === 'Z' && e.value === 0 && e.u === 0 && e.w === 0),
        bad: (m, E) => wkBad(m, E, 'Z') },
    ],
    async demo(d) {
      await d.say('주축 [정지] → 깎은 외경을 캘리퍼스로');
      await d.press('sp:STOP');
      await d.press('measure');
      await d.say(`실측 φ${d.m.measured.value.toFixed(2)} — 다시 [정회전]`);
      await d.press('sp:CW');
      await d.say('Z 를 W 0.000 으로 (×100 으로 20칸) — U 는 이미 0.000');
      await moveBy(d, 'Z', -d.m.relW());
      await moveBy(d, 'X', -d.m.relU());
      await d.say('OFFSET → 워크좌표계');
      await d.press('key:OFS');
      await d.press('soft:WORK');
      await d.say(`X${d.m.measured.value.toFixed(2)} → INPUT`);
      await d.type('X' + d.m.measured.value.toFixed(2));
      await d.press('key:INPUT');
      await d.say('Z0 → INPUT');
      await d.type('Z0');
      await d.press('key:INPUT');
    },
  },
  stepIndex('9', 5), stepZOffset('10', 5), stepXOffset('11', 5),
  stepIndex('12', 7), stepZOffset('13', 7), stepXOffset('14', 7),
  stepIndex('15', 1), stepZOffset('16', 1), stepXOffset('17', 1),
];
function wkBad(m, E, ax) {
  const w = lastEv(E, (e) => e.type === 'work' && e.axis === ax);
  if (!w) return null;
  if (w.e.u !== 0 || w.e.w !== 0) return `공구가 (0,0)이 아닐 때 넣었어요 (U ${f3(w.e.u)}, W ${f3(w.e.w)}). 상대 좌표 (0,0)으로 옮겨 다시 입력하세요.`;
  if (ax === 'X' && m.measured && Math.abs(w.e.value - m.measured.value) > 0.005) return `실측값은 φ${m.measured.value.toFixed(2)} 입니다. 다시 X${m.measured.value.toFixed(2)} → INPUT.`;
  if (ax === 'Z' && w.e.value !== 0) return '끝면은 Z0 입니다. Z0 → INPUT.';
  return null;
}
STEPS.forEach((s, i) => { s.i = i; });
export const demoKit = { moveBy, moveTip, touch, posOrigin };
export const stepById = (id) => STEPS.find((s) => s.id === id);
