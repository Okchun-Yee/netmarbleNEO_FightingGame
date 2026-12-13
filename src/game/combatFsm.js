import balance from '../data/balance.json' with { type: 'json' };
import { axis } from '../core/input.js';
import { holdCombo, matchCombo } from './comboMatcher.js';
import { moveLength, startAirMove, startMove, updateAirMove, updateDash } from './moves.js';

// 상태: idle, walk, jump, attack, charge, block, hitstun, blockstun, parried, down, getup, ko, win
// 피격 쪽 전환(hitstun, blockstun, parried, down, ko)은 hit.js가 일으키고, 끝나는 시점은 여기서 정한다.

const ATTACKS = ['light', 'heavy'];
const AIR_MOVES = { light: 'jump_light', heavy: 'jump_heavy' };

export function updateState(fighter, command, opponent, frame) {
  fighter.buffer.record(command, frame, fighter.facing);
  if (command.pressed.includes('block')) pressBlock(fighter, frame);
  fighter.stateFrame++;

  switch (fighter.state) {
    case 'idle':
    case 'walk':
    case 'block':
      act(fighter, command, opponent, frame);
      break;
    case 'jump':
      if (fighter.grounded) act(fighter, command, opponent, frame);
      else tryAirAttack(fighter, frame);
      break;
    case 'attack':
      updateAttack(fighter, command, opponent, frame);
      break;
    case 'charge':
      updateCharge(fighter, command, frame);
      break;
    case 'hitstun':
    case 'blockstun':
    case 'parried':
      if (fighter.stateFrame >= fighter.stunFrames) act(fighter, command, opponent, frame);
      break;
    case 'down':
      if (fighter.grounded && fighter.stateFrame >= balance.downFrames) fighter.enter('getup');
      break;
    case 'getup':
      if (fighter.stateFrame >= balance.getupFrames) act(fighter, command, opponent, frame);
      break;
    case 'ko':
    case 'win':
      break;
  }
}

// 막기를 새로 누르면 패링 판정이 열린다. 연타로 계속 열어 둘 수는 없다.
function pressBlock(fighter, frame) {
  if (frame - fighter.blockPress >= balance.parryRepressFrames) fighter.parryStart = frame;
  fighter.blockPress = frame;
}

// 자유롭게 움직일 수 있는 프레임의 행동 결정. 우선순위: 특수 > 공격 > 점프 > 막기 > 이동
function act(fighter, command, opponent, frame) {
  faceOpponent(fighter, opponent);
  const direction = axis(command);

  if (trySpecial(fighter, frame, balance.inputBufferFrames)) return;

  const attack = fighter.buffer.takePress(ATTACKS, frame, balance.inputBufferFrames);
  if (attack) {
    const chained = attack.frame <= fighter.chain.deadline ? fighter.chain.inputs : [];
    if (!tryCombo(fighter, [...chained, attack], frame)) {
      startMove(fighter, attack.button);
      openChain(fighter, [attack], frame);
    }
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

// 점프 중 공격. 바닥에 너무 가까우면 나가지 않고, 착지 직후의 지상 공격으로 넘어간다.
function tryAirAttack(fighter, frame) {
  if (!fighter.data.moves[AIR_MOVES.light] || fighter.y < balance.airAttackMinHeight) return;
  const attack = fighter.buffer.takePress(ATTACKS, frame, balance.inputBufferFrames);
  if (!attack) return;
  fighter.breakChain();
  startAirMove(fighter, AIR_MOVES[attack.button]);
}

// 콤보가 이어지는 중이면 판정이 끝난 뒤 남은 경직을 다음 공격으로 끊을 수 있다.
// 근접 공격은 맞혔을 때만 끊을 수 있다. 빗나가거나 막히면(hit.js에서 chain을 비움) 경직을 끝까지 받는다.
function updateAttack(fighter, command, opponent, frame) {
  if (fighter.move.air) {
    if (updateAirMove(fighter)) act(fighter, command, opponent, frame);
    return;
  }
  if (startCharge(fighter, command)) return;
  updateDash(fighter);

  const { startup, active, hitbox } = fighter.move;
  const cancelable = fighter.chain.inputs.length > 0 && (!hitbox || fighter.moveConnected);
  if (cancelable && fighter.stateFrame >= startup + active) {
    if (trySpecial(fighter, frame, fighter.stateFrame)) return;
    const next = fighter.buffer.firstPress(ATTACKS);
    if (next && next.frame <= fighter.chain.deadline) {
      if (tryCombo(fighter, [...fighter.chain.inputs, next], frame)) {
        next.used = true;
        return;
      }
    }
  }
  if (fighter.stateFrame >= moveLength(fighter.move)) act(fighter, command, opponent, frame);
}

// 입력이 콤보 표와 맞으면 기술을 시작한다. 완성되면 콤보 기술, 이어지는 중이면 기본 공격이다.
function tryCombo(fighter, inputs, frame) {
  const match = matchCombo(fighter.data.combos, inputs);
  if (!match) return false;
  const chained = inputs.length > 1;
  if (match.combo) {
    startMove(fighter, match.combo.move, { chained });
    fighter.breakChain();
  } else {
    startMove(fighter, inputs.at(-1).button, { chained });
    openChain(fighter, inputs, frame);
  }
  return true;
}

// 다음 입력은 공격이 닿는 시점부터 comboWindowFrames 안에 눌러야 한다.
function openChain(fighter, inputs, frame) {
  fighter.continueChain(inputs, frame + fighter.move.startup + balance.comboWindowFrames);
}

function trySpecial(fighter, frame, window) {
  if (!fighter.gaugeFull || !fighter.data.moves.special) return false;
  if (!fighter.buffer.takePress(['special'], frame, window)) return false;
  fighter.gauge = 0;
  startMove(fighter, 'special');
  fighter.breakChain();
  return true;
}

// 첫 공격 버튼을 떼지 않고 있으면 모으기로 바뀐다.
function startCharge(fighter, command) {
  const { inputs } = fighter.chain;
  if (inputs.length !== 1 || fighter.stateFrame !== balance.holdFrames) return false;
  const { button } = inputs[0];
  const combo = holdCombo(fighter.data.combos, button);
  if (!combo || !command.held.has(button)) return false;
  fighter.enter('charge');
  fighter.charge = { button, combo };
  return true;
}

// 다 모으면 자동으로 나가고, 그 전에 떼면 원래 누른 기본 공격으로 돌아간다.
function updateCharge(fighter, command, frame) {
  const { button, combo } = fighter.charge;
  if (fighter.stateFrame >= combo.charge) {
    startMove(fighter, combo.move);
    fighter.breakChain();
  } else if (!command.held.has(button)) {
    startMove(fighter, button);
    fighter.stateFrame = balance.holdFrames + 1;
    openChain(fighter, fighter.chain.inputs, frame - fighter.stateFrame);
  }
}

function faceOpponent(fighter, opponent) {
  if (opponent.x !== fighter.x) fighter.facing = Math.sign(opponent.x - fighter.x);
}

// 이미 그 상태면 프레임을 이어서 센다.
function keep(fighter, state) {
  if (fighter.state !== state) fighter.enter(state);
}
