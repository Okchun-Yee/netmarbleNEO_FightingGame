import { Rng } from '../core/rng.js';
import { h } from './dom.js';

// 판이 끝나고 다음 판이 남았을 때 진 쪽의 초상과 대사 (GDD 6-4).
// 캐릭터가 서 있는 자리와 상관없이 플레이어는 왼쪽, 상대는 오른쪽에서 나온다.
export class Speech {
  #shown = null;

  // lines: lines.json, images: Map(경로 → <img>), fighters: fighters.json
  constructor(lines, images, fighters, rng = new Rng()) {
    this.rng = rng;
    this.speakers = Object.fromEntries(
      Object.entries(lines).map(([id, { portrait, ...situations }]) => {
        const image = images.get(portrait).cloneNode();
        image.alt = '';
        return [fighters[id].name, { image, situations }];
      }),
    );
    this.root = h('div');
    this.root.id = 'speech';
    this.root.hidden = true;
    document.body.append(this.root);
  }

  // round가 null이면 숨긴다 (대전 화면이 아닐 때).
  update(round) {
    const talk = round?.talk ?? null;
    this.root.hidden = !talk;
    if (!talk || talk === this.#shown) return;
    this.#shown = talk;
    const { name } = round.battle.fighters[talk.side].data;
    const { image, situations } = this.speakers[name];
    this.root.className = talk.side === 0 ? 'left' : 'right';
    this.root.replaceChildren(
      image,
      h('div.bubble', h('b', name), h('p', this.rng.pick(situations[talk.situation])), h('small', h('kbd', 'Z'), '넘기기')),
    );
  }
}
