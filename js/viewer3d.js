// 3D 보기 (three.js — CDN 에서 불러옴, 인터넷 연결 필요)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { polyline, topSegs } from './geom.js';

// 나사: 원주 방향 줄무늬 한 줄 / 널링: X 자 무늬 한 칸 → repeat 로 반복
function patternTexture(kind, ru, rv) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  if (kind === 'thread') {
    const gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, '#e6ebf0'); gr.addColorStop(0.45, '#aab4be'); gr.addColorStop(0.5, '#4b5560'); gr.addColorStop(0.55, '#aab4be'); gr.addColorStop(1, '#e6ebf0');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  } else {
    g.fillStyle = '#d8c39c';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#6b5a3c';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(ru, rv);
  return t;
}

// 반단면 점열 (x, r) → LatheGeometry (y = x 축 방향)
function lathe(pts, seg = 96) {
  const v = pts.map(([x, r]) => new THREE.Vector2(Math.max(r, 0), x));
  return new THREE.LatheGeometry(v, seg);
}

function bandGeom(x0, x1, r, seg = 96) {
  const g = new THREE.CylinderGeometry(r, r, x1 - x0, seg, 1, true);
  g.translate(0, (x0 + x1) / 2, 0);
  return g;
}

export function mountViewer(host, d) {
  const has2 = !!d.part2;            // 산업기사는 축 부품 1개 (부품②·조립 없음)
  host.innerHTML = `<div class="v3d"><canvas></canvas>
    <div class="v3d-bar">
      ${has2 ? `<button class="btn sm on" data-m="asm">조립</button>
      <button class="btn sm" data-m="exp">분해</button>
      <button class="btn sm" data-m="p1">부품①</button>
      <button class="btn sm" data-m="p2">부품②</button>` : '<button class="btn sm on" data-m="p1">부품</button>'}
      <button class="btn sm" data-m="cut">단면</button>
    </div>
    <div class="v3d-hint">드래그: 회전 · 휠/핀치: 확대 · 오른쪽 드래그(두 손가락): 이동</div></div>`;
  const canvas = host.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 2.2);
  dl.position.set(80, 120, 160);
  scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0xffffff, 0.8);
  dl2.position.set(-120, -40, -80);
  scene.add(dl2);

  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  const steel = (color) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.38, side: THREE.DoubleSide, clippingPlanes: [] });

  // 부품①
  const g1 = lathe(polyline(topSegs(d.part1.segs), 0.25));
  const m1 = steel(0xb9c3cd);
  const part1 = new THREE.Group();
  part1.add(new THREE.Mesh(g1, m1));
  for (const t of d.part1.threads || []) {
    // 모따기 부분을 뺀 완전 나사부에 나사산 무늬
    const lo = t.x0 + 0.1, hi = t.x1 - 1.6;
    if (hi <= lo) continue;
    const tex = patternTexture('thread', 1, (hi - lo) / t.p);
    const mt = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide, clippingPlanes: [] });
    part1.add(new THREE.Mesh(bandGeom(lo, hi, t.d / 2 + 0.03), mt));
  }

  // 부품② (닫힌 단면 루프 그대로 회전 → 속이 빈 링)
  const part2 = new THREE.Group();
  if (has2) {
    const loop = polyline(d.part2.segs, 0.25);
    loop.push(loop[0]);
    const g2 = lathe(loop);
    const m2 = steel(0xd2b48c);
    part2.add(new THREE.Mesh(g2, m2));
  }
  for (const k of (has2 && d.part2.knurls) || []) {
    const lo = k.x0 + 2.1, hi = k.x1 - 2.1;   // 양끝 모따기 제외
    if (hi <= lo) continue;
    const tex = patternTexture('knurl', Math.round((Math.PI * k.d) / 2.2), (hi - lo) / 2.2);
    const mt = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.4, roughness: 0.55, side: THREE.DoubleSide, clippingPlanes: [] });
    part2.add(new THREE.Mesh(bandGeom(lo, hi, k.d / 2 + 0.04), mt));
  }

  // 축을 가로(x) 방향으로
  const root = new THREE.Group();
  root.rotation.z = -Math.PI / 2;
  root.add(part1, part2);
  scene.add(root);
  let userMoved = false;
  let fitCam = null;

  const allMats = [];
  root.traverse((o) => { if (o.material) allMats.push(o.material); });

  let mode = has2 ? 'asm' : 'p1';
  const EXP = 45;
  const extent = () => (has2 ? d.asmTotal + (mode === 'exp' ? EXP : 0) : d.L);
  const apply = () => {
    part1.visible = mode !== 'p2';
    part2.visible = has2 && mode !== 'p1';
    part2.position.y = has2 ? d.asmX + (mode === 'exp' ? EXP : 0) : 0;
    root.position.x = -extent() / 2;
    if (typeof fitCam === 'function' && !userMoved) fitCam();
    const cut = mode === 'cut';
    for (const m of allMats) { m.clippingPlanes = cut ? [clip] : []; m.needsUpdate = true; }
    host.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
  };
  host.querySelector('.v3d-bar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    apply();
  });
  apply();

  controls.target.set(0, 0, 0);
  controls.addEventListener('start', () => { userMoved = true; });
  const dir = new THREE.Vector3(30, 70, 150).normalize();
  // 조립 전체(길이 asmTotal, 지름 ~60)가 화면에 들어오도록 카메라 거리 계산
  fitCam = () => {
    const vf = (camera.fov * Math.PI) / 180;
    const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    const half = (extent() + 50) / 2;
    const dist = Math.max(half / Math.tan(hf / 2), 45 / Math.tan(vf / 2)) * 1.05;
    camera.position.copy(dir).multiplyScalar(dist);
    controls.target.set(0, 0, 0);
  };

  const resize = () => {
    const r = host.querySelector('.v3d').getBoundingClientRect();
    if (!r.width) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
    if (!userMoved) fitCam();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host.querySelector('.v3d'));
  resize();
  let alive = true;
  const loopFn = () => {
    if (!alive) return;
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loopFn);
  };
  loopFn();
  return () => { alive = false; ro.disconnect(); renderer.dispose(); };
}
