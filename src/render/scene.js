import * as THREE from 'three';
import balance from '../data/balance.json' with { type: 'json' };

const FOV = 30;
const LOOK_HEIGHT = 1.35;
const MIN_VIEW_WIDTH = 7.2; // 두 캐릭터가 붙어 있을 때 화면에 보이는 폭(m)
const VIEW_MARGIN = 3; // 두 캐릭터 바깥쪽 여백의 합(m)
const JUMP_FOLLOW = 0.35; // 점프한 높이를 카메라가 따라가는 비율
const FLOOR_DEPTH = 6;

// 렌더러, 조명, 측면 카메라, 바닥. 로직의 (x, y)는 그대로 three.js의 (x, y, 0)이다.
export class SceneView {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    document.body.append(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2a3348);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667088, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(0, 5, 6);
    this.scene.add(sun, createFloor());

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    addEventListener('resize', () => this.#resize());
    this.#resize();
  }

  #resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(devicePixelRatio);
    this.renderer.setSize(innerWidth, innerHeight);
  }

  // 두 캐릭터가 항상 함께 보이도록 가운데를 비추고, 멀어지면 뒤로 물러난다.
  render(a, b) {
    const viewWidth = Math.max(MIN_VIEW_WIDTH, Math.abs(a.x - b.x) + VIEW_MARGIN);
    const viewHeight = viewWidth / this.camera.aspect;
    const distance = viewHeight / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const x = (a.x + b.x) / 2;
    // 세로로 여유가 있을수록 시선을 올려 바닥이 화면 아래쪽에 오게 한다.
    const y = Math.max(LOOK_HEIGHT, viewHeight * 0.3) + Math.max(a.y, b.y) * JUMP_FOLLOW;
    this.camera.position.set(x, y + distance * 0.06, distance);
    this.camera.lookAt(x, y, 0);
    this.renderer.render(this.scene, this.camera);
  }
}

// M3에서 횡스크롤 맵으로 바꾸기 전까지 쓰는 임시 무대: 격자 바닥, 기준선, 좌우 경계
function createFloor() {
  const { halfWidth } = balance.stage;
  const edge = halfWidth + balance.pushbox.w / 2;
  const group = new THREE.Group();

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(edge * 2, FLOOR_DEPTH),
    new THREE.MeshLambertMaterial({ color: 0x55607a }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.03;
  group.add(floor);

  const line = (points, color) =>
    new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))),
      new THREE.LineBasicMaterial({ color }),
    );
  const back = -FLOOR_DEPTH / 2;
  const grid = [];
  for (let x = -halfWidth; x <= halfWidth; x++) grid.push([x, -0.02, back], [x, -0.02, -back]);
  group.add(line(grid, 0x6d7a99));
  group.add(line([[-edge, 0, 0], [edge, 0, 0]], 0xc7d2ee));
  for (const x of [-edge, edge]) {
    group.add(line([[x, 0, 0], [x, 4, 0], [x, 0, back], [x, 4, back], [x, 4, 0], [x, 4, back]], 0xe0a458));
  }
  return group;
}
