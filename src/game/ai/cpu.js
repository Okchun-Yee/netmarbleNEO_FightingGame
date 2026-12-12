import { makeCommand } from '../../core/input.js';
import { Rng } from '../../core/rng.js';
import { ContextBuilder } from './context.js';
import { Executor } from './executor.js';
import { tree } from './tree.js';

// CPU 상대. Context → Behavior Tree → Executor 순서로 매 프레임 Command를 만든다.
export class CpuPlayer {
  constructor(personality, seed) {
    this.personality = personality;
    this.rng = new Rng(seed);
    this.contextBuilder = new ContextBuilder(personality.reactionFrames);
    this.executor = new Executor(personality, this.rng);
    this.reset();
  }

  reset() {
    this.memory = { threat: null, counter: null };
    this.contextBuilder.reset();
    this.executor.reset();
  }

  command(battle, index = 1) {
    const self = battle.fighters[index];
    const foe = battle.fighters[1 - index];
    if (battle.freeze > 0 || battle.isOver) return makeCommand();

    const context = {
      ...this.contextBuilder.build(self, foe, battle.projectiles),
      personality: this.personality,
      executor: this.executor,
      memory: this.memory,
      rng: this.rng,
    };
    tree(context);
    return this.executor.command(self, context.seen.x);
  }

  get label() {
    return `CPU ${this.executor.action}`;
  }
}
