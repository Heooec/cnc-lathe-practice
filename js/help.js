// G코드 도움말 화면
import { STOCK } from './data/drawings.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function helpHtml(sample, c = { id: 'gn', short: '기능사', stock: STOCK }, other = null) {
  const S = c.stock || STOCK;
  const t0 = ((sample && sample.part1.threads) || [])[0] || { d: 28 };
  const G = [
    ['G00', '급속 위치 결정', '<code>G00 X52. Z2.;</code> 절삭하지 않는 이동. 공작물에 닿으면 충돌 알람.'],
    ['G01', '직선 절삭', '<code>G01 X30. Z-20. F0.2;</code> F 는 회전당 이송(mm/rev).'],
    ['G02 / G03', '원호 절삭 (시계 / 반시계)', '<code>G02 X34. Z-47. R22.;</code> X 위·Z 오른쪽 평면 기준. −Z 로 진행할 때 오목 = G02, 볼록 = G03. I, K 도 사용 가능.'],
    ['G04', '일시 정지 (드웰)', '<code>G04 P1000;</code> = 1초 (P 는 1/1000초, 소수점 없음. <code>G04 X1.;</code> <code>G04 U1.;</code> 도 1초). 홈 바닥에서 잠깐 멈출 때 씁니다.'],
    ['G28', '기계 원점 복귀', '<code>G28 U0. W0.;</code> 현재 위치에서 바로 원점(X200 Z150 으로 가정)으로.'],
    ['G50', '최고 회전수 제한', '<code>G50 S1800;</code> 이 사이트는 공구 보정 방식이라 좌표계 설정에는 쓰지 않습니다.'],
    ['G96 / G97', '절삭속도 일정 / 회전수 일정', '<code>G96 S180 M03;</code> 180 m/min, <code>G97 S500 M03;</code> 500 rpm. 나사·홈은 G97.'],
    ['G98 / G99', '분당 이송 / 회전당 이송', '기본은 G99 (mm/rev).'],
    ['G70', '정삭 사이클', '<code>G70 P10 Q100;</code> N10~N100 형상을 따라 정삭.'],
    ['G71', '외경 황삭 사이클', '<code>G71 U1.5 R0.5;</code><br><code>G71 P10 Q100 U0.4 W0.1 F0.2;</code> 아래 설명 참고.'],
    ['G75', 'X 방향 홈 가공 사이클 (이 연습실에서는 안 씀)', '홈은 <code>G01</code> 로 찔러 넣고 <code>G04</code> 로 바닥에서 멈춘 뒤 <code>G00</code> 으로 빠져나옵니다 (아래 "홈 가공" 참고). G75 를 써도 실행·채점은 되지만 안내가 나옵니다.'],
    ['G76', '나사 절삭 사이클', '<code>G76 P011060 Q50 R20;</code><br><code>G76 X26.16 Z-30. P920 Q350 F1.5;</code>'],
    ['G90', '외경 단일 고정 사이클', '<code>G90 X40. Z-30. F0.2;</code> 이어서 <code>X37.;</code> 처럼 X 만 바꿔 반복 (테이퍼 R 미지원).'],
    ['G92', '나사 단일 고정 사이클', '<code>G92 X27.3 Z-30. F1.5;</code> 이어서 <code>X26.9;</code> …'],
    ['G94', '단면 단일 고정 사이클', '<code>G94 X-1. Z2.5 F0.15;</code> 이어서 <code>Z1.;</code> <code>Z0.;</code>'],
    ['G40/41/42', '인선 R 보정', '시뮬레이터는 날끝 R0(점)으로 계산하므로 써도 무시됩니다.'],
  ];
  const M = [
    ['M03 / M04 / M05', '주축 정회전 / 역회전 / 정지'],
    ['M08 / M09', '절삭유 ON / OFF'],
    ['M00 / M01', '프로그램 정지 / 선택 정지 (시뮬레이터: M00 에서 멈춤)'],
    ['M30', '프로그램 끝'],
  ];
  // 기본 순서(머리쪽 먼저)의 2차 = 나사쪽 가공: 단면·G71·G70·홈(G01·G04)·G76 이 모두 들어 있다
  const prog = sample.programs.B.second.replace(/\n$/, '');
  return `<div class="help">
  <nav aria-label="도움말 목차">
    <a href="#/help" data-j="h-coord">좌표계와 원점</a>
    <a href="#/help" data-j="h-flow">프로그램 순서</a>
    <a href="#/help" data-j="h-g">G코드</a>
    <a href="#/help" data-j="h-m">M코드 · T · S · F</a>
    <a href="#/help" data-j="h-g71">G71 · G70</a>
    <a href="#/help" data-j="h-groove">홈 (G01·G04)</a>
    <a href="#/help" data-j="h-g76">G76 나사</a>
    <a href="#/help" data-j="h-sim">시뮬레이터 사용법</a>
    <a href="#/help" data-j="h-grade">채점 기준</a>
    <a href="#/help" data-j="h-err">자주 하는 실수</a>
  </nav>
  <div>
  <section class="card" id="h-coord"><h2>좌표계와 원점</h2>
    <p class="small muted">이 도움말의 소재·예시 프로그램은 <b>${c.short}</b> 기준입니다.${other ? ` <a href="${other.help}">${other.short} 기준으로 보기</a>` : ''}</p>
    <ul>
      <li>X 는 <b>지름값</b>, Z 는 길이 방향. 척 쪽이 −Z, 끝면 쪽이 +Z 입니다.</li>
      <li>원점 X0 Z0 = <b>가공하는 쪽 끝면의 중심</b> (공구 보정 방식). 공작물 바깥(오른쪽)은 Z+.</li>
      <li>1차 가공 때 소재 φ${S.dia}×${S.len} 의 끝면은 <code>Z${S.face1}.</code> 에 있습니다 → 끝면을 Z0 까지 깎습니다.</li>
      <li>2차 가공은 공작물을 뒤집어 물립니다. 끝면 여유 = ${S.len} − ${S.face1} − L${sample.L ? ` = ${+(S.len - S.face1 - sample.L).toFixed(3)}` : ''} 이므로 끝면이 Z+(여유) 에 있습니다.</li>
      <li>도면 위치 x(머리쪽 끝면 0) ↔ 좌표: 나사쪽 가공 Z = x − L, 머리쪽 가공 Z = −x.</li>
    </ul></section>

  <section class="card" id="h-flow"><h2>프로그램 순서 (예: ${sample.name || '도면 ' + sample.no}, 머리쪽 먼저 → 2차 나사쪽 가공)</h2>
    <p class="small muted">공구 교환 전에는 <code>G28 U0. W0.</code> 로 원점 복귀합니다. 각 공구마다 회전수·절삭유를 다시 지령합니다.</p>
    <pre>${esc(prog)}</pre></section>

  <section class="card" id="h-g"><h2>G코드 (시뮬레이터 지원)</h2>
    <table class="gtable"><tbody>${G.map(([c, n, e]) => `<tr><td>${c}</td><td><b>${n}</b><br><span class="small">${e}</span></td></tr>`).join('')}</tbody></table>
    <p class="small muted">G72·G73·G74, 보조 프로그램(M98), ,C/,R 자동 모서리는 지원하지 않습니다.</p></section>

  <section class="card" id="h-m"><h2>M코드 · T · S · F</h2>
    <table class="gtable"><tbody>${M.map(([c, n]) => `<tr><td>${c}</td><td>${n}</td></tr>`).join('')}
      <tr><td>T0101</td><td>앞 2자리 공구 번호, 뒤 2자리 보정 번호. T01 외경 황삭, T03 외경 정삭, T05 홈 바이트(폭 ${S.grooveW}), T07 나사 바이트</td></tr>
      <tr><td>S</td><td>G96 이면 절삭속도(m/min), G97 이면 회전수(rpm), G50 이면 최고 회전수</td></tr>
      <tr><td>F</td><td>회전당 이송(mm/rev). 나사에서는 리드(=피치)</td></tr>
      <tr><td>소수점</td><td><b>X52</b> 처럼 소수점이 없으면 0.052mm 로 해석됩니다! 길이 값에는 반드시 <b>X52.</b> 처럼 소수점. 반대로 G76 의 P, Q 는 소수점 없이 ㎛ 단위, G04 의 P 는 소수점 없이 1/1000초 단위(P1000 = 1초).</td></tr>
    </tbody></table></section>

  <section class="card" id="h-g71"><h2>G71 외경 황삭 · G70 정삭</h2>
<pre>G00 X52. Z2.;                     (사이클 시작점: 소재보다 크게)
G71 U1.5 R0.5;                    (U=1회 절입량(반경), R=도피량)
G71 P10 Q100 U0.4 W0.1 F0.2;      (P~Q 형상, U=X 정삭여유(지름), W=Z 정삭여유)
N10 G00 X0.;                      (형상 시작 — Type I)
G01 Z0. F0.1;
 …형상…
N100 G01 X52.;
 …
G70 P10 Q100;                     (정삭: 같은 형상을 정삭 공구로)</pre>
    <ul>
      <li>형상은 끝면에서 척 쪽(−Z)으로만 진행해야 합니다.</li>
      <li><b>Type I</b>: 지름이 계속 커지는 형상. <b>Type II</b>: 오목한 원호나 홈처럼 지름이 다시 작아지는 곳이 있으면 첫 블록을 <code>N10 G00 X0. W0.;</code> 처럼 Z(W) 를 함께 씁니다. 이때 <b>W(정삭 여유)는 0</b> 으로 해야 포켓 벽을 파고들지 않습니다.</li>
      <li>나사부 바깥지름은 호칭보다 0.1~0.2 작게 (예: M${t0.d} → X${(t0.d - 0.15).toFixed(2)}), 나사 끝 도피 홈은 G71 에서는 건너뛰고(이어서 그리기) 홈 바이트로 따로(G01 + G04) 가공합니다.</li>
    </ul></section>

  <section class="card" id="h-groove"><h2>홈 가공 — G01 + G04 (홈 바이트 폭 ${S.grooveW}mm)</h2>
    <p class="small">이 연습실은 G75 사이클을 쓰지 않고, <b>G01 로 찔러 넣기 → G04 로 바닥에서 1초 멈춤 → G00 으로 빠져나오기</b>로 홈을 팝니다.</p>
<pre>G00 X60. Z-35. M08;  (첫 번째: 척 쪽 벽. 기준점 = 척 쪽 날, 폭은 +Z 쪽으로 3mm)
X32.;                (홈 위 접근 위치: 바깥지름보다 조금 크게)
G01 X24. F0.07;      (홈 바닥 지름까지 절삭)
G04 P1000;           (바닥에서 1초 멈춤 → 바닥이 깨끗하게)
G00 X32.;            (빠져나오기)
Z-33.;               (두 번째: 끝면 쪽 벽 Z-30 − 바이트 폭 3)
G01 X24. F0.07;
G04 P1000;
G00 X32.;
X60.;</pre>
    <ul class="small">
      <li>홈 Z −35 ~ −30 (폭 5) 을 폭 3 바이트로 가공: 첫 번째 Z−35 (−35~−32), 두 번째 Z−33 (−33~−30). 폭이 3 인 홈은 한 번만 찌릅니다.</li>
      <li>바이트 폭보다 넓은 홈은 <b>척 쪽 벽부터</b> 찌르고, Z 만 옮겨 <b>끝면 쪽 벽(− 바이트 폭 3)</b>에서 한 번 더 찌릅니다.</li>
      <li><code>G04 P1000</code> 의 P 는 1/1000초 단위라 소수점을 쓰지 않습니다 (P1000 = 1초).</li>
    </ul></section>

  <section class="card" id="h-g76"><h2>G76 나사 가공</h2>
<pre>G97 S500 M03;
G00 X60. Z-13.;          (나사 시작보다 2리드 이상 앞에서)
X31.;                    (나사 바깥지름보다 크게)
G76 P011060 Q50 R20;     (P: 정삭횟수 01, 모따기 10, 각도 60 / Q: 최소 절입 50㎛ / R: 정삭 여유 20㎛)
G76 X26.16 Z-30. P920 Q350 F1.5;  (X=골지름, Z=나사 끝, P=나사산 높이 ㎛, Q=첫 절입 ㎛, F=리드)</pre>
    <p class="small">나사산 높이 h = 0.6134 × P (P1.5 → 0.92, P2 → 1.23). 골지름 = d − 2h. 나사 가공은 반드시 G97 (회전수 일정).</p></section>

  <section class="card" id="h-sim"><h2>시뮬레이터 사용법</h2>
    <ul>
      <li><b>가공 순서</b>를 고르고 1차·2차 프로그램을 각각 작성합니다. 내용은 브라우저에 자동 저장됩니다.</li>
      <li><b>▶ 실행</b>(또는 Ctrl+Enter): 애니메이션. <b>⏭ 한 블록</b>: 한 줄씩. <b>⏩ 끝까지</b>: 바로 끝내고 채점.</li>
      <li>화면: 마우스 휠/두 손가락으로 확대, 드래그로 이동, 더블클릭으로 맞춤. 파란 점선 = 도면 윤곽.</li>
      <li>메시지를 누르면 해당 줄로 이동합니다. 알람(빨강)은 가공이 멈추는 오류, 경고(주황)는 위험하거나 권장하지 않는 지령입니다.</li>
      <li>척 물림 길이를 바꿀 수 있습니다. 공구가 척(조)에 닿으면 충돌 알람.</li>
    </ul></section>

  <section class="card" id="h-grade"><h2>채점 기준</h2>
    <ul>
      <li>알람 없이 M30 까지 실행, 전체 길이 L ±0.05.</li>
      <li>모든 지름·홈·모따기·원호·테이퍼: 지름 ±0.05 (0.05mm 간격으로 전체 형상 비교).</li>
      <li>나사부 바깥지름: ${c.id === 'gn' ? '호칭 −0.3 ~ +0.02' : '도면의 나사 공차표 범위 (M16×2: 15.682 ~ 15.962)'}. 나사: 피치 일치, 골지름 d−1.4P ~ d−1.1P, 나사 구간을 모두 가공.</li>
      <li>점수 = 통과 항목 비율. 모든 항목 통과 = 정답.${c.id === 'gn' ? ' 부품②(널링)는 범용 선반 가공이라 채점하지 않습니다.' : ' 나사 바깥지름은 공차표 안쪽인 φ15.85 정도로 가공하면 됩니다.'}</li>
    </ul></section>

  <section class="card" id="h-err"><h2>자주 하는 실수</h2>
    <ul>
      <li>소수점 누락 (<code>X52</code> → 0.052mm) → 급속 이동으로 공작물에 충돌.</li>
      <li>M03 없이 절삭, F 없이 G01, 공구(T) 선택 없이 절삭.</li>
      <li>G00 으로 공작물 안을 지나감 → 충돌. 접근은 공작물 밖에서, 절삭은 G01.</li>
      <li>G02/G03 반대로 → 원호가 뒤집혀 과삭.</li>
      <li>Type II 형상에 W 정삭 여유 → 포켓 벽 과삭.</li>
      <li>G76 의 X 를 바깥지름으로 씀, P·Q 에 소수점, 나사 가공을 G96 으로.</li>
      <li>홈 바이트 기준점(척 쪽 날)을 반대로 생각해 홈 위치가 3mm 어긋남.</li>
    </ul></section>
  </div></div>`;
}

// 목차 이동 (해시 라우터와 충돌하지 않도록)
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-j]');
  if (!a) return;
  e.preventDefault();
  const el = document.getElementById(a.dataset.j);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
