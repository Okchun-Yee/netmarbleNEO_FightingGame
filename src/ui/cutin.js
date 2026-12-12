// 특수공격을 쓸 때 화면을 가로지르는 초상 컷인
export class Cutin {
  // images: { 캐릭터 이름: <img> }
  constructor(images) {
    this.images = images;
    this.root = document.createElement('div');
    this.root.id = 'cutin';
    this.band = document.createElement('div');
    this.root.append(this.band);
    document.body.append(this.root);
  }

  // 로직이 멈춰 있는 동안만 보여 준다.
  update(battle) {
    const event = battle.events.find((e) => e.type === 'special');
    if (event) this.#show(event.fighter, battle.fighters.indexOf(event.fighter));
    if (battle.freeze === 0) this.hide();
  }

  hide() {
    this.root.className = '';
  }

  #show({ data }, side) {
    const image = this.images[data.name];
    if (!image) return;
    this.band.replaceChildren(image);
    this.root.className = side === 0 ? 'show left' : 'show right';
  }
}
