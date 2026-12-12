import { makeCommand } from '../core/input.js';

const KO_RESET_FRAMES = 150;
const ATTACK_INTERVAL = 90;

export const DUMMY_MODES = {
  stand: '가만히 서 있기',
  block: '계속 막기',
  attack: '일정 간격으로 공격',
};

// 허수아비 연습 모드. 허수아비도 일반 Fighter이고 Command만 여기서 만든다.
export class Training {
  mode = 'stand';

  nextMode() {
    const modes = Object.keys(DUMMY_MODES);
    this.mode = modes[(modes.indexOf(this.mode) + 1) % modes.length];
  }

  command(battle) {
    if (battle.fighters.some((f) => f.state === 'ko')) return makeCommand();
    if (this.mode === 'block') return makeCommand({ held: ['block'] });
    if (this.mode === 'attack' && battle.frame > 0 && battle.frame % ATTACK_INTERVAL === 0) {
      const heavy = (battle.frame / ATTACK_INTERVAL) % 2 === 0;
      return makeCommand({ pressed: [heavy ? 'heavy' : 'light'] });
    }
    return makeCommand();
  }

  // 한쪽이 쓰러지면 잠시 뒤 처음 상태로 되돌린다.
  shouldReset(battle) {
    return battle.fighters.some((f) => f.state === 'ko' && f.stateFrame >= KO_RESET_FRAMES);
  }
}
