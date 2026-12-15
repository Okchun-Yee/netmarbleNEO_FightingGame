import * as THREE from 'three';
import { loadJson, loadTexture } from './resources.js';

const FLAT_HEIGHT = 0.03;
const RAGE_FX = { sheet: 'swordsman_charge_aura', size: 2.8 };
const RAGE_HEIGHT = 1.1;
// 타격 결과마다 닿은 자리에 띄우는 공용 이펙트
const CONTACT_FX = {
  hit: { sheet: 'hit_spark', size: 1.3 },
  block: { sheet: 'swordsman_shield_guard', size: 1.5 },
  break: { sheet: 'swordsman_shield_guard', size: 2.4, tint: '#ff7060' },
  parry: { sheet: 'swordsman_parry', size: 2.2 },
};

// 이름 목록에 있는 스프라이트 시트를 읽는다. 프레임 수와 속도는 리소스팩의 표를 따른다.
export async function loadSheets(names) {
  const table = await loadJson('VFX/vfx_sheets.json');
  const entries = await Promise.all(
    names.map(async (name) => {
      const { file, frames, fps, loop } = table[name];
      const flat = new THREE.MeshBasicMaterial({
        map: await loadTexture(file),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide, // 왼쪽을 볼 때 거울 반전하면 뒷면이 보인다.
      });
      // 세워 두는 이펙트는 캐릭터와 깊이가 같으므로 깊이 검사 없이 항상 앞에 그린다.
      const standing = flat.clone();
      standing.depthTest = false;
      return [name, { frames, fps, loop, flat, standing }];
    }),
  );
  return new Map(entries);
}

// 전투 상황을 보고 이펙트를 띄운다. 로직에는 아무 영향도 주지 않는다.
export class VfxView {
  #effects = [];

  constructor(scene, sheets) {
    this.scene = scene;
    this.sheets = sheets;
  }

  clear() {
    for (const effect of this.#effects) this.#remove(effect);
    this.#effects = [];
  }

  // 로직 한 프레임이 끝날 때마다 호출해 새로 띄울 이펙트를 찾는다.
  observe(battle) {
    for (const event of battle.events) this.#onEvent(event);
    if (battle.freeze > 0 && !battle.events.length) return;
    for (const fighter of battle.fighters) {
      const list = fighter.move?.fx ?? fighter.data.clips[fighter.state]?.fx ?? [];
      for (const fx of list) {
        if (fx.frame === fighter.stateFrame) this.#addFighterFx(fighter, fx);
      }
      if (fighter.landedAt === fighter.stateFrame) {
        for (const fx of fighter.move.landFx ?? []) this.#addFighterFx(fighter, fx);
      }
    }
  }

  #onEvent(event) {
    const contact = CONTACT_FX[event.type];
    if (contact) {
      const { x, y, defender } = event;
      this.#add({ ...contact, x, y, facing: defender.facing });
    } else if (event.type === 'spawn') {
      this.#addProjectile(event.projectile);
    } else if (event.type === 'rage') {
      const { fighter } = event;
      const { tint, fx } = fighter.data.rage;
      if (fx) this.#add({ ...fx, facing: 1, x: fighter.x, y: fx.size / 2 });
      // 격노한 동안 캐릭터를 따라다닌다.
      const alive = () => fighter.enraged && fighter.state !== 'ko';
      this.#add({ ...RAGE_FX, tint, facing: 1, follow: fighter, offsetY: RAGE_HEIGHT, alive });
    } else if (event.type === 'vanish') {
      const { x, y, facing, data } = event.projectile;
      const lowest = data.endSize * (data.endRise ?? 0.35); // 폭발이 바닥에 묻히지 않게 올린다.
      this.#add({ sheet: data.endFx, size: data.endSize, x, y: Math.max(y, lowest), facing });
    }
  }

  // 반복 이펙트는 그 동작이 끝나거나 정해진 프레임이 지나면 사라진다.
  #addFighterFx(fighter, { sheet, at, size, tint, flat, frames = Infinity }) {
    const { actionId, facing } = fighter;
    const startFrame = fighter.stateFrame;
    this.#add({
      sheet,
      size,
      tint,
      flat,
      facing,
      x: fighter.x + at[0] * facing,
      y: fighter.y + at[1],
      alive: () => fighter.actionId === actionId && fighter.stateFrame - startFrame < frames,
    });
  }

  #addProjectile(projectile) {
    const { data, facing, vx, vy } = projectile;
    const alive = () => !projectile.done;
    // 시트에 그려진 방향(spriteAngle)이 실제로 날아가는 방향을 향하도록 돌린다.
    const drawn = THREE.MathUtils.degToRad(data.spriteAngle ?? 0);
    const rotation = Math.atan2(vy, vx) - (facing > 0 ? drawn : Math.PI - drawn);
    // 빛 기둥처럼 떨어지는 모습 없이 바닥 표시와 착탄만 보이는 것은 sheet가 없다.
    if (data.sheet) this.#add({ sheet: data.sheet, size: data.size, tint: data.tint, facing, rotation, follow: projectile, alive });
    if (data.groundFx) {
      this.#add({ flat: true, y: 0, ...data.groundFx, facing, x: projectile.targetX, alive });
    }
  }

  #add({ sheet: name, size, tint, flat = false, facing, rotation = 0, x = 0, y = 0, follow, offsetY = 0, alive }) {
    const sheet = this.sheets.get(name);
    if (!sheet) throw new Error(`읽지 않은 이펙트입니다 (fighters.json 확인): ${name}`);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      flat ? sheet.flat : tint ? tinted(sheet, tint) : sheet.standing,
    );
    mesh.scale.x = facing;
    if (flat) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, FLAT_HEIGHT, 0);
    } else {
      mesh.rotation.z = rotation;
      mesh.position.set(x, y, 0);
      mesh.renderOrder = 1;
    }
    this.scene.add(mesh);
    const effect = { mesh, sheet, follow, offsetY, alive, time: 0 };
    this.#effects.push(effect);
    showFrame(effect, 0);
  }

  update(alpha, dt) {
    this.#effects = this.#effects.filter((effect) => {
      const { sheet, follow, offsetY, mesh } = effect;
      effect.time += dt;
      const frame = Math.floor(effect.time * sheet.fps);
      const finished = sheet.loop ? !effect.alive?.() : frame >= sheet.frames;
      if (finished) {
        this.#remove(effect);
        return false;
      }
      showFrame(effect, frame % sheet.frames);
      if (follow) {
        mesh.position.x = THREE.MathUtils.lerp(follow.prevX, follow.x, alpha);
        mesh.position.y = THREE.MathUtils.lerp(follow.prevY, follow.y, alpha) + offsetY;
      }
      return true;
    });
  }

  #remove({ mesh }) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
  }
}

// 색을 바꾼 재질은 시트마다 한 번만 만들어 다시 쓴다.
function tinted(sheet, color) {
  sheet.tints ??= new Map();
  if (!sheet.tints.has(color)) {
    const material = sheet.standing.clone();
    material.color.set(color);
    sheet.tints.set(color, material);
  }
  return sheet.tints.get(color);
}

// 가로로 이어 붙인 시트에서 index번째 칸만 보이게 한다.
function showFrame({ mesh, sheet }, index) {
  const left = index / sheet.frames;
  const right = (index + 1) / sheet.frames;
  const uv = mesh.geometry.attributes.uv;
  uv.setX(0, left);
  uv.setX(1, right);
  uv.setX(2, left);
  uv.setX(3, right);
  uv.needsUpdate = true;
}
