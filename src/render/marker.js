import * as THREE from 'three';

const COLOR = 0xf5b82e;

// 튜토리얼에서 걸어가야 할 곳을 알려 주는 바닥 고리와 화살표
export class MarkerView {
  #time = 0;

  constructor(scene) {
    const material = new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 4, 4), material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.06;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4), material);
    this.arrow.rotation.x = Math.PI;
    this.group = new THREE.Group();
    this.group.add(ring, this.arrow);
    this.group.visible = false;
    scene.add(this.group);
  }

  // x: 로직 좌표. null이면 숨긴다.
  update(x, dt) {
    this.group.visible = x !== null;
    if (x === null) return;
    this.#time += dt;
    this.group.position.x = x;
    this.arrow.position.y = 1.1 + Math.abs(Math.sin(this.#time * 4)) * 0.25;
  }
}
