// 도면 읽기 퀴즈: 도면 데이터로 자동 출제 + G코드 공통 문제
const nf = (v) => String(parseFloat((+v).toFixed(3)));
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function mc(q, correct, wrongs, explain, tag) {
  const seen = new Set([correct]);
  const ws = [];
  for (const w of wrongs) { if (!seen.has(w)) { seen.add(w); ws.push(w); } if (ws.length === 3) break; }
  // 보기가 모자라면 정답의 첫 숫자를 바꿔 만든다
  const m = /-?\d+(\.\d+)?/.exec(correct);
  if (m) {
    const v = parseFloat(m[0]);
    const dec = (m[1] || '').length - 1;
    for (const dlt of [2, -2, 1, -1, 3, -3, 5, -5, 4, -4]) {
      if (ws.length >= 3) break;
      const nv = v + dlt;
      const s = correct.slice(0, m.index) + (dec > 0 ? nv.toFixed(dec) : String(nv)) + correct.slice(m.index + m[0].length);
      if (!seen.has(s)) { seen.add(s); ws.push(s); }
    }
  }
  const choices = shuffle([correct, ...ws]);
  return { q, choices, answer: choices.indexOf(correct), explain, tag };
}

export const threadDepth = (p) => Math.round(0.6134 * p * 100) / 100;

