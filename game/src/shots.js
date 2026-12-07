// Screenshot scenes behind ?shot=title|play|goal|end. Each one plays the real
// rules forward from a fresh world with the autopilot steering every player
// (the home side included), so every frame is what a real match looks like and
// the same seed always gives the same frame.
import { STEP, PITCH } from './config.js';
import { PHASE_CELEBRATE, PHASE_FINISHED, PHASE_HALFTIME, PHASE_PLAY } from './world.js';

/** Step the world forward `seconds` with everyone on autopilot and no input. */
function autopilot(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, null, null);
    if (world.phase === PHASE_FINISHED) break;
  }
}

/**
 * Stage `world` to the named scene and return the screen to draw over it.
 * title: the title over the teams lined up for kick-off. play: mid-match, the
 * ball loose in midfield with both sides chasing. goal: the moment after a
 * goal, confetti over the net. end: the full-time screen after a finished
 * match.
 */
export function stageShot(name, world) {
  world.autopilot = true;
  if (name === 'play') {
    world.startMatch(null);
    // Skip the countdown and play on.
    world.phase = PHASE_PLAY;
    autopilot(world, 26);
    // The frame must be open play in midfield, not a dead-ball pause or a
    // goalmouth scramble: step on until the ball is live and central.
    let guard = 0;
    while (guard < 10) {
      const b = world.ball;
      const live = world.phase === PHASE_PLAY;
      const central = b.x > PITCH.x + 220 && b.x < PITCH.x + PITCH.w - 220;
      if (live && central) break;
      autopilot(world, 1.5);
      guard += 1;
    }
    return { screen: PHASE_PLAY };
  }
  if (name === 'goal') {
    world.startMatch(null);
    world.phase = PHASE_PLAY;
    autopilot(world, 18);
    // Force the decisive moment: the home forward scores, whatever the
    // autopilot managed on its own. Park the ball in the net so the frame
    // reads as the goal it is.
    const fw = world.players.find((p) => p.team === 0 && p.idx === 4);
    world.forceGoal(0, fw ? fw.idx : 4, null);
    world.ball.x = PITCH.x + PITCH.w + 12;
    world.ball.y = PITCH.y + PITCH.h / 2 - 24;
    world.ball.z = 0; world.ball.vx = 0; world.ball.vy = 0;
    world.step(0.4, null, null);
    return { screen: PHASE_CELEBRATE };
  }
  if (name === 'end') {
    world.startMatch(null);
    world.phase = PHASE_PLAY;
    autopilot(world, 24);
    // Stage a finished match: a couple of goals on the board, then run the
    // clock out of the second half.
    if (world.score[0] + world.score[1] < 2) {
      world.forceGoal(0, 4, null);
      autopilot(world, 4);
      world.forceGoal(1, 4, null);
      autopilot(world, 4);
    }
    world.half = 2;
    world.clock = 89.2;
    world.phase = PHASE_PLAY;
    autopilot(world, 3);
    if (world.phase === PHASE_HALFTIME) autopilot(world, 6);
    if (world.phase !== PHASE_FINISHED) {
      world.phase = PHASE_FINISHED;
      world.clock = 90;
    }
    return { screen: PHASE_FINISHED };
  }
  world.reset();
  return { screen: 'title' };
}
