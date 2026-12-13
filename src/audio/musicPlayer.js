import music from '../data/music.json' with { type: 'json' };
import { MUSIC_RATE, renderTrack } from './synth.js';

const RENDER_DELAY_MS = 250; // 화면이 바뀌는 애니메이션이 끝난 뒤에 곡을 만든다 (0.1초쯤 걸린다).
const HOME = 'title'; // 자주 돌아오는 곡이라 한 번 만들면 버리지 않는다.

// 배경음악을 한 곡씩 반복 재생한다. 곡은 필요할 때 만들고, 지금 곡과 타이틀 곡만 들고 있는다.
export class MusicPlayer {
  #buffers = new Map();
  #playing = null; // { source, level }
  #timer = null;
  track = null; // 지금 틀기로 한 곡 (music.json의 tracks)

  constructor(context, output) {
    this.context = context;
    this.ducker = context.createGain();
    this.ducker.connect(output);
  }

  // 같은 곡이면 끊지 않고 이어 간다. null이면 멈춘다.
  play(track, delayMs = 0) {
    if (track === this.track) return;
    this.track = track;
    clearTimeout(this.#timer);
    this.#fadeOut();
    if (track) this.#timer = setTimeout(() => this.#start(track), Math.max(delayMs, RENDER_DELAY_MS));
  }

  // 일시정지 중에는 작게 들려준다.
  duck(on) {
    this.ducker.gain.setTargetAtTime(on ? music.duck : 1, this.context.currentTime, 0.08);
  }

  #start(track) {
    const buffer = this.#render(track);
    if (this.context.state !== 'running') {
      // 사용자가 무언가 누르거나 탭으로 돌아와 소리를 낼 수 있게 되면 시작한다.
      const retry = () => track === this.track && !this.#playing && this.#start(track);
      this.context.addEventListener('statechange', retry, { once: true });
      return;
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const level = this.context.createGain();
    source.connect(level).connect(this.ducker);
    source.start();
    this.#playing = { source, level };
  }

  #fadeOut() {
    if (!this.#playing) return;
    const { source, level } = this.#playing;
    this.#playing = null;
    const { currentTime } = this.context;
    level.gain.setValueAtTime(1, currentTime);
    level.gain.linearRampToValueAtTime(0, currentTime + music.fadeSeconds);
    source.stop(currentTime + music.fadeSeconds);
  }

  #render(track) {
    for (const id of this.#buffers.keys()) if (id !== track && id !== HOME) this.#buffers.delete(id);
    if (!this.#buffers.has(track)) {
      const { song } = music.tracks[track];
      const channels = renderTrack(music.tracks[track], music.songs[song], music.level);
      const buffer = this.context.createBuffer(channels.length, channels[0].length, MUSIC_RATE);
      channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
      this.#buffers.set(track, buffer);
    }
    return this.#buffers.get(track);
  }
}
