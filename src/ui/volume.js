import { VOLUME_STEPS } from '../audio/soundPlayer.js';
import { h } from './dom.js';

// 메뉴에 넣는 음량 항목. 좌우 키나 막대를 눌러 바꾸고, 고르면 음소거를 켜고 끈다.
export function volumeItem(sound) {
  const cells = Array.from({ length: VOLUME_STEPS }, () => h('i'));
  const value = h('span.value');
  const node = h('button.volume', '소리', h('span.bar', cells), value);
  const show = () => {
    const level = sound.muted ? 0 : sound.volume;
    cells.forEach((cell, i) => cell.classList.toggle('filled', i < level));
    value.textContent = level ? `${level * VOLUME_STEPS}%` : '꺼짐';
  };
  const set = (volume) => {
    sound.setVolume(volume);
    sound.play('menu_confirm'); // 바뀐 크기를 바로 들려 준다.
  };
  cells.forEach((cell, i) =>
    cell.addEventListener('click', (event) => {
      event.stopPropagation();
      set(i + 1);
    }),
  );
  sound.onChange = show; // M 키로 바꿔도 막대가 따라 바뀐다.
  show();
  const toggle = () => {
    sound.toggleMute();
    sound.play('menu_confirm');
  };
  return { node, adjust: (step) => set((sound.muted ? 0 : sound.volume) + step), run: toggle, sound: null };
}

// 소리를 껐을 때 화면 구석에 알려 주는 표시
export class MutedBadge {
  constructor() {
    this.root = h('div', '소리 꺼짐', h('kbd', 'M'));
    this.root.id = 'muted';
    document.body.append(this.root);
  }

  update({ muted, volume }) {
    this.root.hidden = !muted && volume > 0;
  }
}