function drawingQuestions(d) {
  const qs = [];
  const L = d.L;
  const segs = d.part1.segs;
  const S = d.stock || { len: 100, dia: 50, face1: 1 };
  const P = d.part2 ? '부품①' : '부품';          // 산업기사는 축 부품 1개
  const dmax = 2 * Math.max(...segs.flatMap((s) => s.p.map((p) => p[1])));
  const lenWrong = [`${nf(L - 2)} mm`, `${nf(L + 2)} mm`, `${nf(L - 5)} mm`];
  if (d.asmTotal) lenWrong.push(`${nf(d.asmTotal)} mm`); else lenWrong.unshift(`${nf(S.len)} mm`);
  qs.push(mc(`${P}의 전체 길이는 몇 mm 입니까?`, `${nf(L)} mm`, lenWrong,
    `${P}의 전체 길이는 ${nf(L)} mm 입니다. 소재(φ${S.dia}×${S.len})의 양쪽 끝면을 가공해 길이를 맞춥니다.`, '치수'));
  qs.push(mc(`${P}에서 가장 큰 지름(머리부)은?`, `φ${nf(dmax)}`, [`φ${S.dia}`, `φ${nf(dmax - 2)}`, `φ${nf(dmax - 4)}`, `φ${nf(dmax + 1)}`],
    `가장 큰 지름은 φ${nf(dmax)} 입니다. 소재 φ${S.dia} 에서 반경 ${nf((S.dia - dmax) / 2)} mm 를 깎습니다.`, '치수'));

  const t = (d.part1.threads || [])[0];
  if (t) {
    const alt = t.p === 1.5 ? 2 : 1.5;
    qs.push(mc(`${P}의 수나사 규격(호칭 지름 × 피치)은?`, `M${t.d}×${t.p}`, [`M${t.d}×${alt}`, `M${t.d - 2}×${t.p}`, `M${t.d + 2}×${alt}`, `M${t.d}×1`],
      `수나사는 M${t.d}×${t.p} 입니다. 호칭 지름 ${t.d}mm, 피치 ${t.p}mm 의 미터 가는 나사입니다.`, '나사'));
    qs.push(mc('수나사부의 길이(완전 나사부 + 모따기 포함 구간)는?', `${nf(t.x1 - t.x0)} mm`, [`${nf(t.x1 - t.x0 + 3)} mm`, `${nf(t.x1 - t.x0 - 2)} mm`, `${nf(t.x1 - t.x0 + 5)} mm`],
      `나사 구간은 도면 기준 x ${nf(t.x0)} ~ ${nf(t.x1)} 로 길이 ${nf(t.x1 - t.x0)} mm 입니다.`, '나사'));
    const h = threadDepth(t.p);
    qs.push(mc(`M${t.d}×${t.p} 수나사의 골지름은? (나사산 높이 h = 0.6134 × P)`, `φ${(t.d - 2 * h).toFixed(2)}`,
      [`φ${(t.d - h).toFixed(2)}`, `φ${(t.d - t.p).toFixed(2)}`, `φ${(t.d - 2 * t.p).toFixed(2)}`],
      `h = 0.6134 × ${t.p} = ${h.toFixed(2)} mm, 골지름 = ${t.d} − 2 × ${h.toFixed(2)} = ${(t.d - 2 * h).toFixed(2)} 입니다. G76 의 X 값으로 씁니다.`, '나사'));
    qs.push(mc('G76 두 번째 블록의 P(나사산 높이) 값으로 알맞은 것은?', `P${Math.round(h * 1000)}`,
      [`P${Math.round(t.p * 1000)}`, `P${Math.round(2 * h * 1000)}`, `P${h.toFixed(2)}`],
      `P 는 소수점 없이 ㎛ 단위로 씁니다. h = ${h.toFixed(2)} mm → P${Math.round(h * 1000)}.`, '나사'));
    qs.push(mc('나사 바깥지름은 보통 어떻게 가공합니까?', `호칭보다 0.1~0.2mm 작게 (예: φ${(t.d - 0.15).toFixed(2)})`,
      [`호칭 지름 그대로 (φ${t.d})`, `호칭보다 0.5mm 크게 (φ${t.d + 0.5})`, `골지름으로 (φ${(t.d - 2 * h).toFixed(2)})`],
      `나사산 끝이 뭉개지지 않고 암나사와 잘 맞도록 호칭보다 0.1~0.2mm 작게 가공합니다. 모범 프로그램은 φ${(t.d - 0.15).toFixed(2)} 입니다.`, '나사'));
    const zf = (v) => `Z${nf(v)}${Number.isInteger(+nf(v)) ? '.' : ''}`;
    qs.push(mc(`나사쪽을 가공할 때(나사쪽 끝면이 Z0), 나사가 끝나는 척 쪽 위치의 Z 좌표는?`, zf(t.x0 - L),
      [zf(t.x0), zf(-(L - t.x1)), zf(-(t.x1 - t.x0))],
      `도면 기준 x${nf(t.x0)} 은 나사쪽 끝(x${nf(L)})에서 ${nf(L - t.x0)} mm 떨어져 있으므로 ${zf(t.x0 - L)} 입니다.`, '좌표'));
  }
  // 나사 끝 도피 홈 = 나사 시작 위치(x0)에 붙은 나사쪽 홈
  const gAs = (d.grooves || []).filter((g) => g.side === 'A');
  const gA = gAs.find((g) => t && Math.abs(g.x1 - t.x0) < 1e-6) || gAs[0];
  const gM = gAs.find((g) => g !== gA);
  if (gM) {
    const w = nf(gM.x1 - gM.x0);
    qs.push(mc(`x ${nf(gM.x0)}~${nf(gM.x1)} 에 있는 홈(폭 ${w})의 바닥 지름은?`, `φ${nf(gM.d)}`, [`φ${nf(gM.d + 2)}`, `φ${nf(gM.d - 2)}`, `φ${nf(gM.d + 4)}`],
      `도면에 "${w}/φ${nf(gM.d)}" 처럼 폭/바닥 지름으로 적혀 있습니다. 폭 3mm 홈 바이트를 ${+w > 3 ? '두 번(척 쪽 벽 → 끝면 쪽 벽) ' : ''}G01 로 찔러 넣고, 바닥에서 G04 P1000 으로 1초 멈춘 뒤 빠져나옵니다.`, '홈'));
  }
  if (gA) {
    const w = nf(gA.x1 - gA.x0);
    qs.push(mc('나사 끝의 도피 홈(언더컷) 치수(지름 × 폭)는?', `φ${nf(gA.d)} × ${w}`, [`φ${nf(gA.d + 2)} × ${w}`, `φ${nf(gA.d)} × ${nf(+w + 1)}`, `φ${nf(gA.d - 2)} × 3`],
      `도피 홈은 φ${nf(gA.d)}, 폭 ${w} mm 입니다. 폭 3mm 홈 바이트(T05)를 G01 로 찔러 넣고 G04 로 바닥에서 잠깐 멈춰 가공합니다.`, '홈'));
  }
  const gB = (d.grooves || []).find((g) => g.side === 'B');
  if (gB) {
    qs.push(mc('머리부(φ큰 쪽)에 있는 홈의 지름은?', `φ${nf(gB.d)}`, [`φ${nf(gB.d - 2)}`, `φ${nf(gB.d + 1)}`, `φ${nf(gB.d - 4)}`],
      `머리부 홈은 φ${nf(gB.d)}, 폭 ${nf(gB.x1 - gB.x0)} mm 입니다.`, '홈'));
  }
  const arcs = (d.features || []).filter((f) => f.kind === 'arc');
  if (arcs.length) {
    const a = arcs[Math.floor(Math.random() * arcs.length)];
    const cc = a.sense === 'cc';
    qs.push(mc(`x ${nf(a.x0)}~${nf(a.x1)} 의 R${nf(a.R)} ${cc ? '오목' : '볼록'} 원호를 척 쪽(−Z 방향)으로 가공할 때 쓰는 G코드는?`, cc ? 'G02 (시계 방향)' : 'G03 (반시계 방향)',
      [cc ? 'G03 (반시계 방향)' : 'G02 (시계 방향)', 'G01 (직선)', 'G04 (휴지)'],
      `X 가 위(+), Z 가 오른쪽(+)인 평면에서 공구가 −Z 쪽으로 진행할 때 오목한 원호는 시계 방향(G02), 볼록한 원호는 반시계 방향(G03)입니다.`, '원호'));
  }
  const tap = (d.features || []).find((f) => f.kind === 'taper' && Math.abs(Math.abs(f.d1 - f.d0) / 2 - (f.x1 - f.x0)) > 0.05);
  if (tap) {
    qs.push(mc(`x ${nf(tap.x0)}~${nf(tap.x1)} 테이퍼의 양 끝 지름은?`, `φ${nf(tap.d0)} → φ${nf(tap.d1)}`, [`φ${nf(tap.d0 + 2)} → φ${nf(tap.d1)}`, `φ${nf(tap.d0)} → φ${nf(tap.d1 + 2)}`, `φ${nf(tap.d1)} → φ${nf(tap.d1)}`],
      `테이퍼는 φ${nf(tap.d0)} 에서 φ${nf(tap.d1)} 로 변합니다. G01 로 X, Z 를 동시에 지령합니다.`, '치수'));
  }
  const face2 = S.len - S.face1 - L;
  qs.push(mc(`소재 φ${S.dia}×${S.len} 에서 1차 가공 때 끝면을 ${nf(S.face1)}mm 깎았다면, 2차 가공(반대쪽)에서 깎을 끝면 여유는?`, `${nf(face2)} mm`,
    [`${nf(S.len - L)} mm`, `${nf((S.len - L) / 2 + 0.5)} mm`, `${nf(face2 + 1)} mm`, '0 mm'],
    `${S.len} − ${nf(S.face1)} − ${nf(L)} = ${nf(face2)} mm 입니다. 여유가 크면 G94 단면 사이클로 여러 번 나누어 깎습니다.`, '공정'));
  // 산업기사: 수나사 공차표, 참고 치수
  const tt = d.threadTable;
  if (t && tt) {
    const lo = (tt.od + tt.odTol).toFixed(3);
    qs.push(mc(`도면의 나사 공차표에서 M${t.d}×${t.p} 수나사 외경의 허용 범위는?`, `φ${lo} ~ φ${tt.od.toFixed(3)}`,
      [`φ${tt.od.toFixed(3)} ~ φ${(tt.od + 0.28).toFixed(3)}`, `φ${(tt.pd + tt.pdTol).toFixed(3)} ~ φ${tt.pd.toFixed(3)}`, `φ${t.d - 0.28} ~ φ${t.d}`],
      `공차표의 외경은 ${tt.od.toFixed(3)} (0 / ${tt.odTol}) 이므로 φ${lo} ~ φ${tt.od.toFixed(3)} 입니다. 모범 프로그램은 φ${(t.d - 0.15).toFixed(2)} 로 가공합니다. 유효경 ${tt.pd.toFixed(3)} (0 / ${tt.pdTol}) 은 나사 게이지로 확인합니다.`, '나사표'));
    qs.push(mc(`머리부 지름이 (φ${nf(dmax)}) 처럼 괄호 안에 적힌 이유는?`, '참고 치수 (다른 치수로 정해지므로 검사하지 않음)',
      ['가장 중요한 치수', '공차가 ±0.1 인 치수', '나중에 가공하는 치수'],
      '괄호 안의 치수는 참고 치수입니다. 소재를 다듬는 정도의 치수라서 공차 검사를 하지 않습니다. (채점은 이 사이트 기준 ±0.05 로 형상만 비교)', '치수'));
  }
  const k = ((d.part2 && d.part2.knurls) || [])[0];
  if (k) {
    const other = k.type === '빗줄형' ? '바른줄형' : '빗줄형';
    qs.push(mc('부품②의 널링 종류와 모듈은?', `${k.type}, m${k.m}`, [`${other}, m${k.m}`, `${k.type}, m${k.m === 0.3 ? 0.5 : 0.3}`, `${other}, m0.2`],
      `부품②에는 ${k.type} 널링 m${k.m} 이 φ${nf(k.d)} 부분에 있습니다.`, '부품②'));
  }
  if (d.asmTotal) {
    qs.push(mc('조립 상태의 전체 길이는?', `${nf(d.asmTotal)} mm`, [`${nf(L)} mm`, `${nf(d.asmTotal + 3)} mm`, `${nf(d.asmTotal - 4)} mm`],
      `부품②가 부품①의 x${nf(d.asmX)} 위치부터 끼워져 전체 길이가 ${nf(d.asmTotal)} mm 가 됩니다.`, '조립'));
  }
  return qs;
}

