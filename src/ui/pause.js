import { h } from './dom.js';
import { basicList, comboList } from './moveList.js';
import { volumeItems } from './volume.js';

// 일시정지 화면. 고른 캐릭터의 콤보 목록을 함께 보여 준다.
export class PauseScreen {
  constructor(menu, fighters, players, sound) {
    this.menu = menu;
    this.fighters = fighters;
    this.players = players;
    this.sound = sound;
  }

  // skip: 튜토리얼에서만 있다.
  open(playerId, { resume, skip, title }) {
    const items = [
      { node: h('button', '계속하기'), run: resume, sound: 'menu_back' },
      ...volumeItems(this.sound),
      ...(skip ? [{ node: h('button', '튜토리얼 끝내기'), run: skip }] : []),
      { node: h('button', skip ? '타이틀로' : '포기하고 타이틀로'), run: title },
    ];
    this.menu.open({
      name: 'moves-screen pause',
      items,
      back: resume,
      content: [
        h('h2.heading', '일시정지'),
        h('div.columns', basicList(), comboList(this.fighters[playerId], this.players[playerId])),
        h('nav', items.map(({ node }) => node)),
      ],
    });
  }
}
