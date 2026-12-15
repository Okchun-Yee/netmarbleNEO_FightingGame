import { h } from './dom.js';

const MOVE = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
const CONFIRM = new Set(['Enter', 'NumpadEnter', 'Space', 'KeyZ']);
const BACK = new Set(['Escape', 'KeyX']);
const GUARD_MS = 450; // 대전 중에 누르던 키로 화면이 바로 넘어가지 않게 잠시 입력을 막는다.

// 화면 하나를 띄우고 키보드와 마우스로 항목을 고르게 한다.
export class Menu {
  #items = [];
  #index = 0;
  #back = null;
  #readyAt = 0;

  // sound: { play(이름) }
  constructor(sound) {
    this.sound = sound;
    this.root = h('div');
    this.root.id = 'screen';
    this.root.hidden = true;
    document.body.append(this.root);
  }

  get isOpen() {
    return !this.root.hidden;
  }

  // items: [{ node, run, adjust, sound }]  node를 고르면 run()을, 좌우 키를 누르면 adjust(±1)를 부른다.
  //   adjust가 없으면 좌우 키로도 항목을 옮긴다. sound는 고를 때 내는 소리다 (기본은 확인음, null이면 없음).
  // back: 뒤로 가기 키를 눌렀을 때 할 일 (없으면 무시)
  open({ name, content, items, back = null, index = 0, guard = false }) {
    this.root.className = name;
    this.root.replaceChildren(...content);
    this.root.hidden = false;
    this.#items = items;
    this.#back = back;
    this.#readyAt = performance.now() + (guard ? GUARD_MS : 0);
    items.forEach((item, i) => {
      item.node.classList.add('item');
      item.node.addEventListener('pointermove', () => i !== this.#index && this.#move(i));
      item.node.addEventListener('click', () => this.#ready && this.#run(item));
    });
    this.#select(index);
  }

  close() {
    this.root.hidden = true;
    this.root.replaceChildren();
    this.#items = [];
  }

  get #ready() {
    return performance.now() >= this.#readyAt;
  }

  #select(index) {
    this.#index = (index + this.#items.length) % this.#items.length;
    this.#items.forEach(({ node }, i) => node.classList.toggle('on', i === this.#index));
  }

  #move(index) {
    if (this.#items.length > 1) this.sound.play('menu_move');
    this.#select(index);
  }

  #run({ run, sound = 'menu_confirm' }) {
    if (sound) this.sound.play(sound);
    run();
  }

  onKey(event) {
    const { code } = event;
    const item = this.#items[this.#index];
    if (item.adjust && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      event.preventDefault();
      item.adjust(MOVE[code]);
    } else if (MOVE[code]) {
      event.preventDefault();
      this.#move(this.#index + MOVE[code]);
    } else if (event.repeat || !this.#ready) {
      return;
    } else if (CONFIRM.has(code)) {
      event.preventDefault();
      this.#run(item);
    } else if (BACK.has(code)) {
      if (!this.#back) return;
      this.sound.play('menu_back');
      this.#back();
    }
  }
}
