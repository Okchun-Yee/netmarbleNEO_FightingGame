import * as THREE from 'three';
import { isInvulnerable } from '../game/hit.js';
import { moveLength } from '../game/moves.js';
import { DUMMY_MODES } from '../game/training.js';
import balance from '../data/balance.json' with { type: 'json' };

const COLORS = { push: 0xf2d24b, hurt: 0x59e08a, hit: 0xff4d4d };

// 판정 박스, FSM 상태, 프레임을 보여 준다. 보간하지 않은 로직 값을 그대로 그린다.
export class DebugView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this.boxes = [createBoxes(this.group), createBoxes(this.group)];

    this.text = document.createElement('pre');
    this.text.id = 'debug';
    this.text.hidden = true;
    document.body.append(this.text);
  }

  toggle() {
    this.group.visible = !this.group.visible;
    this.text.hidden = !this.group.visible;
  }

  update(battle, training, paused) {
    if (!this.group.visible) return;

    const { w, h } = balance.pushbox;
    battle.fighters.forEach((fighter, i) => {
      place(this.boxes[i].push, fighter.worldBox({ x: 0, y: h / 2, w, h }));
      place(this.boxes[i].hurt, isInvulnerable(fighter) ? null : fighter.worldBox(fighter.data.hurtbox));
      // 이미 맞힌 뒤에도 판정 구간 동안은 계속 보여 준다.
      const active = fighter.movePhase === 'active';
      place(this.boxes[i].hit, active ? fighter.worldBox(fighter.move.hitbox) : null);
    });

    this.text.textContent = [
      `frame ${battle.frame}${paused ? '  [일시정지]' : ''}   거리 ${distance(battle)}m`,
      ...battle.fighters.map((f, i) => `${i + 1}P ${describe(f)}`),
      `허수아비: ${DUMMY_MODES[training.mode]}`,
      '노랑 밀어내기 · 초록 피격 · 빨강 공격',
      'F2 디버그 · T 허수아비 · R 초기화 · P 일시정지 · . 한 프레임',
    ].join('\n');
  }
}

const distance = ({ fighters: [a, b] }) => Math.abs(a.x - b.x).toFixed(2);

function describe(f) {
  let length = '';
  if (f.move) length = `/${moveLength(f.move)} ${f.movePhase}`;
  else if (f.state === 'hitstun' || f.state === 'blockstun') length = `/${f.stunFrames}`;
  return `${f.state} ${f.stateFrame}${length}  hp ${f.health}  x ${f.x.toFixed(2)} y ${f.y.toFixed(2)}`;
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
