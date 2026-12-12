import balance from '../data/balance.json' with { type: 'json' };

const LABEL_FRAMES = 60;

// 체력 바, 특수 게이지, 콤보 이름. 판 승수와 타이머는 M3에서 추가한다.
export class Hud {
  constructor() {
    this.root = element('div', document.body);
    this.root.id = 'hud';
    this.sides = [0, 1].map(() => {
      const side = element('div', this.root);
      const name = element('span', side);
      const health = element('i', element('div', side, 'health'));
      const gaugeBar = element('div', side, 'gauge');
      const gauge = element('i', gaugeBar);
      const move = element('b', side);
      return { name, health, gaugeBar, gauge, move, shown: null, frames: 0 };
    });
    this.message = element('div', document.body);
    this.message.id = 'message';
  }

  setNames(names) {
    names.forEach((name, i) => (this.sides[i].name.textContent = name));
  }

  // 로직 한 프레임마다 호출한다. 콤보 기술이 나가면 이름을 잠시 보여 준다.
  observe(battle) {
    battle.fighters.forEach((fighter, i) => {
      const side = this.sides[i];
      const label = fighter.move?.label;
      if (label && fighter.actionId !== side.shown) {
        side.shown = fighter.actionId;
        side.frames = LABEL_FRAMES;
        side.move.textContent = label;
      }
      if (side.frames > 0) side.frames--;
    });
  }

  update(battle) {
    battle.fighters.forEach((fighter, i) => {
      const { health, gauge, gaugeBar, move, frames } = this.sides[i];
      health.style.width = `${(fighter.health / balance.health) * 100}%`;
      gauge.style.width = `${(fighter.gauge / balance.gaugeMax) * 100}%`;
      gaugeBar.classList.toggle('full', fighter.gaugeFull);
      move.style.opacity = frames > 0 ? 1 : 0;
    });
    const [player, opponent] = battle.fighters;
    const lost = player.state === 'ko';
    const won = opponent.state === 'ko';
    this.message.textContent = lost && won ? '무승부' : won ? '승리' : lost ? '패배' : '';
  }
}

function element(tag, parent, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}
