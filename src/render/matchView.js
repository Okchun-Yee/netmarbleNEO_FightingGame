import { FighterView } from './fighterView.js';
import { CameraImpact, impactOf } from './impact.js';

// 대전 한 판을 화면에 옮긴다. 무대, 캐릭터, 이펙트, HUD, 컷인이 Round를 읽기만 한다.
export class MatchView {
  #fighterViews = [];
  #game = 0;
  #camera = new CameraImpact();

  // parts: { scene, stage, vfx, numbers, hud, cutin, marker }, models: Map(경로 → gltf)
  constructor(parts, models) {
    Object.assign(this, parts);
    this.models = models;
  }

  // tint: 상대 모델의 색 (허수아비용)
  start(round, stageId, { tint } = {}) {
    this.round = round;
    this.#game = 0;
    this.stage.show(stageId);
    this.scene.scene.remove(...this.#fighterViews.map((view) => view.object));
    for (const view of this.#fighterViews) view.dispose();
    this.#fighterViews = round.battle.fighters.map(
      ({ data }, i) => new FighterView(this.models.get(data.model), data, { tint: i === 1 ? tint : undefined }),
    );
    this.scene.scene.add(...this.#fighterViews.map((view) => view.object));
    this.hud.start(round);
    this.#clearGame();
  }

  #clearGame() {
    this.vfx.clear();
    this.numbers.clear();
    this.#camera.clear();
    this.cutin.hide();
    this.#game = this.round.game;
  }

  // 로직 한 프레임이 끝날 때마다 호출한다.
  observe() {
    const { battle, game } = this.round;
    if (game !== this.#game) this.#clearGame();
    this.vfx.observe(battle);
    this.#observeHits(battle);
    this.hud.observe(this.round);
    this.cutin.update(battle);
  }

  // 데미지 숫자, 맞은 쪽 번쩍임, 카메라 흔들림
  #observeHits({ events, fighters }) {
    for (const event of events) {
      const impact = impactOf(event, fighters[0]);
      if (!impact) continue;
      this.numbers.add(event, impact);
      this.#camera.add(impact);
      this.#fighterViews[fighters.indexOf(event.defender)].flash(impact.flash);
    }
  }

  render(alpha, dt) {
    const { battle } = this.round;
    // 컷인 동안에는 로직이 멈춰 있으므로 보간하지 않는다.
    const ratio = battle.freeze > 0 ? 1 : alpha;
    battle.fighters.forEach((fighter, i) => this.#fighterViews[i].update(fighter, ratio, dt));
    this.vfx.update(ratio, dt);
    this.numbers.update(ratio, dt);
    this.stage.update(dt);
    this.marker.update(this.round.marker ?? null, dt);
    this.hud.update(this.round);
    this.scene.render(...this.#fighterViews.map((view) => view.object.position), this.#camera.update(dt));
  }
}
