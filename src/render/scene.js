import * as THREE from 'three';

const FOV = 30;
const LOOK_HEIGHT = 1.35;
const MIN_VIEW_WIDTH = 7.2; // 두 캐릭터가 붙어 있을 때 화면에 보이는 폭(m)
const VIEW_MARGIN = 3; // 두 캐릭터 바깥쪽 여백의 합(m)
const JUMP_FOLLOW = 0.35; // 점프한 높이를 카메라가 따라가는 비율

// 렌더러, 조명, 측면 카메라. 무대 배경은 StageView가 넣는다. 로직의 (x, y)는 그대로 three.js의 (x, y, 0)이다.
export class SceneView {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.localClippingEnabled = true;
    document.body.append(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667088, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(0, 5, 6);
    this.scene.add(sun);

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
  // impact: 타격에 따른 흔들림과 당김 (CameraImpact)
  render(a, b, impact) {
    const viewWidth = Math.max(MIN_VIEW_WIDTH, Math.abs(a.x - b.x) + VIEW_MARGIN);
    const viewHeight = viewWidth / this.camera.aspect;
    const distance = ((1 - impact.zoom) * viewHeight) / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const x = (a.x + b.x) / 2 + impact.x;
    // 세로로 여유가 있을수록 시선을 올려 바닥이 화면 아래쪽에 오게 한다.
    const y = Math.max(LOOK_HEIGHT, viewHeight * 0.3) + Math.max(a.y, b.y) * JUMP_FOLLOW + impact.y;
    this.camera.position.set(x, y + distance * 0.06, distance);
    this.camera.lookAt(x, y, 0);
    this.renderer.render(this.scene, this.camera);
  }
}
