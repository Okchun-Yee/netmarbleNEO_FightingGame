import * as THREE from 'three';
import effects from '../data/effects.json' with { type: 'json' };
import { numberPose } from './impact.js';
import { loadJson, loadTexture } from './resources.js';

// 숫자 시트를 읽는다. 글자 순서와 색 줄은 리소스팩의 표를 따른다.
export async function loadGlyphs(name) {
  const { [name]: entry } = await loadJson('VFX/vfx_sheets.json');
  const { file, chars, glyph_w: width, glyph_h: height, rows } = entry;
  return { chars, rows, aspect: width / height, texture: await loadTexture(file) };
}

// 맞은 캐릭터의 머리 쪽에서 튀어 오르는 데미지 숫자. 멀리 밀려나도 누가 맞았는지 보이게 좌우로 따라간다.
export class DamageNumbers {
  #numbers = [];

  constructor(scene, glyphs) {
    this.scene = scene;
    this.glyphs = glyphs;
    this.materials = new Map(); // 불투명도 → 재질
  }

  clear() {
    for (const number of this.#numbers) this.#remove(number);
    this.#numbers = [];
  }

  add({ damage, attacker, defender }, { color, opacity, size }) {
    const mesh = new THREE.Mesh(this.#geometry(String(damage), color, size), this.#material(opacity));
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    const { arc, drop } = effects.number;
    const { y, h } = defender.data.hurtbox;
    const away = Math.sign(defender.x - attacker.x) || attacker.facing; // 때린 쪽의 반대로 날아간다.
    const drift = away * (arc.vx + (Math.random() - 0.5) * arc.spread);
    const number = { mesh, defender, y: defender.y + y + h / 2 - drop, drift, time: 0 };
    this.#numbers.push(number);
    this.#place(number, 1);
  }

  update(alpha, dt) {
    this.#numbers = this.#numbers.filter((number) => {
      number.time += dt;
      if (this.#place(number, alpha)) return true;
      this.#remove(number);
      return false;
    });
  }

  #place({ mesh, defender, y, drift, time }, alpha) {
    const pose = numberPose(time, drift);
    if (!pose) return false;
    const x = THREE.MathUtils.lerp(defender.prevX, defender.x, alpha);
    mesh.position.set(x + pose.x, y + pose.y, 0);
    mesh.scale.setScalar(pose.scale);
    return true;
  }

  #remove({ mesh }) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
  }

  // 글자 부분만 그린다. 캐릭터와 이펙트보다 앞에 보인다.
  #material(opacity) {
    if (!this.materials.has(opacity)) {
      const material = new THREE.MeshBasicMaterial({
        map: this.glyphs.texture,
        opacity,
        transparent: true, // 이펙트(renderOrder 1)보다 나중에 그리기 위한 분류이기도 하다.
        depthTest: false,
        depthWrite: false,
      });
      this.materials.set(opacity, material);
    }
    return this.materials.get(opacity);
  }

  // 글자마다 사각형 하나씩, 전체의 가운데가 원점에 오게 놓는다.
  #geometry(text, color, height) {
    const { chars, rows, aspect } = this.glyphs;
    const width = height * aspect;
    const row = rows.indexOf(color);
    const [bottom, top] = [1 - (row + 1) / rows.length, 1 - row / rows.length];
    const positions = [];
    const uvs = [];
    const indices = [];
    [...text].forEach((char, i) => {
      const center = (i - (text.length - 1) / 2) * width;
      const column = chars.indexOf(char);
      const [left, right] = [column / chars.length, (column + 1) / chars.length];
      const [x0, x1, y1] = [center - width / 2, center + width / 2, height / 2];
      positions.push(x0, -y1, 0, x1, -y1, 0, x1, y1, 0, x0, y1, 0);
      uvs.push(left, bottom, right, bottom, right, top, left, top);
      indices.push(...[0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return geometry;
  }
}
