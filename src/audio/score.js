// 악보(music.json)를 음표 목록으로 푼다. 소리와 상관없는 순수 계산이다.
//   한 마디는 16칸이다. 가락은 한 마디를 8칸이나 16칸으로 적는다.
//   가락  음이름(e5, f#5, bb5) / '-' 앞 음을 이어 감 / '.' 쉼
//   저음과 분산화음  1·3·5는 화음의 음, 8은 한 옥타브 위의 근음
//   화음  C, F#, Bb처럼 적으면 장화음, 뒤에 m을 붙이면 단화음
export const STEPS = 16;

const PITCH = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const SHIFT = { '#': 1, b: -1, '': 0 };
const BASS_LOW = 33; // 저음의 근음은 A1부터 한 옥타브 안에서 고른다.
const ARP_LOW = 55; // 분산화음은 G3부터

// 음이름 → MIDI 번호 (a4 = 69)
export function midiOf(name) {
  const [, letter, accidental, octave] = /^([a-g])([#b]?)(\d)$/.exec(name) ?? [];
  if (!letter) throw new Error(`알 수 없는 음이름입니다: ${name}`);
  return 12 * (Number(octave) + 1) + PITCH[letter] + SHIFT[accidental];
}

// 화음 → { root: 0~11, 1, 3, 5, 8: 근음에서 떨어진 반음 수 }
export function chordOf(name) {
  const [, letter, accidental, minor] = /^([A-G])([#b]?)(m?)$/.exec(name) ?? [];
  if (!letter) throw new Error(`알 수 없는 화음입니다: ${name}`);
  return { root: (PITCH[letter.toLowerCase()] + SHIFT[accidental] + 12) % 12, 1: 0, 3: minor ? 3 : 4, 5: 7, 8: 12 };
}

const lowest = (pitchClass, from) => from + ((pitchClass - from) % 12 + 12) % 12;

// 한 마디를 [{ at, length, token }]로 읽는다.
function readBar(text) {
  const tokens = text.split(' ');
  const size = STEPS / tokens.length;
  if (size !== 1 && size !== 2) throw new Error(`한 마디는 8칸이나 16칸이어야 합니다: ${text}`);
  const notes = [];
  let current = null;
  tokens.forEach((token, i) => {
    if (token === '-') {
      if (current) current.length += size;
      return;
    }
    current = token === '.' ? null : { at: i * size, length: size, token };
    if (current) notes.push(current);
  });
  return notes;
}

// track: music.json의 tracks 하나, song: 그 곡
// → { steps, lead, bass, arp: [{ step, length, midi }], kick, snare, hat: [step] }
export function arrange(track, song) {
  const { transpose = 0, notes: swapNotes = {}, chords: swapChords = {} } = track;
  const score = { steps: 0, lead: [], bass: [], arp: [], kick: [], snare: [], hat: [] };
  for (const id of song.order) {
    const section = song.sections[id];
    section.chords.forEach((name, bar) => {
      const start = score.steps;
      const chord = chordOf(swapChords[name] ?? name);
      const add = (part, bars, pitch) => {
        for (const { at, length, token } of readBar(bars)) {
          score[part].push({ step: start + at, length, midi: pitch(token) + transpose });
        }
      };
      add('lead', section.lead[bar], (token) => {
        const letter = token.slice(0, -1);
        return midiOf((swapNotes[letter] ?? letter) + token.at(-1));
      });
      add('bass', section.bass, (degree) => lowest(chord.root, BASS_LOW) + chord[degree]);
      add('arp', section.arp, (degree) => lowest(chord.root, ARP_LOW) + chord[degree]);
      for (const drum of ['kick', 'snare', 'hat']) {
        [...section[drum]].forEach((mark, i) => mark === 'x' && score[drum].push(start + i));
      }
      score.steps += STEPS;
    });
  }
  return score;
}
