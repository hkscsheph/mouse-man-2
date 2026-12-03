import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAGE_CUE_LINES,
  STAGE_WELCOME_HOLD,
  STAGE_WELCOME_LEAVE_DELAY,
  STAGE_WELCOME_LINES,
  STAGE_WELCOME_SLIDE,
  advanceStageWelcome,
  welcomeCatX,
  welcomeEntranceProgress,
  welcomeEntranceX,
  welcomeTextScale,
  welcomeTextX,
} from '../../src/pixel-chase.js';

const restX = 100;
const offX = 800;

test('welcome copy plays the project-week lines, then the survival lines', () => {
  assert.deepEqual(STAGE_WELCOME_LINES, [
    ['【歡迎來到創作週!】', '【Welcome to the Project Week!】'],
    ['想生存 就創作！', 'Create to survive!'],
  ]);
  assert.equal(STAGE_WELCOME_HOLD, 4);
});

test('number keys 6 through 0 cue the five subject lines', () => {
  assert.deepEqual(STAGE_CUE_LINES, {
    6: ['表演藝術', 'Performing Arts'],
    7: ['音樂與聲音藝術', 'Music & Sonic Arts'],
    8: ['空間研習', 'Spatial Studies'],
    9: ['設計與視覺傳意', 'Design and Visual Communication'],
    0: ['電影與錄像', 'Film and Video Arts'],
  });
});

test('welcome text scales up from the center, holds, then scales down to zero', () => {
  assert.equal(welcomeTextScale('in', 0, 0), 0);
  assert.equal(welcomeTextScale('in', 0, 1), 1);
  const growing = welcomeTextScale('in', 0, 0.5);
  assert.ok(growing > 0 && growing < 1);
  assert.equal(welcomeTextScale('hold', 2.5, 1), 1);
  assert.equal(welcomeTextScale('out', 0, 1), 1);
  assert.equal(
    welcomeTextScale('out', STAGE_WELCOME_LEAVE_DELAY, 1, STAGE_WELCOME_SLIDE, STAGE_WELCOME_LEAVE_DELAY),
    1,
  );
  assert.equal(
    welcomeTextScale('out', STAGE_WELCOME_LEAVE_DELAY + STAGE_WELCOME_SLIDE, 1, STAGE_WELCOME_SLIDE, STAGE_WELCOME_LEAVE_DELAY),
    0,
  );
  const shrinking = welcomeTextScale(
    'out',
    STAGE_WELCOME_LEAVE_DELAY + STAGE_WELCOME_SLIDE / 2,
    1,
    STAGE_WELCOME_SLIDE,
    STAGE_WELCOME_LEAVE_DELAY,
  );
  assert.ok(shrinking > 0 && shrinking < 1);
});

test('welcome text enters with the mouse and arrives when the mouse does', () => {
  const startX = 860;
  const homeX = 420;
  assert.equal(welcomeEntranceProgress(startX, startX, homeX), 0);
  assert.equal(welcomeEntranceProgress(homeX, startX, homeX), 1);
  assert.equal(welcomeEntranceProgress(homeX - 10, startX, homeX), 1);
  const mid = welcomeEntranceProgress((startX + homeX) / 2, startX, homeX);
  assert.ok(Math.abs(mid - 0.5) < 0.001);
  assert.equal(welcomeEntranceX(0, restX, offX), offX);
  assert.equal(welcomeEntranceX(1, restX, offX), restX);
  assert.equal(welcomeEntranceX(mid, restX, offX), (offX + restX) / 2);
});

test('the running cat comes in from the left and chases the text away', () => {
  const homeX = 40;
  const offLeft = -80;
  assert.equal(welcomeCatX(0, homeX, offLeft), offLeft);
  assert.equal(welcomeCatX(STAGE_WELCOME_SLIDE, homeX, offLeft), homeX);
  const mid = welcomeCatX(STAGE_WELCOME_SLIDE / 2, homeX, offLeft);
  assert.ok(mid > offLeft && mid < homeX);
  assert.equal(STAGE_WELCOME_LEAVE_DELAY, 0.5);
  assert.equal(
    welcomeTextX('out', STAGE_WELCOME_LEAVE_DELAY, restX, offX, STAGE_WELCOME_SLIDE, STAGE_WELCOME_LEAVE_DELAY),
    restX,
  );
  const catIn = welcomeCatX(STAGE_WELCOME_LEAVE_DELAY, homeX, offLeft);
  assert.ok(catIn > offLeft && catIn <= homeX);
  assert.equal(
    welcomeTextX('out', STAGE_WELCOME_LEAVE_DELAY + STAGE_WELCOME_SLIDE, restX, offX, STAGE_WELCOME_SLIDE, STAGE_WELCOME_LEAVE_DELAY),
    offX,
  );
});

test('the welcome holds for four seconds before the cat enters', () => {
  let state = { phase: 'in', t: 0 };
  state = advanceStageWelcome(state, STAGE_WELCOME_SLIDE);
  assert.deepEqual(state, { phase: 'hold', t: 0 });
  state = advanceStageWelcome(state, STAGE_WELCOME_HOLD - 0.01);
  assert.equal(state.phase, 'hold');
  state = advanceStageWelcome(state, 0.01);
  assert.equal(state.phase, 'out');
  assert.ok(state.t < 0.001);
  state = advanceStageWelcome(state, STAGE_WELCOME_SLIDE);
  assert.equal(state, null);
});
