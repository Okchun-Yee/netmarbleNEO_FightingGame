import * as THREE from 'three';
import customClips from '../data/customClips.json' with { type: 'json' };

const SAMPLE_RATE = 60;
const HIPS = 'mixamorigHips';

// 리소스팩에 없는 동작을 customClips.json의 키 자세로 만든다.
// base 동작의 첫 자세에서 시작해 같은 자세로 끝나고, 키에 없는 뼈는 base 자세를 유지한다.
// names에 있는 것만 만든다. 모델마다 기준 동작이 다르기 때문이다.
//   bones  뼈마다 로컬 회전 [x, y, z] (도)
//   height 골반 높이 변화 (m)
export function createCustomClips(names, animations) {
  return names
    .filter((name) => name in customClips)
    .map((name) => createClip(name, customClips[name], animations));
}

export function createClip(name, { base, duration, keys }, animations) {
  const baseClip = THREE.AnimationClip.findByName(animations, base);
  if (!baseClip) throw new Error(`기준 동작이 없습니다 (customClips.json 확인): ${base}`);

  const tracks = new Map(baseClip.tracks.map((track) => [track.name, holdFirstValue(track)]));
  const times = sampleTimes(duration, keys);
  const timeline = [{ time: 0 }, ...keys, { time: duration }];

  const bones = new Set(keys.flatMap((key) => Object.keys(key.bones)));
  for (const bone of bones) {
    const trackName = `mixamorig${bone}.quaternion`;
    if (!tracks.has(trackName)) throw new Error(`모델에 없는 뼈입니다: ${bone}`);
    const rest = new THREE.Quaternion().fromArray(tracks.get(trackName).values);
    const poses = timeline.map((key) => (key.bones?.[bone] ? toQuaternion(key.bones[bone]) : rest));
    const values = times.flatMap((time) => {
      const { index, ratio } = locate(timeline, time);
      return poses[index].clone().slerp(poses[index + 1], ratio).toArray();
    });
    tracks.set(trackName, new THREE.QuaternionKeyframeTrack(trackName, times, values));
  }

  const hipsName = `${HIPS}.position`;
  const [x, y, z] = tracks.get(hipsName).values;
  const heights = times.flatMap((time) => {
    const { index, ratio } = locate(timeline, time);
    const from = timeline[index].height ?? 0;
    const to = timeline[index + 1].height ?? 0;
    return [x, y + THREE.MathUtils.lerp(from, to, ratio), z];
  });
  tracks.set(hipsName, new THREE.VectorKeyframeTrack(hipsName, times, heights));

  return new THREE.AnimationClip(name, duration, [...tracks.values()]);
}

function holdFirstValue(track) {
  const size = track.getValueSize();
  return new track.constructor(track.name, [0], Array.from(track.values.slice(0, size)));
}

// 키 시점은 정확히 포함하고 그 사이를 일정 간격으로 채운다.
function sampleTimes(duration, keys) {
  const times = new Set([...keys.map((key) => key.time), duration]);
  for (let i = 0; i / SAMPLE_RATE < duration; i++) times.add(i / SAMPLE_RATE);
  return [...times].sort((a, b) => a - b);
}

// 키와 키 사이는 천천히 시작해 천천히 멈추도록 보간한다.
function locate(timeline, time) {
  const next = timeline.findIndex((key, i) => i > 0 && time <= key.time);
  const from = timeline[next - 1].time;
  const ratio = THREE.MathUtils.smoothstep(time, from, timeline[next].time);
  return { index: next - 1, ratio };
}

function toQuaternion(degrees) {
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...degrees.map(THREE.MathUtils.degToRad)),
  );
}
