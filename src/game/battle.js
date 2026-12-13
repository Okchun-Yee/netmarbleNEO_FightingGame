import balance from '../data/balance.json' with { type: 'json' };
import { STEP } from '../core/loop.js';
import { Fighter } from './fighter.js';
import { updateState } from './combatFsm.js';
import { resolveHits } from './hit.js';
import { Projectile } from './projectile.js';

const { stage, pushbox } = balance;
const clampToStage = (x) => Math.max(-stage.halfWidth, Math.min(stage.halfWidth, x));

// 두 캐릭터의 대전 한 판. step()을 1/60초마다 한 번 호출한다.
export class Battle {
  constructor(leftData, rightData) {
    this.fighters = [new Fighter(leftData), new Fighter(rightData)];
    this.reset();
  }

  reset() {
    this.frame = 0;
    this.freeze = 0; // 특수공격 컷인 때문에 멈춰 있을 남은 프레임
    this.finished = false; // 승패가 정해져 더는 맞지 않는지 (Round가 정한다)
    this.projectiles = [];
    this.events = []; // 이번 프레임에 일어난 일 (hit, block, break, parry, spawn, vanish, special, rage)
    this.fighters[0].reset(-stage.startDistance / 2, 1);
    this.fighters[1].reset(stage.startDistance / 2, -1);
  }

  get isOver() {
    return this.fighters.some((f) => f.state === 'ko');
  }

  step(commands) {
    const [a, b] = this.fighters;
    this.events = [];
    for (const object of [...this.fighters, ...this.projectiles]) {
      object.prevX = object.x;
      object.prevY = object.y;
    }
    if (this.freeze > 0) {
      // 멈춰 있는 동안 누른 입력도 풀린 직후에 쓸 수 있게 기록한다.
      this.fighters.forEach((f, i) => f.buffer.record(commands[i], this.frame, f.facing));
      this.freeze--;
      return;
    }

    this.frame++;
    updateState(a, commands[0], b, this.frame);
    updateState(b, commands[1], a, this.frame);
    this.fighters.forEach(move);
    separate(a, b);
    for (const projectile of this.projectiles) projectile.step();
    this.#spawn(a, b);
    this.#spawn(b, a);
    if (!this.finished) {
      this.events.push(...resolveHits(this.fighters, this.projectiles, this.frame));
    }
    this.#removeProjectiles();
    this.fighters.forEach((fighter) => this.#updateRage(fighter));

    for (const fighter of this.fighters) {
      if (fighter.move?.cutin && fighter.stateFrame === 0) {
        this.freeze = balance.cutinFrames;
        this.events.push({ type: 'special', fighter });
      }
    }
  }

  // 보스는 체력이 줄면 격노해서 맞히지 않아도 게이지가 차오른다.
  #updateRage(fighter) {
    const { rage } = fighter.data;
    if (!rage || fighter.state === 'ko') return;
    if (!fighter.enraged && fighter.health <= fighter.maxHealth * rage.healthRate) {
      fighter.enraged = true;
      fighter.addGauge(rage.startGauge);
      this.events.push({ type: 'rage', fighter });
    }
    if (fighter.enraged) fighter.addGauge(rage.gaugePerSecond * STEP);
  }

  #spawn(fighter, opponent) {
    for (const spawn of fighter.move?.spawns ?? []) {
      if (spawn.frame !== fighter.stateFrame) continue;
      const projectile = new Projectile(fighter, spawn, opponent);
      this.projectiles.push(projectile);
      this.events.push({ type: 'spawn', projectile });
    }
  }

  // 맞았거나 사거리가 끝난 투사체를 없앤다.
  #removeProjectiles() {
    for (const projectile of this.projectiles) {
      if (!projectile.done && !projectile.expired) continue;
      projectile.done = true;
      this.events.push({ type: 'vanish', projectile });
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }
}

// 이 상태에서는 밀려나거나 파고드는 속도가 서서히 줄어든다.
const SLIDING = new Set(['attack', 'hitstun', 'blockstun', 'parried', 'down', 'getup', 'ko']);

function move(fighter) {
  fighter.x = clampToStage(fighter.x + fighter.vx * STEP);
  if (fighter.grounded && SLIDING.has(fighter.state)) fighter.vx *= balance.knockbackDamping;

  if (!fighter.grounded || fighter.vy > 0) {
    if (!fighter.hovering) fighter.vy -= balance.gravity * STEP;
    fighter.y = Math.max(0, fighter.y + fighter.vy * STEP);
    if (fighter.grounded) fighter.vy = 0;
  }
}

// 두 캐릭터가 겹치면 좌우로 밀어낸다. 한쪽이 벽에 막혀 있으면 다른 쪽이 전부 밀린다.
function separate(a, b) {
  // 낮게 미끄러지는 기술(low)은 점프로 넘을 수 있다.
  const lower = a.y <= b.y ? a : b;
  if (Math.abs(a.y - b.y) >= (lower.move?.low ?? pushbox.h)) return;
  const gap = b.x - a.x;
  const overlap = Math.min(pushbox.w - Math.abs(gap), pushbox.maxStep);
  if (overlap <= 0) return;

  const direction = Math.sign(gap) || a.facing;
  const ax = a.x - (direction * overlap) / 2;
  const bx = b.x + (direction * overlap) / 2;
  a.x = clampToStage(ax - (bx - clampToStage(bx)));
  b.x = clampToStage(bx - (ax - clampToStage(ax)));
}
