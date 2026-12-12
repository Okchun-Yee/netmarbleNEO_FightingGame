import balance from '../data/balance.json' with { type: 'json' };

// 체력 바. 게이지, 판 승수, 타이머는 M3에서 추가한다.
export class Hud {
  constructor(names) {
    const root = document.createElement('div');
    root.id = 'hud';
    this.bars = names.map((name) => {
      const side = document.createElement('div');
      const label = document.createElement('span');
      const bar = document.createElement('div');
      const fill = document.createElement('i');
      label.textContent = name;
      bar.append(fill);
      side.append(label, bar);
      root.append(side);
      return fill;
    });
    document.body.append(root);
  }

  update(fighters) {
    fighters.forEach((fighter, i) => {
      this.bars[i].style.width = `${(fighter.health / balance.health) * 100}%`;
    });
  }
}
