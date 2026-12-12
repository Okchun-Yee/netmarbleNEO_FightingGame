import balance from '../data/balance.json' with { type: 'json' };
import { axis } from '../core/input.js';
import { moveLength, startMove } from './moves.js';

// 상태: idle, walk, jump, attack, block, hitstun, blockstun, down, getup, ko
// 피격 쪽 전환(hitstun, blockstun, down, ko)은 hit.js가 일으키고, 끝나는 시점은 여기서 정한다.

export function updateState(fighter, command, opponent, frame) {
  fighter.buffer.record(command, frame, fighter.facing);
  fighter.stateFrame++;

  switch (fighter.state) {
    case 'idle':
    case 'walk':
    case 'block':
      act(fighter, command, opponent, frame);
      break;
    case 'jump':
      if (fighter.grounded) act(fighter, command, opponent, frame);
      break;
    case 'attack':
      if (fighter.stateFrame >= moveLength(fighter.move)) act(fighter, command, opponent, frame);
      break;
    case 'hitstun':
    case 'blockstun':
      if (fighter.stateFrame >= fighter.stunFrames) act(fighter, command, opponent, frame);
      break;
    case 'down':
      if (fighter.grounded && fighter.stateFrame >= balance.downFrames) fighter.enter('getup');
      break;
    case 'getup':
      if (fighter.stateFrame >= balance.getupFrames) act(fighter, command, opponent, frame);
      break;
    case 'ko':
      break;
  }
}

// 자유롭게 움직일 수 있는 프레임의 행동 결정. 우선순위: 공격 > 점프 > 막기 > 이동
function act(fighter, command, opponent, frame) {
  if (opponent.x !== fighter.x) fighter.facing = Math.sign(opponent.x - fighter.x);
  const direction = axis(command);

  const attack = fighter.buffer.takePress(['light', 'heavy'], frame, balance.inputBufferFrames);
  if (attack) {
    startMove(fighter, attack);
    return;
  }
  if (fighter.buffer.takePress(['up'], frame, balance.inputBufferFrames)) {
    fighter.enter('jump');
    fighter.vx = direction * fighter.data.jumpSpeed;
    fighter.vy = fighter.data.jumpVelocity;
    return;
  }
  if (command.held.has('block')) {
    keep(fighter, 'block');
    fighter.vx = 0;
    return;
  }
  if (direction) {
    const { walkSpeed, backSpeed } = fighter.data;
    keep(fighter, 'walk');
    fighter.vx = direction * (direction === fighter.facing ? walkSpeed : backSpeed);
    return;
  }
  keep(fighter, 'idle');
  fighter.vx = 0;
}

// 이미 그 상태면 프레임을 이어서 센다.
function keep(fighter, state) {
  if (fighter.state !== state) fighter.enter(state);
}
