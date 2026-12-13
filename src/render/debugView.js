import * as THREE from 'three';
import { isInvulnerable } from '../game/hit.js';
import { currentHit, moveLength } from '../game/moves.js';
import balance from '../data/balance.json' with { type: 'json' };

const COLORS = { push: 0xf2d24b, hurt: 0x59e08a, hit: 0xff4d4d };

// 판정 박스, FSM 상태, 프레임을 보여 준다. 보간하지 않은 로직 값을 그대로 그린다.
export class DebugView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.boxes = [createBoxes(this.group), createBoxes(this.group)];
    this.projectileBoxes = Array.from({ length: 8 }, () => createBoxes(this.group).hit);

    this.text = document.createElement('pre');
    this.text.id = 'debug';
    this.text.hidden = true;
    document.body.append(this.text);
  }

  get visible() {
    return this.group.visible;
  }

  toggle() {
    this.group.visible = !this.group.visible;
    this.text.hidden = !this.group.visible;
  }

  update({ battle, controllers, game, phase, phaseFrame }, paused) {
    if (!this.visible) return;

    const { w, h } = balance.pushbox;
    battle.fighters.forEach((fighter, i) => {
      place(this.boxes[i].push, fighter.worldBox({ x: 0, y: h / 2, w, h }));
      place(this.boxes[i].hurt, isInvulnerable(fighter) ? null : fighter.worldBox(fighter.data.hurtbox));
      // 이미 맞힌 뒤에도 판정 구간 동안은 계속 보여 준다.
      place(this.boxes[i].hit, currentHit(fighter)?.box ?? null);
    });
    this.projectileBoxes.forEach((box, i) => place(box, battle.projectiles[i]?.box ?? null));

    this.text.textContent = [
      `${game}판 ${phase} ${phaseFrame}  frame ${battle.frame}${paused ? '  [일시정지]' : ''}   거리 ${distance(battle)}m`,
      ...battle.fighters.map((f, i) => `${i + 1}P ${describe(f)}`),
      controllers[1].label,
      '노랑 밀어내기 · 초록 피격 · 빨강 공격',
      '1 소드맨 · 2 위치 · T 상대 바꾸기 · G 게이지 채우기 · K 상대 체력 1 · R 초기화 · P 일시정지 · . 한 프레임 · F2 끄기',
    ].join('\n');
  }
}

const distance = ({ fighters: [a, b] }) => Math.abs(a.x - b.x).toFixed(2);

function describe(f) {
  let length = '';
  if (f.move) length = `/${moveLength(f.move)} ${f.movePhase}`;
  else if (['hitstun', 'blockstun', 'parried'].includes(f.state)) length = `/${f.stunFrames}`;
  return `${f.state} ${f.stateFrame}${length}  hp ${f.health}  게이지 ${Math.floor(f.gauge)}  콤보 [${f.chain.inputs.map((i) => i.button).join(' ')}]  x ${f.x.toFixed(2)} y ${f.y.toFixed(2)}`;
}

function createBoxes(parent) {
  const outline = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]];
  const geometry = new THREE.BufferGeometry().setFromPoints(
    outline.map((p) => new THREE.Vector3(...p)),
  );
  return Object.fromEntries(
    Object.entries(COLORS).map(([name, color]) => {
      const box = new THREE.LineLoop(
        geometry,
        new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }),
      );
      box.renderOrder = 1;
      box.visible = false;
      parent.add(box);
      return [name, box];
    }),
  );
}

function place(mesh, box) {
  mesh.visible = box !== null;
  if (!box) return;
  mesh.position.set((box.left + box.right) / 2, (box.bottom + box.top) / 2, 0);
  mesh.scale.set(box.right - box.left, box.top - box.bottom, 1);
}
