import * as THREE from 'three';

// 캐릭터 앞쪽(카메라 쪽)에 서 있는 꽃이나 버섯은 캐릭터를 가리므로 이 깊이(m)부터 바닥만 그린다.
const CLEAR_FRONT = -0.4;
const MAP_DEPTH = 16; // 맵의 앞쪽 끝(z)
const FLOOR_SHIFT = 8; // 앞쪽 바닥을 이어 붙일 때 옮기는 거리. 이 폭만큼은 바닥이 평평하다.
const FLOOR_COPIES = 2;
const MOTE_AREA = { w: 18, h: 6, d: 6 }; // 빛 입자가 떠다니는 범위(m)
const belowFloor = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.02);
const behindFighters = new THREE.Plane(new THREE.Vector3(0, 0, -1), CLEAR_FRONT);

// 횡스크롤 맵을 무대 배경으로 놓는다. 맵의 origin 지점이 로직 좌표 (0, 0)에 온다.
export class StageView {
  #group = null;
  #materials = [];
  #motes = null;
  #time = 0;

  // stages: stages.json, models: Map(경로 → gltf)
  constructor(scene, stages, models) {
    this.scene = scene;
    this.stages = stages;
    this.models = models;
  }

  show(id) {
    this.clear();
    const { model, origin, sky, tint = '#ffffff', motes } = this.stages[id];
    const { scene: source } = this.models.get(model);
    this.#group = new THREE.Group();
    this.#group.add(this.#copy(source, origin, tint));

    // 맵의 앞쪽 끝이 화면에 보이지 않도록, 같은 맵의 바닥만 앞으로 옮겨 이어 붙인다.
    const edge = MAP_DEPTH - origin[2];
    for (let i = 0; i < FLOOR_COPIES; i++) {
      const start = edge + FLOOR_SHIFT * i;
      const clip = [new THREE.Plane(new THREE.Vector3(0, 0, 1), -start), belowFloor];
      const floor = this.#copy(source, origin, tint, clip);
      floor.position.z += FLOOR_SHIFT * (i + 1);
      this.#group.add(floor);
    }
    if (motes) this.#addMotes(motes);
    this.scene.background = new THREE.Color(sky);
    this.scene.add(this.#group);
  }

  // 밤 무대에 떠다니는 작은 빛. 개수와 색, 솟아오르는 속도는 stages.json에 있다.
  #addMotes({ color, count, rise }) {
    const { w, h, d } = MOTE_AREA;
    const spots = Array.from({ length: count }, () => [
      (Math.random() - 0.5) * w,
      Math.random() * h,
      -Math.random() * d,
    ]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(), 3));
    const material = new THREE.PointsMaterial({ color, size: 0.16, transparent: true, opacity: 0.85 });
    this.#materials.push(material);
    this.#motes = { points: new THREE.Points(geometry, material), spots, rise };
    this.#group.add(this.#motes.points);
  }

  update(dt) {
    if (!this.#motes) return;
    this.#time += dt;
    const { points, spots, rise } = this.#motes;
    const { position } = points.geometry.attributes;
    spots.forEach(([x, y], i) => {
      position.setX(i, x + Math.sin(this.#time * 0.7 + i) * 0.4);
      position.setY(i, (y + this.#time * rise) % MOTE_AREA.h);
    });
    position.needsUpdate = true;
  }

  #copy(source, [x, y, z], tint, clippingPlanes) {
    const model = source.clone();
    model.position.set(-x, -y, -z);
    model.traverse((node) => {
      if (!node.isMesh) return;
      const material = node.material.clone();
      material.color.multiply(new THREE.Color(tint));
      material.clippingPlanes = clippingPlanes ?? [behindFighters, belowFloor];
      material.clipIntersection = !clippingPlanes; // 둘 중 하나만 만족해도 그린다.
      node.material = material;
      this.#materials.push(material);
    });
    return model;
  }

  clear() {
    if (this.#group) this.scene.remove(this.#group);
    for (const material of this.#materials) material.dispose();
    this.#materials = [];
    this.#motes?.points.geometry.dispose();
    this.#motes = null;
    this.#group = null;
  }
}