const GCODE_POOL = [
  ['G00 의 의미는?', '급속 위치 결정', ['직선 절삭', '원호 절삭', '일시 정지'], 'G00 은 절삭하지 않고 빠르게 이동합니다. 공작물에 닿으면 충돌합니다.'],
  ['G01 X30. Z-20. F0.2 에서 F0.2 의 단위(G99 모드)는?', 'mm/rev (회전당 이송)', ['mm/min (분당 이송)', 'm/min (절삭속도)', 'rpm (회전수)'], 'G99 모드에서 F 는 주축 1회전당 이송량입니다.'],
  ['G50 S1800 이 이 프로그램에서 하는 일은?', '주축 최고 회전수를 1800rpm 으로 제한', ['공작물 좌표계를 설정', '절삭속도를 1800m/min 로 설정', '회전수를 1800rpm 으로 고정'], 'G96(절삭속도 일정)에서는 지름이 작아질수록 회전수가 커지므로 G50 S 로 최고 회전수를 제한합니다.'],
  ['G96 S180 의 의미는?', '절삭속도 180 m/min 일정', ['회전수 180 rpm 일정', '최고 회전수 180 rpm', '이송 180 mm/min'], 'G96 은 원주속도 일정 제어입니다. 회전수 = 1000×V / (π×D).'],
  ['나사 가공 전에 G97 을 쓰는 이유는?', '회전수를 일정하게 해 피치가 흐트러지지 않도록', ['절삭속도를 일정하게 하려고', '이송을 빠르게 하려고', '공구 보정을 하려고'], '나사 가공 중 회전수가 바뀌면 리드가 맞지 않으므로 G97 S_ 로 회전수를 고정합니다.'],
  ['M03 의 의미는?', '주축 정회전', ['주축 역회전', '주축 정지', '절삭유 ON'], 'M03 정회전, M04 역회전, M05 주축 정지입니다.'],
  ['M08 / M09 의 의미는?', '절삭유 ON / OFF', ['주축 ON / OFF', '프로그램 정지 / 선택 정지', '공구 교환 / 원점 복귀'], 'M08 절삭유 공급, M09 절삭유 정지.'],
  ['M30 의 의미는?', '프로그램 끝 (처음으로 되돌림)', ['프로그램 일시 정지', '보조 프로그램 호출', '선택적 정지'], 'M30 은 프로그램을 끝내고 처음으로 되돌립니다. M00 은 정지, M01 은 선택 정지.'],
  ['T0303 의 의미는?', '3번 공구, 3번 공구 보정', ['3번 공구, 보정 없음', '30번 공구 3번 보정', '3번 공구를 3번 사용'], '앞 두 자리는 공구 번호, 뒤 두 자리는 보정 번호입니다.'],
  ['G28 U0. W0. 의 의미는?', '현재 위치에서 바로 기계 원점으로 복귀', ['X0 Z0 를 거쳐 원점 복귀', '공작물 원점으로 이동', '원점 복귀 확인'], 'U0. W0. 은 증분 0 이므로 중간점이 현재 위치가 되어 바로 원점으로 갑니다.'],
  ['선반 프로그램에서 X 값은?', '지름 값', ['반지름 값', '길이 값', '공구 번호'], '선반에서 X 는 지름으로 지령합니다. X30. 은 φ30 위치입니다.'],
  ['FANUC 에서 X52 처럼 소수점을 빠뜨리면?', '0.052mm 로 해석된다', ['52mm 로 해석된다', '알람이 난다', '무시된다'], '소수점이 없으면 최소 설정 단위(0.001mm)로 해석되어 X52 = 0.052mm 입니다. 큰 사고의 원인입니다.'],
  ['G71 U1.5 R0.5 에서 U1.5 는?', '1회 절입량(반경) 1.5mm', ['X 방향 정삭 여유 1.5mm', 'Z 방향 정삭 여유 1.5mm', '지름 1.5mm'], '첫 블록의 U 는 1회 절입량(반경), R 은 도피량입니다.'],
  ['G71 P10 Q100 U0.4 W0.1 F0.2 에서 U0.4 는?', 'X 방향 정삭 여유(지름) 0.4mm', ['1회 절입량 0.4mm', 'Z 방향 정삭 여유 0.4mm', '도피량 0.4mm'], '두 번째 블록의 U 는 X 정삭 여유(지름값), W 는 Z 정삭 여유입니다.'],
  ['G71 형상에 오목한 부분(홈·오목 원호)이 있으면?', '첫 블록에 X 와 Z(W0.)를 함께 써서 Type II 로', ['G72 를 써야 한다', '가공할 수 없다', 'G70 만 쓴다'], 'N10 G00 X_ W0. 처럼 Z(W)를 함께 쓰면 Type II 가 되어 오목한 형상도 황삭합니다. 이때 W(정삭 여유)는 0 으로 합니다.'],
  ['G70 P10 Q100 의 역할은?', 'N10~N100 형상을 따라 정삭', ['N10~N100 을 황삭', 'N10 으로 점프', '10회 반복'], 'G70 은 G71 에서 정의한 형상(P~Q)을 따라 정삭합니다.'],
  ['홈 바닥에서 쓰는 G04 P1000; 의 의미는?', '1초 동안 멈춤 (휴지)', ['X 방향으로 1mm 절입', '1000 rpm 으로 회전', '1000번 반복'], 'G04 는 일시 정지(드웰)입니다. P 는 1/1000초 단위(소수점 없음)라서 P1000 = 1초. 홈 바닥에서 잠깐 머물러 바닥을 깨끗하게 합니다.'],
  ['폭 3 홈 바이트로 폭 5 홈을 G01 로 팔 때 순서는?', '척 쪽 벽에서 한 번, Z 를 옮겨 끝면 쪽 벽에서 한 번', ['홈 한가운데에서 한 번만', '끝면 쪽 벽에서 한 번만', 'G01 로 Z 방향으로 옆으로 깎기'], '바이트 기준은 척 쪽 날입니다. 척 쪽 벽 Z 에서 먼저 찌르고, 끝면 쪽 벽 − 3 으로 Z 를 옮겨 한 번 더 찌르면 폭 5 가 됩니다.'],
  ['G76 P011060 에서 60 은?', '나사산 각도 60°', ['최소 절입량 60㎛', '정삭 횟수', '모따기량'], 'P(m)(r)(a): m=정삭 반복 횟수 01, r=모따기량 10(1.0리드), a=공구 각도 60°.'],
  ['외경 바이트로 절삭하는 기본 방향은?', '척 쪽 (−Z 방향)', ['끝면 쪽 (+Z 방향)', '+X 방향만', '방향은 상관없다'], '공작물 고정과 공구 형상 때문에 외경 가공은 척 쪽(−Z)으로 진행합니다.'],
  ['G02 와 G03 의 차이는? (X 위, Z 오른쪽 평면)', 'G02 시계 방향, G03 반시계 방향', ['G02 반시계, G03 시계', 'G02 급속, G03 절삭', '차이 없음'], '원호 보간: G02 시계(CW), G03 반시계(CCW).'],
  ['공구 교환(T 지령)은 어디에서 하는 것이 안전합니까?', '원점 복귀(G28) 후 공작물에서 먼 곳', ['공작물 끝면 바로 앞', '척 바로 옆', '아무 곳이나'], '터릿이 회전할 때 공구가 공작물·척에 부딪히지 않도록 멀리 떨어져서 교환합니다.'],
];

