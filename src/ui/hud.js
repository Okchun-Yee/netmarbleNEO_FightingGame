import balance from '../data/balance.json' with { type: 'json' };

const LABEL_FRAMES = 60;
const START_FRAMES = 40; // '시작!'을 보여 주는 시간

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

  start({ battle }) {
    battle.fighters.forEach(({ data }, i) => {
      this.sides[i].name.textContent = data.name;
      this.sides[i].frames = 0;
    });
  }

  // 로직 한 프레임마다 호출한다. 콤보 기술이 나가면 이름을 잠시 보여 준다.
  observe({ battle }) {
    for (const { type, fighter } of battle.events) {
      if (type === 'rage') this.#showLabel(this.sides[battle.fighters.indexOf(fighter)], '격노');
    }
    battle.fighters.forEach((fighter, i) => {
      const side = this.sides[i];
      const label = fighter.move?.label;
      if (label && fighter.actionId !== side.shown) {
        side.shown = fighter.actionId;
        this.#showLabel(side, label);
      }
      if (side.frames > 0) side.frames--;
    });
  }

  #showLabel(side, text) {
    side.frames = LABEL_FRAMES;
    side.move.textContent = text;
  }

  update(round) {
    const { battle } = round;
    battle.fighters.forEach((fighter, i) => {
      const { health, gauge, gaugeBar, move, frames } = this.sides[i];
      health.style.width = `${(fighter.health / balance.health) * 100}%`;
      gauge.style.width = `${(fighter.gauge / balance.gaugeMax) * 100}%`;
      gaugeBar.classList.toggle('full', fighter.gaugeFull);
      move.style.opacity = frames > 0 ? 1 : 0;
    });
    this.message.textContent = messageOf(round);
  }
}

// 화면 가운데에 크게 띄우는 글자
function messageOf({ phase, phaseFrame, game, result }) {
  if (phase === 'intro') return phaseFrame < balance.introFrames * 0.7 ? `${game}판` : '준비';
  if (phase === 'fight') return phaseFrame < START_FRAMES ? '시작!' : '';
  if (phaseFrame < balance.poseFrame) return result.reason === 'ko' ? 'K.O.' : '시간 종료';
  return { 0: '승리', 1: '패배' }[result.winner] ?? '무승부';
}

function element(tag, parent, className = '') {
  const node = document.createElement(tag);
  node.className = className;
  parent.append(node);
  return node;
}
