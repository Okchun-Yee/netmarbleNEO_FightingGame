import { h } from './dom.js';

const BUTTON = { L: 'Z', H: 'X' };
const DIRECTION = { fwd: '앞', back: '뒤' };

const BASICS = [
  [['←', '→'], '이동'],
  [['↑'], '점프 (공중에서 Z, X로 점프 공격)'],
  [['Z'], '약공격: 빠르고 약함'],
  [['X'], '강공격: 느리고 강함. 준비 동작에 맞으면 끊김'],
  [['C'], '막기. 맞기 직전에 누르면 패링'],
  [['V'], '특수공격: 파란 게이지가 가득 차면 사용'],
];

// 콤보 표의 입력 하나(L, back+H, hold:H, parry)를 키 이름으로 바꾼다.
export function keyOf(input) {
  if (input === 'parry') return '패링';
  if (input.startsWith('hold:')) return `${BUTTON[input.slice(5)]} 길게`;
  const [direction, button] = input.includes('+') ? input.split('+') : [null, input];
  return direction ? `${DIRECTION[direction]} + ${BUTTON[button]}` : BUTTON[button];
}

const row = (keys, text) => h('li', h('span.keys', keys.map((key) => h('kbd', key))), h('span', text));

export function basicList() {
  return h('section', h('h3', '기본 조작'), h('ul.moves', BASICS.map(([keys, text]) => row(keys, text))));
}

// player: players.json의 한 명 (콤보 설명이 들어 있다)
export function comboList(fighter, player) {
  const rows = fighter.combos.map(({ input, move }) => row(input.map(keyOf), player.moves[move]));
  return h(
    'section',
    h('h3', `${fighter.name} 콤보`),
    h('ul.moves', rows, row(['V'], player.moves.special)),
    h('p.note', '앞과 뒤는 캐릭터가 바라보는 방향이 기준입니다.'),
  );
}
