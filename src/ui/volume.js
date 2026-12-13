import { VOLUME_STEPS } from '../audio/soundPlayer.js';
import { h } from './dom.js';

const LABELS = { effects: '효과음', music: '배경음악' };

// 메뉴에 넣는 음량 항목들. 좌우 키나 막대로 바꾸고, 고르면 그 소리만 끄고 켠다.
export function volumeItems(sound) {
  const items = Object.entries(LABELS).map(([channel, label]) => volumeItem(sound, channel, label));
  const show = () => items.forEach((item) => item.show());
  sound.onChange = show; // M 키로 바꿔도 막대가 따라 바뀐다.
  show();
  return items;
}

function volumeItem(sound, channel, label) {
  const cells = Array.from({ length: VOLUME_STEPS }, () => h('i'));
  const value = h('span.value');
  const node = h('button.volume', h('span.label', label), h('span.bar', cells), value);
  const show = () => {
    const level = sound.muted ? 0 : sound.volumes[channel];
    cells.forEach((cell, i) => cell.classList.toggle('filled', i < level));
    value.textContent = level ? `${level * VOLUME_STEPS}%` : '꺼짐';
  };
  const change = (act) => {
    act();
    if (channel === 'effects') sound.play('menu_confirm'); // 바뀐 크기를 바로 들려 준다.
  };
  const set = (volume) => change(() => sound.setVolume(channel, volume));
  cells.forEach((cell, i) =>
    cell.addEventListener('click', (event) => {
      event.stopPropagation();
      set(i + 1);
    }),
  );
  return {
    node,
    show,
    adjust: (step) => set(sound.volumes[channel] + step),
    run: () => change(() => sound.toggle(channel)),
    sound: null,
  };
}

// 소리를 모두 껐을 때 화면 구석에 알려 주는 표시
export class MutedBadge {
  constructor() {
    this.root = h('div', '소리 꺼짐', h('kbd', 'M'));
    this.root.id = 'muted';
    document.body.append(this.root);
  }

  update({ muted }) {
    this.root.hidden = !muted;
  }
}
