import balance from '../data/balance.json' with { type: 'json' };
import { InputBuffer } from '../core/inputBuffer.js';

// 전투 로직이 다루는 캐릭터. 좌표는 미터, 속도는 m/s, (x, y)는 발 위치다.
export class Fighter {
  buffer = new InputBuffer();
  actionId = 0; // 상태나 기술이 새로 시작될 때마다 늘어난다.

  constructor(data) {
    this.data = data;
    this.reset(0, 1);
  }

  reset(x, facing) {
    this.x = this.prevX = x;
    this.y = this.prevY = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing; // 1: 오른쪽, -1: 왼쪽
    this.health = this.maxHealth;
    this.gauge = 0;
    this.enraged = false; // 보스가 격노한 상태인지
    this.stunFrames = 0;
    this.charge = null; // 'charge' 상태에서 모으는 중인 { button, combo }
    this.blockPress = -Infinity; // 막기를 마지막으로 누른 프레임
    this.parryStart = -Infinity; // 패링 판정이 시작된 프레임
    this.breakChain();
    this.buffer.clear();
    this.enter('idle');
  }

  // 캐릭터 데이터에 health가 없으면 기본 체력을 쓴다.
  get maxHealth() {
    return this.data.health ?? balance.health;
  }

  // 난이도 배율 (GDD 6-5). 도전 상대만 있고, 각성하면 커진다.
  get scale() {
    const { scale } = this.data;
    if (!scale) return 1;
    return this.enraged ? scale.awaken : scale.start;
  }

  // 데미지에는 배율의 절반만 반영한다. 체력과 함께 그대로 올리면 지나치게 가혹하다.
  get damageRate() {
    return 1 + (this.scale - 1) / 2;
  }

  // 준비 동작 동안 맞아도 끊기지 않는다 (데미지는 그대로 받는다).
  get armored() {
    return this.stateFrame < (this.move?.armor ?? 0);
  }

  get grounded() {
    return this.y === 0;
  }

  get moveConnected() {
    return this.connectedHit >= 0;
  }

  get gaugeFull() {
    return this.gauge >= balance.gaugeMax;
  }

  addGauge(amount = 0) {
    this.gauge = Math.min(balance.gaugeMax, this.gauge + amount);
  }

  // 공격 중일 때의 구간: startup(발동) → active(판정) → recovery(경직)
  get movePhase() {
    if (!this.move) return null;
    const { startup, active, air } = this.move;
    if (this.landedAt !== null) return 'recovery';
    if (this.stateFrame < startup) return 'startup';
    if (air) return 'active'; // 점프 공격은 착지할 때까지 판정이 남는다.
    return this.stateFrame < startup + active ? 'active' : 'recovery';
  }

  // 기술이 끝나 움직일 수 있을 때까지 남은 프레임. 공중에 있는 점프 공격은 착지 경직만 센다.
  get moveRemaining() {
    if (!this.move) return 0;
    const { startup, active, recovery, air } = this.move;
    if (air) return recovery - (this.landedAt === null ? 0 : this.stateFrame - this.landedAt);
    return startup + active + recovery - this.stateFrame;
  }

  // 공중에서 자세를 잡는 동안 잠깐 떠 있는다 (점프 강공격).
  get hovering() {
    return Boolean(this.move?.hover) && this.movePhase === 'startup';
  }

  enter(state) {
    this.state = state;
    this.stateFrame = 0;
    this.move = null;
    this.moveId = null;
    this.landedAt = null; // 점프 공격이 착지한 stateFrame
    this.connectedHit = -1; // 지금 기술에서 마지막으로 맞힌 타격 번호
    this.actionId++;
  }

  // 이어지는 중인 콤보 입력. deadline 프레임까지 누른 공격만 다음 입력으로 인정한다.
  continueChain(inputs, deadline) {
    this.chain = { inputs, deadline };
  }

  breakChain() {
    this.chain = { inputs: [], deadline: -Infinity };
  }

  // 데이터의 박스({x, y}는 중심, x는 앞쪽이 +)를 월드 좌표로 바꾼다.
  worldBox({ x, y, w, h }) {
    const cx = this.x + x * this.facing;
    const cy = this.y + y;
    return { left: cx - w / 2, right: cx + w / 2, bottom: cy - h / 2, top: cy + h / 2 };
  }
}
