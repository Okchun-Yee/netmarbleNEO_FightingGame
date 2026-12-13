import test from 'node:test';
import assert from 'node:assert/strict';
import music from '../src/data/music.json' with { type: 'json' };
import stages from '../src/data/stages.json' with { type: 'json' };
import { arrange, chordOf, midiOf, STEPS } from '../src/audio/score.js';
import { MUSIC_RATE, renderTrack } from '../src/audio/synth.js';

const { tracks, songs } = music;

test('악보: 음이름과 화음을 읽고, 잘못 적으면 알려 준다', () => {
  assert.deepEqual(['a4', 'c4', 'f#5', 'bb5'].map(midiOf), [69, 60, 78, 82]);
  assert.deepEqual([chordOf('Em').root, chordOf('Em')[3], chordOf('Bb').root, chordOf('C')[3]], [4, 3, 10, 4]);
  assert.throws(() => midiOf('h4'));
  assert.throws(() => chordOf('E7'));
});

test('악보: 구간마다 화음과 가락의 마디 수가 맞고, 한 마디가 16칸이다', () => {
  for (const [name, { sections, order }] of Object.entries(songs)) {
    for (const id of order) assert.ok(sections[id], `${name} ${id}`);
    for (const [id, { chords, lead, bass, arp, kick, snare, hat }] of Object.entries(sections)) {
      assert.equal(lead.length, chords.length, `${name} ${id}`);
      for (const line of [bass, arp]) assert.equal(line.split(' ').length, STEPS, `${name} ${id}`);
      for (const line of [kick, snare, hat]) assert.equal(line.length, STEPS, `${name} ${id}`);
    }
  }
});

test('악보: 무대마다 곡이 있고, 모든 음이 듣기 좋은 높이 안에 있다', () => {
  for (const { music: track } of Object.values(stages)) assert.ok(tracks[track], track);
  for (const [id, track] of Object.entries(tracks)) {
    const { lead, bass, arp, steps } = arrange(track, songs[track.song]);
    for (const [part, low, high] of [[lead, 64, 92], [bass, 28, 60], [arp, 50, 82]]) {
      for (const { midi, step, length } of part) {
        assert.ok(midi >= low && midi <= high, `${id} ${midi}`);
        assert.ok(step + length <= steps, id);
      }
    }
  }
});

test('악보: 무대에 따라 음을 바꾸고 높이를 옮긴다', () => {
  const song = {
    order: ['a'],
    sections: { a: { chords: ['B'], lead: ['f#5 - - . b5 - - -'], bass: '1 . . . . . . . . . . . . . . .', arp: '. . . . . . . . . . . . . . . .', kick: 'x...............', snare: '................', hat: '................' } },
  };
  const { lead, bass, kick } = arrange({ transpose: 2, notes: { 'f#': 'f' }, chords: { B: 'F' } }, song);
  assert.deepEqual(lead, [{ step: 0, length: 6, midi: 79 }, { step: 8, length: 8, midi: 85 }]);
  assert.equal((bass[0].midi - 2) % 12, 5);
  assert.deepEqual(kick, [0]);
});

test('합성: 곡 길이와 평균 크기가 맞고, 넘치지 않고, 끝과 처음이 이어진다', () => {
  const track = tracks.evermore;
  const song = songs[track.song];
  const channels = renderTrack(track, song, music.level);
  const bars = song.order.reduce((sum, id) => sum + song.sections[id].chords.length, 0);
  assert.equal(channels[0].length, Math.round(((bars * 4 * 60) / track.bpm) * MUSIC_RATE));
  let sum = 0;
  let peak = 0;
  for (const channel of channels) {
    for (const sample of channel) {
      sum += sample ** 2;
      peak = Math.max(peak, Math.abs(sample));
    }
    assert.ok(Math.abs(channel[0] - channel.at(-1)) < 0.05);
  }
  assert.ok(Math.abs(Math.sqrt(sum / channels.length / channels[0].length) - music.level) < 0.001);
  assert.ok(peak < 1);
});
