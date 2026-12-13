import music from '../data/music.json' with { type: 'json' };
import sounds from '../data/sounds.json' with { type: 'json' };
import { loadSave, writeSave } from '../core/save.js';
import { MusicPlayer } from './musicPlayer.js';
import { normalGain, whoosh } from './samples.js';

export const VOLUME_STEPS = 10;

const DEFAULTS = { effects: sounds.defaultVolume, music: music.defaultVolume };

// 효과음을 재생하고, 효과음과 배경음악의 음량을 관리한다. 브라우저는 사용자가 무언가 누르기 전에는 소리를 내지 않는다.
export class SoundPlayer {
  #variants = new Map(); // 소리 이름 → [{ buffer, gain }]
  #turn = new Map(); // 파일이 여러 개인 소리는 번갈아 재생한다.
  #woken = false;
  #loudness = { ...DEFAULTS }; // 하나만 껐다가 켤 때 돌아갈 크기
  onChange = null; // 음량이나 음소거가 바뀌면 부른다 (열려 있는 음량 항목이 쓴다).

  constructor() {
    const { soundVolume = DEFAULTS.effects, musicVolume = DEFAULTS.music, muted = false } = loadSave();
    this.volumes = { effects: soundVolume, music: musicVolume }; // 0 ~ VOLUME_STEPS
    this.muted = muted;
    this.context = new AudioContext();
    this.outputs = { effects: this.context.createGain(), music: this.context.createGain() };
    for (const node of Object.values(this.outputs)) node.gain.value = 0;
    // 여러 소리가 겹쳐도 찢어지지 않게 큰 소리만 눌러 준다.
    this.limiter = new DynamicsCompressorNode(this.context, { threshold: -6, knee: 4, ratio: 20, attack: 0.002, release: 0.12 });
    for (const node of Object.values(this.outputs)) node.connect(this.limiter);
    this.limiter.connect(this.context.destination);
    this.music = new MusicPlayer(this.context, this.outputs.music);
    this.#apply();
    for (const type of ['keydown', 'pointerdown']) addEventListener(type, () => this.#wake(), { capture: true });
    // 다른 탭을 보는 동안에는 음악도 멈춘다.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.context.suspend();
      else if (this.#woken) this.context.resume();
    });
  }

  #wake() {
    this.#woken = true;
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
    if (this.muted || this.volumes.effects === 0) return;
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
    source.connect(level).connect(this.outputs.effects);
    source.start();
  }

  // 음소거 중이었으면 함께 푼다.
  setVolume(channel, volume) {
    this.volumes[channel] = Math.max(0, Math.min(VOLUME_STEPS, volume));
    this.muted = false;
    this.#save();
  }

  // 효과음이나 배경음악 하나만 끄고 켠다.
  toggle(channel) {
    const volume = this.volumes[channel];
    if (this.muted && volume > 0) return this.toggleMute();
    if (volume > 0) this.#loudness[channel] = volume;
    this.setVolume(channel, volume > 0 ? 0 : this.#loudness[channel]);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.#save();
  }

  #save() {
    this.#apply();
    writeSave({ soundVolume: this.volumes.effects, musicVolume: this.volumes.music, muted: this.muted });
  }

  #apply() {
    for (const [channel, node] of Object.entries(this.outputs)) {
      // 귀에는 크기의 제곱에 가깝게 들리므로 단계가 고르게 느껴지도록 제곱한다.
      const gain = this.muted ? 0 : (this.volumes[channel] / VOLUME_STEPS) ** 2;
      node.gain.setTargetAtTime(gain, this.context.currentTime, 0.01);
    }
    this.onChange?.();
  }
}
