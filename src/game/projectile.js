import balance from '../data/balance.json' with { type: 'json' };
import { STEP } from '../core/loop.js';

// 투사체. 데이터는 fighters.json의 projectiles에 있고 두 종류다.
//   직선: speed(m/s)로 range(m)만큼 날아가며 box에 닿으면 맞는다.
//         angle(도)이 있으면 기울어져 날아가고, 바닥에 닿으면 사라진다.
//   낙하: fall이 있으면 상대가 있던 자리로 떨어지고, 바닥에 닿는 순간 box 안에 있으면 맞는다.
export class Projectile {
  age = 0;
  done = false;

  constructor(owner, spawn, opponent) {
    const data = owner.data.projectiles[spawn.id];
    this.owner = owner;
    this.actionId = owner.actionId; // 이 투사체를 쏜 동작
    this.data = data;
    this.facing = owner.facing;
    if (data.fall) {
      const { height, lead, frames, range } = data.fall;
      const ahead = (opponent.x - owner.x) * owner.facing;
      this.targetX = owner.x + Math.max(0, Math.min(range, ahead)) * owner.facing;
      this.x = this.targetX - lead * owner.facing;
      this.y = height;
      this.vx = (lead * owner.facing) / (frames * STEP);
      this.vy = -height / (frames * STEP);
      this.life = frames;
    } else {
      const [x, y] = spawn.at;
      const angle = ((data.angle ?? 0) * Math.PI) / 180;
      this.x = owner.x + x * owner.facing;
      this.y = owner.y + y;
      this.vx = data.speed * Math.cos(angle) * owner.facing;
      this.vy = data.speed * Math.sin(angle);
      this.life = Math.round(data.range / data.speed / STEP);
    }
    this.prevX = this.x;
    this.prevY = this.y;
  }

  get landed() {
    return Boolean(this.data.fall) && this.age >= this.life;
  }

  step() {
    this.x += this.vx * STEP;
    this.y = Math.max(0, this.y + this.vy * STEP);
    this.age++;
  }

  // 맞히지 못하고 사라질 때가 됐는지
  get expired() {
    return this.age >= this.life || this.y <= 0 || Math.abs(this.x) > balance.stage.halfWidth + 1.5;
  }

  // 지금 맞을 수 있는 판정 박스. 낙하형은 바닥에 닿는 프레임에만 있다.
  get box() {
    if (this.done || (this.data.fall && !this.landed)) return null;
    const { w, h } = this.data.box;
    const bottom = this.data.fall ? 0 : this.y - h / 2;
    return { left: this.x - w / 2, right: this.x + w / 2, bottom, top: bottom + h };
  }
}
