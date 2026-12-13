import sounds from '../data/sounds.json' with { type: 'json' };
import { loadSave, writeSave } from '../core/save.js';
import { normalGain, whoosh } from './samples.js';

export const VOLUME_STEPS = 10;

// 효과음을 재생하고 음량을 관리한다. 브라우저는 사용자가 무언가 누르기 전에는 소리를 내지 않는다.
export class SoundPlayer {
  #variants = new Map(); // 소리 이름 → [{ buffer, gain }]
  #turn = new Map(); // 파일이 여러 개인 소리는 번갈아 재생한다.
  onChange = null; // 음량이나 음소거가 바뀌면 부른다 (열려 있는 음량 항목이 쓴다).

  constructor() {
    const { soundVolume = sounds.defaultVolume, muted = false } = loadSave();
    this.volume = soundVolume; // 0 ~ VOLUME_STEPS
    this.muted = muted;
    this.context = new AudioContext();
    this.master = this.context.createGain();
    // 여러 소리가 겹쳐도 찢어지지 않게 큰 소리만 눌러 준다.
    this.limiter = new DynamicsCompressorNode(this.context, { threshold: -6, knee: 4, ratio: 20, attack: 0.002, release: 0.12 });
    this.master.connect(this.limiter).connect(this.context.destination);
    this.#apply();
    for (const type of ['keydown', 'pointerdown']) addEventListener(type, () => this.#wake(), { capture: true });
  }

  #wake() {
    if (this.context.state === 'suspended') this.context.resume();
  }

  // files: Map(파일 이름 → 파일 내용). 게임을 시작하기 전에 한 번 호출한다.
  async load(files) {
    for (const [id, { files: names, noise }] of Object.entries(sounds.sounds)) {
      const buffers = noise ? [this.#synthesize(noise)] : await Promise.all(names.map((name) => this.#decode(files, name)));
      this.#variants.set(
        id,
        buffers.map((buffer) => ({ buffer, gain: normalGain(buffer.getChannelData(0), buffer.sampleRate, sounds.loudness) })),
      );
    }
  }

  async #decode(files, name) {
    if (!files.has(name)) throw new Error(`등록하지 않은 소리입니다 (src/data/resources.json 확인): ${name}`);
    return this.context.decodeAudioData(files.get(name).slice(0)); // 해석하면 원본이 비워지므로 복사해서 넘긴다.
  }

  #synthesize(noise) {
    const { sampleRate } = this.context;
    const samples = whoosh(noise, sampleRate);
    const buffer = this.context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  play(id) {
    if (this.muted || this.volume === 0) return;
    const variants = this.#variants.get(id);
    const turn = this.#turn.get(id) ?? 0;
    this.#turn.set(id, turn + 1);
    const { buffer, gain } = variants[turn % variants.length];
    const { volume, vary = 0 } = sounds.sounds[id];

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * vary; // 같은 소리가 기계적으로 들리지 않게 한다.
    const level = this.context.createGain();
    level.gain.value = gain * volume;
    source.connect(level).connect(this.master);
    source.start();
  }

  // 0이나 음소거에서 올리면 다시 들린다.
  setVolume(volume) {
    this.volume = Math.max(0, Math.min(VOLUME_STEPS, volume));
    this.muted = false;
    this.#apply();
    writeSave({ soundVolume: this.volume, muted: this.muted });
  }

  toggleMute() {
    if (this.volume === 0) return this.setVolume(sounds.defaultVolume);
    this.muted = !this.muted;
    this.#apply();
    writeSave({ muted: this.muted });
  }

  #apply() {
    // 귀에는 크기의 제곱에 가깝게 들리므로 단계가 고르게 느껴지도록 제곱한다.
    this.master.gain.value = this.muted ? 0 : (this.volume / VOLUME_STEPS) ** 2;
    this.onChange?.();
  }
}
