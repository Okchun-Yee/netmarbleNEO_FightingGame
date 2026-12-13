// 음표 목록을 8비트 게임기풍 소리로 만든다. 브라우저 기능을 쓰지 않는 순수 계산이다.
import { Rng } from '../core/rng.js';
import { arrange } from './score.js';

export const MUSIC_RATE = 32000;

const STEPS_PER_BEAT = 4;
const ATTACK = 0.004;
const RELEASE = 0.03;
const ECHO_STEPS = 3; // 가락이 조금 뒤에 작게 한 번 더 들린다.
const ECHO_LEVEL = 0.3;
const PARTS = {
  lead: { level: 0.3, pan: -0.1, sustain: 0.6, decay: 0.12, vibrato: true },
  arp: { level: 0.13, pan: 0.45, sustain: 0.35, decay: 0.06, duty: 0.5 },
  bass: { level: 0.42, pan: 0, sustain: 0.8, decay: 0.1, triangle: true },
};
const DRUMS = { kick: { level: 0.6, pan: 0 }, snare: { level: 0.3, pan: 0.05 }, hat: { level: 0.1, pan: -0.3 } };

const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// 사각파의 각진 곳을 다듬어 높은 음에서 잡음이 끼지 않게 한다 (PolyBLEP).
function smooth(phase, step) {
  if (phase < step) {
    const t = phase / step;
    return t + t - t * t - 1;
  }
  if (phase > 1 - step) {
    const t = (phase - 1) / step;
    return t * t + t + t + 1;
  }
  return 0;
}

function pulse(phase, step, duty) {
  const fall = (phase + 1 - duty) % 1;
  // 폭이 좁으면 파형이 한쪽으로 치우치므로 평균만큼 빼서 가운데로 맞춘다.
  return (phase < duty ? 1 : -1) + smooth(phase, step) - smooth(fall, step) - (2 * duty - 1);
}

const triangle = (phase) => 4 * Math.abs(phase - 0.5) - 1;

// 음표 하나의 파형
function tone(midi, seconds, part, duty) {
  const length = Math.round((seconds + RELEASE) * MUSIC_RATE);
  const samples = new Float32Array(length);
  const base = hertz(midi) / MUSIC_RATE;
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / MUSIC_RATE;
    const bend = part.vibrato && t > 0.22 ? 1 + 0.005 * Math.sin(2 * Math.PI * 5.5 * (t - 0.22)) : 1;
    const step = base * bend;
    phase = (phase + step) % 1;
    const body = part.sustain + (1 - part.sustain) * Math.exp(-t / part.decay);
    const edge = Math.min(1, t / ATTACK, (seconds + RELEASE - t) / RELEASE);
    samples[i] = (part.triangle ? triangle(phase) : pulse(phase, step, duty)) * body * Math.max(0, edge);
  }
  return samples;
}

function drum(name) {
  const rng = new Rng(7);
  const seconds = { kick: 0.16, snare: 0.15, hat: 0.035 }[name];
  const samples = new Float32Array(Math.round(seconds * MUSIC_RATE));
  let phase = 0;
  let before = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    const noise = rng.next() * 2 - 1;
    const fade = (1 - t) ** 2;
    if (name === 'kick') {
      phase += (45 + 130 * (1 - t) ** 4) / MUSIC_RATE;
      samples[i] = Math.sin(2 * Math.PI * phase) * fade;
    } else if (name === 'snare') {
      phase += 190 / MUSIC_RATE;
      samples[i] = (0.75 * noise + 0.4 * Math.sin(2 * Math.PI * phase)) * fade;
    } else {
      samples[i] = ((noise - before) / 2) * fade; // 낮은 소리를 덜어 낸 잡음
    }
    before = noise;
  }
  return samples;
}

// 끝없이 이어 틀 수 있는 한 바퀴를 [왼쪽, 오른쪽] 파형으로 돌려준다.
// 끝에서 남은 소리는 처음으로 돌려 섞으므로 이어지는 곳이 끊기지 않는다.
export function renderTrack(track, song, level) {
  const score = arrange(track, song);
  const stepLength = (60 / track.bpm / STEPS_PER_BEAT) * MUSIC_RATE;
  const length = Math.round(score.steps * stepLength);
  const channels = [new Float32Array(length), new Float32Array(length)];
  const mix = (samples, step, gain, pan) => {
    const start = Math.round(step * stepLength);
    channels.forEach((channel, side) => {
      const amount = gain * (side === 0 ? 1 - Math.max(0, pan) : 1 + Math.min(0, pan));
      let at = start % length;
      for (let i = 0; i < samples.length; i++) {
        channel[at] += samples[i] * amount;
        if (++at === length) at = 0;
      }
    });
  };

  const duty = track.duty ?? song.duty;
  for (const [name, part] of Object.entries(PARTS)) {
    const made = new Map(); // 같은 높이와 길이의 음은 한 번만 만든다.
    for (const { step, length: steps, midi } of score[name]) {
      const key = `${midi}/${steps}`;
      if (!made.has(key)) made.set(key, tone(midi, (steps * stepLength) / MUSIC_RATE - RELEASE, part, part.duty ?? duty));
      mix(made.get(key), step, part.level, part.pan);
      if (name === 'lead') mix(made.get(key), step + ECHO_STEPS, part.level * ECHO_LEVEL, -part.pan * 5);
    }
  }
  for (const [name, { level: gain, pan }] of Object.entries(DRUMS)) {
    const samples = drum(name);
    for (const step of score[name]) mix(samples, step, gain, pan);
  }
  return fit(channels, level);
}

// 곡마다 평균 크기가 같도록 맞춘다.
function fit(channels, level) {
  let sum = 0;
  for (const channel of channels) for (const sample of channel) sum += sample * sample;
  const gain = level / Math.sqrt(sum / (channels.length * channels[0].length));
  for (const channel of channels) for (let i = 0; i < channel.length; i++) channel[i] *= gain;
  return channels;
}
