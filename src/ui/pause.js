import { h } from './dom.js';
import { basicList, comboList } from './moveList.js';

// 일시정지 화면. 고른 캐릭터의 콤보 목록을 함께 보여 준다.
export class PauseScreen {
  constructor(menu, fighters, players) {
    this.menu = menu;
    this.fighters = fighters;
    this.players = players;
  }

  open(playerId, { resume, title }) {
    const items = [
      { node: h('button', '계속하기'), run: resume },
      { node: h('button', '포기하고 타이틀로'), run: title },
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
