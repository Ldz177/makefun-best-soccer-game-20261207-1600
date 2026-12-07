// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between title, countdown, play, paused,
// half-time and finished screens.
//
// ?seed=N fixes the crowd, decorations and AI jitter. ?shot=title|play|goal|end
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import {
  PHASE_CELEBRATE, PHASE_COUNTDOWN, PHASE_DEAD, PHASE_FINISHED, PHASE_HALFTIME,
  PHASE_PLAY, PHASE_TITLE, createWorld,
} from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, RESULTS_RESTART_BUTTON, TITLE_START_BUTTON } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
// Test handle: lets automated play-tests read match state (phase, score, clock).
window.__world = world;
window.__setAutopilot = (on) => { world.autopilot = on; };
const renderer = createRenderer(canvas);
const audio = createAudio();

function screenFor(worldPhase, paused) {
  if (paused) return 'paused';
  switch (worldPhase) {
    case PHASE_TITLE: return 'title';
    case PHASE_COUNTDOWN: return 'countdown';
    case PHASE_HALFTIME: return 'halftime';
    case PHASE_FINISHED: return 'finished';
    default: return 'play'; // play, dead-ball, celebrate all paint the match
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, { screen: scene.screen, muted: false });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let paused = false;
  let muted = false;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    audio.stopCrowd();
    world.startMatch(audio);
    paused = false;
    announce('Kick-off. Azure versus Crimson, two 90-second halves.');
  }

  function scaleClick(click) {
    const rect = canvas.getBoundingClientRect();
    const s = Math.min(rect.width / 1280, rect.height / 720);
    return { x: (click.x - (rect.width - 1280 * s) / 2) / s, y: (click.y - (rect.height - 720 * s) / 2) / s };
  }

  function inButton(click, button) {
    const p = scaleClick(click);
    return p.x >= button.x && p.x <= button.x + button.w && p.y >= button.y && p.y <= button.y + button.h;
  }

  function handleActions() {
    // Menu bits only — the play bits (shoot/pass/tackle) stay queued for the
    // world to take inside its step.
    const actions = input.takeActions(ACTION_CONFIRM | ACTION_MUTE | ACTION_PAUSE | ACTION_RESTART);
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && world.phase !== PHASE_TITLE) {
      startMatch();
      return;
    }
    if (world.phase === PHASE_TITLE && (actions & ACTION_CONFIRM)) startMatch();
    else if (world.phase === PHASE_FINISHED && (actions & ACTION_CONFIRM)) startMatch();
    else if (actions & ACTION_PAUSE && (world.phase === PHASE_PLAY || world.phase === PHASE_DEAD || world.phase === PHASE_CELEBRATE)) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Playing.');
    }
    // Button clicks only exist on the title and full-time screens; during play
    // clicks belong to the world (click to shoot), so leave them queued.
    if (world.phase === PHASE_TITLE || world.phase === PHASE_FINISHED) {
      for (const click of input.takeClicks()) {
        audio.unlock();
        if (world.phase === PHASE_TITLE && inButton(click, TITLE_START_BUTTON)) startMatch();
        else if (world.phase === PHASE_FINISHED && inButton(click, RESULTS_RESTART_BUTTON)) startMatch();
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (!paused && world.phase !== PHASE_TITLE && world.phase !== PHASE_FINISHED) {
      while (accumulator >= STEP && !paused && world.phase !== PHASE_TITLE && world.phase !== PHASE_FINISHED) {
        const before = world.events;
        world.step(STEP, input, audio);
        if (world.phase === PHASE_FINISHED && world.events !== before) {
          announce(`Full-time. Azure ${world.score[0]}, Crimson ${world.score[1]}.`);
        }
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, { screen: screenFor(world.phase, paused), muted });
  }

  // Leaving the tab pauses a running match rather than letting the AI play on unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.phase === PHASE_PLAY) {
      paused = true;
      announce('Paused.');
    }
  });

  announce('Striker Showdown. Press Enter or click Kick Off to start the match.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
