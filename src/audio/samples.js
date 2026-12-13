// 소리 파형을 다루는 순수 계산. 브라우저 기능을 쓰지 않는다.
import { Rng } from '../core/rng.js';

const WINDOW_SECONDS = 0.05;
const MAX_PEAK = 0.95;

// 파일마다 녹음된 크기가 크게 다르므로, 가장 큰 구간의 평균 크기를 loudness에 맞추는 배율을 구한다.
export function normalGain(samples, rate, loudness) {
  const size = Math.max(1, Math.round(rate * WINDOW_SECONDS));
  let loudest = 0;
  let peak = 0;
  for (let start = 0; start < samples.length; start += size) {
    const end = Math.min(samples.length, start + size);
    let sum = 0;
    for (let i = start; i < end; i++) {
      sum += samples[i] ** 2;
      peak = Math.max(peak, Math.abs(samples[i]));
    }
    loudest = Math.max(loudest, Math.sqrt(sum / size));
  }
  return peak === 0 ? 0 : Math.min(loudness / loudest, MAX_PEAK / peak);
}

// 무기를 휘두르는 바람 소리. 잡음에서 from → to(Hz) 높이만 남기고, 가운데가 가장 크게 커졌다 작아진다.
export function whoosh({ seconds, from, to }, rate, rng = new Rng(1)) {
  const samples = new Float32Array(Math.round(seconds * rate));
  let low = 0;
  let band = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length;
    const f = 2 * Math.sin((Math.PI * from * (to / from) ** t) / rate);
    low += f * band;
    band += f * (rng.next() * 2 - 1 - low - 0.6 * band);
    samples[i] = band * Math.sin(Math.PI * t) ** 2;
  }
  return samples;
}
