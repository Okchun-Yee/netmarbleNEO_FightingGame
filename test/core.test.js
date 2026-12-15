import test from 'node:test';
import assert from 'node:assert/strict';
import { Loop } from '../src/core/loop.js';
import { InputBuffer } from '../src/core/inputBuffer.js';
import { Keyboard, makeCommand } from '../src/core/input.js';

test('화면 주기가 달라도 1초에 로직은 60번 실행된다', () => {
  for (const hz of [30, 60, 75, 144, 240]) {
    let steps = 0;
    const loop = new Loop(() => steps++, (alpha) => assert.ok(alpha >= 0 && alpha <= 1));
    for (let i = 0; i < hz * 10; i++) loop.advance(1 / hz);
    assert.ok(Math.abs(steps - 600) <= 1, `${hz}Hz: ${steps}`);
  }
});

test('오래 멈췄다 돌아와도 업데이트를 몰아서 하지 않고, 일시정지 중에는 멈춘다', () => {
  let steps = 0;
  const loop = new Loop(() => steps++, () => {});
  loop.advance(10);
  assert.ok(steps <= 6);
  steps = 0;
  loop.paused = true;
  loop.advance(0.1);
  assert.equal(steps, 0);
  loop.stepOnce();
  assert.equal(steps, 1);
});

test('입력 버퍼는 바라보는 방향 기준으로 기록한다', () => {
  const buffer = new InputBuffer();
  const command = makeCommand({ held: ['left', 'heavy'], pressed: ['heavy'] });
  buffer.record(command, 1, 1);
  buffer.record(command, 2, -1);
  assert.deepEqual(buffer.events.map((e) => e.direction), ['back', 'fwd']);
});

test('키보드: 한 프레임 안에 눌렀다 뗀 입력도 남고, 창을 벗어나면 모두 뗀다', () => {
  const target = new EventTarget();
  const keyboard = new Keyboard(target);
  const fire = (type, code) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));

  fire('keydown', 'KeyZ');
  fire('keyup', 'KeyZ');
  fire('keydown', 'ArrowRight');
  fire('keydown', 'ArrowRight');
  let command = keyboard.command();
  assert.deepEqual(command.pressed, ['light', 'right']);
  assert.deepEqual(command.released, ['light']);
  assert.deepEqual([...command.held], ['right']);

  target.dispatchEvent(new Event('blur'));
  command = keyboard.command();
  assert.deepEqual(command.released, ['right']);
  assert.equal(command.held.size, 0);
  assert.deepEqual(command.pressed, []);
});
