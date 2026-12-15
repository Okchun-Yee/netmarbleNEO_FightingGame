import { makeCommand } from '../core/input.js';

const ATTACK_INTERVAL = 90;

export const DUMMY_MODES = {
  stand: '가만히 서 있기',
  block: '계속 막기',
  attack: '일정 간격으로 공격',
};

// 허수아비. 일반 Fighter이고 Command만 여기서 만든다.
export class Training {
  constructor(mode = 'stand') {
    this.mode = mode;
  }

  reset() {}

  command(battle) {
    if (battle.isOver) return makeCommand();
    if (this.mode === 'block') return makeCommand({ held: ['block'] });
    if (this.mode === 'attack' && battle.frame > 0 && battle.frame % ATTACK_INTERVAL === 0) {
      const heavy = (battle.frame / ATTACK_INTERVAL) % 2 === 0;
      return makeCommand({ pressed: [heavy ? 'heavy' : 'light'] });
    }
    return makeCommand();
  }

  get label() {
    return `허수아비: ${DUMMY_MODES[this.mode]}`;
  }
}
