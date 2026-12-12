import balance from '../data/balance.json' with { type: 'json' };
import { STEP } from '../core/loop.js';
import { Fighter } from './fighter.js';
import { updateState } from './combatFsm.js';
import { resolveHits } from './hit.js';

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
    this.events = []; // 이번 프레임에 일어난 타격과 막기
    this.fighters[0].reset(-stage.startDistance / 2, 1);
    this.fighters[1].reset(stage.startDistance / 2, -1);
  }

  step(commands) {
    const [a, b] = this.fighters;
    this.frame++;
    for (const fighter of this.fighters) {
      fighter.prevX = fighter.x;
      fighter.prevY = fighter.y;
    }
    updateState(a, commands[0], b, this.frame);
    updateState(b, commands[1], a, this.frame);
    this.fighters.forEach(move);
    separate(a, b);
    this.events = resolveHits(this.fighters);
  }
}

// 밀려나는 중인 상태에서는 속도가 서서히 줄어든다. 공격 중에는 벽 앞 반동만 있다.
const SLIDING = new Set(['attack', 'hitstun', 'blockstun', 'down', 'getup', 'ko']);

function move(fighter) {
  fighter.x = clampToStage(fighter.x + fighter.vx * STEP);
  if (fighter.grounded && SLIDING.has(fighter.state)) fighter.vx *= balance.knockbackDamping;

  if (!fighter.grounded || fighter.vy > 0) {
    fighter.vy -= balance.gravity * STEP;
    fighter.y = Math.max(0, fighter.y + fighter.vy * STEP);
    if (fighter.grounded) fighter.vy = 0;
  }
}

// 두 캐릭터가 겹치면 좌우로 밀어낸다. 한쪽이 벽에 막혀 있으면 다른 쪽이 전부 밀린다.
function separate(a, b) {
  if (Math.abs(a.y - b.y) >= pushbox.h) return;
  const gap = b.x - a.x;
  const overlap = Math.min(pushbox.w - Math.abs(gap), pushbox.maxStep);
  if (overlap <= 0) return;

  const direction = Math.sign(gap) || a.facing;
  const ax = a.x - (direction * overlap) / 2;
  const bx = b.x + (direction * overlap) / 2;
  a.x = clampToStage(ax - (bx - clampToStage(bx)));
  b.x = clampToStage(bx - (ax - clampToStage(ax)));
}
