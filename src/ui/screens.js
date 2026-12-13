import { h } from './dom.js';
import { basicList, comboList } from './moveList.js';

const FPS = 60;

function clock(frames) {
  const seconds = Math.round(frames / FPS);
  return `${Math.floor(seconds / 60)}분 ${String(seconds % 60).padStart(2, '0')}초`;
}

// 판 수는 0~2뿐이라 '0(영)으로'와 '1(일)로', '2(이)로'만 구분하면 된다.
const score = ([mine, foes]) => `${mine} 대 ${foes}${foes === 0 ? '으로' : '로'}`;

// 대전 밖의 화면들. 무엇을 보여 줄지만 정하고, 다음에 무엇을 할지는 Flow가 콜백으로 넘긴다.
export class Screens {
  // images: Map(경로 → <img>), fighters: fighters.json, players: players.json, challenge: challenge.json
  constructor(menu, images, fighters, players, challenge) {
    this.menu = menu;
    this.images = images;
    this.fighters = fighters;
    this.players = players;
    this.challenge = challenge;
  }

  #picture(path) {
    const image = this.images.get(path).cloneNode();
    image.alt = '';
    return image;
  }

  // 글자 버튼이 세로로 놓인 메뉴. choices: [[글자, 할 일, 고를 때 소리]]
  #open(name, content, choices, options = {}) {
    const items = choices.map(([label, run, sound]) => ({ node: h('button', label), run, sound }));
    this.menu.open({ name, items, content: [...content, h('nav', items.map(({ node }) => node))], ...options });
  }

  // 도전 모드를 깬 캐릭터와 최단 기록 (칭호 아이콘)
  #record(playerId, frames) {
    return h('span.record', this.#picture(this.challenge.badge), `${this.fighters[playerId].name} ${clock(frames)}`);
  }

  // challenge: 도전 모드를 여는 함수. 아직 잠겨 있으면 null이다.
  title({ start, challenge, records, tutorial, moves, index }) {
    const note = challenge
      ? h('small', Object.keys(this.players).filter((id) => records[id]).map((id) => this.#record(id, records[id])))
      : h('small', '본편을 클리어하면 열립니다');
    const label = [challenge ? '도전 모드' : h('span.locked', h('i.lock'), '도전 모드'), note];
    this.#open(
      'title',
      [h('header', h('h1', 'PROJECT-F'), h('p', '읽고, 막고, 빈틈에 꽂아라')), h('p.sound', h('kbd', 'M'), '소리 켜고 끄기')],
      [['게임 시작', start], [label, challenge ?? (() => {}), challenge ? undefined : 'menu_denied'], ['튜토리얼', tutorial], ['조작과 콤보', moves]],
      { index },
    );
  }

  moves({ back }) {
    const lists = Object.entries(this.players).map(([id, player]) => comboList(this.fighters[id], player));
    this.#open('moves-screen', [h('div.columns', basicList(), lists)], [['돌아가기', back, 'menu_back']], { back });
  }

  tutorialDone({ next, title }) {
    this.#open(
      'done',
      [h('h2.heading', '튜토리얼을 마쳤습니다'), h('p', '콤보 목록은 대전 중에 Esc를 누르면 다시 볼 수 있습니다.')],
      [['캐릭터 고르기', next], ['타이틀로', title]],
      { guard: true },
    );
  }

  select({ challenge, choose, back }) {
    const items = Object.entries(this.players).map(([id, player]) => {
      const { name } = this.fighters[id];
      const { calm, joy } = player.portraits;
      const portrait = this.#picture(calm);
      const card = h(
        'button.card',
        h('div.portrait', portrait, this.#picture(joy)),
        h('h2', name, h('small', player.role)),
        h('p', player.summary),
        h('dl', player.traits.map(([term, value]) => [h('dt', term), h('dd', value)])),
      );
      return { node: card, run: () => choose(id) };
    });
    this.menu.open({
      name: 'select',
      items,
      back,
      content: [
        h('h2.heading', '캐릭터 선택', challenge && h('small', '도전 모드')),
        h('div.cards', items.map(({ node }) => node)),
        h('p.hint', challenge ? '고른 캐릭터로 천사씨와 3판 2선승으로 싸웁니다.' : '고른 캐릭터로 네 명의 상대와 싸웁니다. 도중에 바꿀 수 없습니다.'),
      ],
    });
  }

  // 라운드 시작 전 상대 소개와 공략 팁
  intro({ campaign, stage, tip, start }) {
    const { playerId, current, number, rounds } = campaign;
    const foe = this.fighters[current.opponent];
    this.#open(
      'intro',
      [
        campaign.challenge
          ? h('h2.heading', '도전 모드', h('small', '3판 2선승'))
          : h('h2.heading', `라운드 ${number}`, h('small', `${rounds.length}라운드 중`)),
        h(
          'div.versus',
          h('div.side', this.#picture(this.players[playerId].portraits.calm), h('h3', this.fighters[playerId].name)),
          h('b', 'VS'),
          h('div.side', this.#picture(current.portrait), h('h3', foe.name)),
        ),
        h('div.brief', h('p.stage', stage.name), h('p', current.intro), h('p.tip', h('b', '공략'), tip)),
      ],
      [['대전 시작', start]],
      { guard: true },
    );
  }

  result({ campaign, beaten, wins, next }) {
    this.#open(
      'result win',
      [
        this.#picture(this.players[campaign.playerId].portraits.joy),
        h(
          'div.text',
          h('h2.heading', `라운드 ${campaign.index} 승리`),
          h('p', `${this.fighters[beaten.opponent].name}를 ${score(wins)} 이겼습니다.`),
          h('p.next', h('span', '다음 상대'), this.#picture(campaign.current.portrait), h('b', this.fighters[campaign.current.opponent].name)),
        ),
      ],
      [['다음 라운드', next]],
      { guard: true },
    );
  }

  gameOver({ campaign, wins, tip, retry, title }) {
    const { current, number, playerId, challenge } = campaign;
    this.#open(
      'result lose',
      [
        this.#picture(this.players[playerId].portraits.sad),
        h(
          'div.text',
          h('h2.heading', '게임 오버'),
          h('p', `${challenge ? '도전 모드' : `라운드 ${number}`}에서 ${this.fighters[current.opponent].name}에게 ${score(wins)} 졌습니다.`),
          h('p.tip', h('b', '공략'), tip),
        ),
      ],
      [[challenge ? '다시 도전' : `라운드 ${number} 다시 도전`, retry], ['타이틀로', title]],
      { guard: true },
    );
  }

  // 본편을 처음 깬 뒤 도전 모드가 열렸음을 알린다.
  invitation({ challenge, accept, title }) {
    this.#open(
      'result invitation',
      [
        this.#picture(challenge.portrait),
        h('div.text', h('h2.heading', '도전 모드가 열렸습니다'), h('p', challenge.invitation)),
      ],
      [['바로 도전하기', accept], ['타이틀로', title]],
      { guard: true },
    );
  }

  challengeClear({ campaign, best, isRecord, title }) {
    const { playerId, current, frames } = campaign;
    this.#open(
      'result ending',
      [
        this.#picture(this.players[playerId].portraits.awe),
        h(
          'div.text',
          h('h2.heading', '도전 모드 클리어'),
          h('p', `${this.fighters[current.opponent].name}를 이기고 칭호를 얻었습니다.`),
          h('p.next', this.#picture(this.challenge.badge), h('b', `${this.fighters[playerId].name}의 도전 증서`)),
          h('p.time', '대전 시간 ', h('b', clock(frames)), h('span', isRecord ? '최단 기록' : `최단 ${clock(best)}`)),
        ),
      ],
      [['타이틀로', title]],
      { guard: true },
    );
  }

  ending({ campaign, title }) {
    const { playerId, rounds, frames } = campaign;
    this.#open(
      'result ending',
      [
        this.#picture(this.players[playerId].portraits.awe),
        h(
          'div.text',
          h('h2.heading', '모든 상대를 이겼습니다'),
          h('p', this.players[playerId].ending),
          h('div.beaten', rounds.map(({ opponent, portrait }) => h('figure', this.#picture(portrait), h('figcaption', this.fighters[opponent].name)))),
          h('p.time', '대전 시간 ', h('b', clock(frames))),
        ),
      ],
      [['타이틀로', title]],
      { guard: true },
    );
  }
}