// 도면 문제: 핵심 3문제(길이·최대지름·나사 규격) + 나머지에서 무작위 nD 문제, G코드 nG 문제
export function buildQuiz(d, nD = 7, nG = 4) {
  const all = drawingQuestions(d);
  const core = all.slice(0, 3);
  const rest = shuffle(all.slice(3)).slice(0, nD);
  const dq = [...core, ...all.slice(3).filter((q) => rest.includes(q))];   // 원래 순서 유지
  const gq = shuffle(GCODE_POOL.slice()).slice(0, nG).map(([q, c, w, e]) => mc(q, c, w, e, 'G코드'));
  return [...dq, ...gq];
}

// 퀴즈 화면
export function mountQuiz(host, d, { onFinish, onQuestion } = {}) {
  let qs = buildQuiz(d);
  let i = 0, score = 0, answered = false;
  const render = () => {
    onQuestion && onQuestion(i < qs.length ? qs[i] : null);
    if (i >= qs.length) {
      const pct = Math.round((100 * score) / qs.length);
      host.innerHTML = `<div class="quiz-end card">
        <h3>결과: ${score} / ${qs.length} (${pct}점)</h3>
        <p>${pct >= 80 ? '잘했습니다! 이제 프로그램을 작성해 보세요.' : '틀린 문제의 해설을 다시 읽고 도면을 확인해 보세요.'}</p>
        <div class="row"><button class="btn" data-a="again">다시 풀기</button><a class="btn primary" href="${d.base || '#/'}sim/${d.no}">프로그램 작성하러 가기 →</a></div></div>`;
      host.querySelector('[data-a=again]').onclick = () => { qs = buildQuiz(d); i = 0; score = 0; render(); };
      onFinish && onFinish(score, qs.length);
      return;
    }
    const q = qs[i];
    answered = false;
    host.innerHTML = `<div class="quiz card">
      <div class="quiz-top"><span class="tag">${q.tag}</span><span>${i + 1} / ${qs.length}</span><span>점수 ${score}</span></div>
      <div class="quiz-bar"><div style="width:${(100 * i) / qs.length}%"></div></div>
      <h3 class="quiz-q">${q.q}</h3>
      <div class="quiz-ch">${q.choices.map((c, k) => `<button class="choice" data-k="${k}"><b>${'①②③④'[k]}</b> ${c}</button>`).join('')}</div>
      <div class="quiz-ex" hidden></div>
      <div class="row end"><button class="btn primary" data-a="next" hidden>다음 →</button></div></div>`;
    host.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      if (answered) return;
      answered = true;
      const k = +b.dataset.k;
      const ok = k === q.answer;
      if (ok) score++;
      host.querySelector('.quiz-top span:last-child').textContent = `점수 ${score}`;
      host.querySelectorAll('.choice').forEach((x) => {
        const kk = +x.dataset.k;
        if (kk === q.answer) x.classList.add('right');
        else if (kk === k) x.classList.add('wrong');
        x.disabled = true;
      });
      const ex = host.querySelector('.quiz-ex');
      ex.hidden = false;
      ex.innerHTML = `<b>${ok ? '정답입니다 ✓' : '틀렸습니다 ✗'}</b> ${q.explain}`;
      ex.className = 'quiz-ex ' + (ok ? 'ok' : 'ng');
      const nx = host.querySelector('[data-a=next]');
      nx.hidden = false;
      nx.textContent = i + 1 < qs.length ? '다음 →' : '결과 보기';
      nx.onclick = () => { i++; render(); };
      nx.focus();
    }));
  };
  render();
}
