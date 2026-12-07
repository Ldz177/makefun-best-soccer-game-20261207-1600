// Match state, physics, AI and the rules. One world is one match: two 90-second
// halves, 5-a-side, kick-offs, goals, throw-ins, corners, goal kicks and free
// kicks after a foul. The ball is either free (rolling physics) or carried
// (stuck just ahead of its carrier); a slow ball near a player is trapped.
import {
  BALL_FRICTION, BALL_MAX_SPEED, BALL_R, CONTROL_RANGE, CROWD_COLORS, FORMATION,
  GOAL_DEPTH, GOAL_HALF, HALF_SECONDS, PASS_SPEED, PITCH, PLAYER_ACCEL,
  PLAYER_FRICTION, PLAYER_MAX_SPEED, PLAYER_R, PLAYER_SPRINT, SHOT_SPEED,
  STEAL_RANGE, TACKLE_RANGE, TEAMS,
} from './config.js';
import { mulberry32, pick } from './random.js';
import { ACTION_PASS, ACTION_SHOOT, ACTION_TACKLE } from './input.js';

export const EVENT_GOAL = 1 << 0;
export const EVENT_HALFTIME = 1 << 1;
export const EVENT_FINISH = 1 << 2;
export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_PLAY = 'play';
export const PHASE_DEAD = 'dead';
export const PHASE_CELEBRATE = 'celebrate';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FINISHED = 'finished';

const TAU = Math.PI * 2;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }

export function goalCenter(teamAttackDir) {
  // The goal the team with this attack direction is shooting at.
  const gx = teamAttackDir === 1 ? PITCH.x + PITCH.w : PITCH.x;
  return { x: gx, y: PITCH.y + PITCH.h / 2 };
}
export function ownGoalCenter(teamAttackDir) {
  const gx = teamAttackDir === 1 ? PITCH.x : PITCH.x + PITCH.w;
  return { x: gx, y: PITCH.y + PITCH.h / 2 };
}

function formationSpot(team, i, attackDir) {
  const f = FORMATION[i];
  const fx = attackDir === 1 ? f.x : 1 - f.x;
  return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + f.y * PITCH.h };
}

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const world = {
    seed, rng,
    phase: PHASE_TITLE,
    phaseT: 0,
    countdownT: 0,
    lastBeep: -1,
    half: 1,
    clock: 0, // seconds elapsed in the current half
    score: [0, 0],
    scorers: [], // { team, name, num, minute }
    shots: [0, 0],
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, spin: 0, lastTouch: 0, carrier: null },
    controlled: 3, // index into home players (outfield only)
    kickoffTeam: 0,
    message: '', messageMs: 0,
    deadBall: null, // { kind, team, x, y }
    celebrate: null, // { scorer, t }
    events: 0,
    autopilot: false,
    foulCount: 0,
    crowd: [],
    confetti: [],
  };

  // Seeded crowd dots in the stands around the pitch.
  for (let i = 0; i < 900; i += 1) {
    const side = Math.floor(rng() * 4);
    let x; let y;
    if (side === 0) { x = 8 + rng() * (1280 - 16); y = 8 + rng() * 46; }
    else if (side === 1) { x = 8 + rng() * (1280 - 16); y = 668 + rng() * 44; }
    else if (side === 2) { x = 8 + rng() * 40; y = 60 + rng() * 600; }
    else { x = 1232 + rng() * 40; y = 60 + rng() * 600; }
    world.crowd.push({ x, y, color: pick(rng, CROWD_COLORS), r: 2 + rng() * 2.2 });
  }

  function makePlayers() {
    world.players = [];
    for (let t = 0; t < 2; t += 1) {
      const team = TEAMS[t];
      for (let i = 0; i < team.players.length; i += 1) {
        const def = team.players[i];
        const spot = formationSpot(team, i, team.attackDir);
        world.players.push({
          team: t, idx: i, role: def.role, num: def.num, name: def.name,
          x: spot.x, y: spot.y, vx: 0, vy: 0,
          angle: team.attackDir === 1 ? 0 : Math.PI,
          runPhase: rng() * TAU, speedMul: def.speed,
          homeX: spot.x, homeY: spot.y,
          kickCd: 0, tackleCd: 0, tackleT: 0, lungeX: 0, lungeY: 0,
          aiT: 0, aiTarget: null, aiAction: null, hasBall: false,
          celebrateT: 0,
        });
      }
    }
  }

  function placeForKickoff(kickTeam) {
    makePlayers();
    // Kick-off team puts its forward and midfielder by the centre spot.
    for (const p of world.players) {
      if (p.team === kickTeam && p.idx === 4) { p.x = PITCH.x + PITCH.w / 2 - 26; p.y = PITCH.y + PITCH.h / 2 + 8; }
      if (p.team === kickTeam && p.idx === 3) { p.x = PITCH.x + PITCH.w / 2 + 26; p.y = PITCH.y + PITCH.h / 2 - 8; }
      if (p.team !== kickTeam && p.idx === 4) { p.x = PITCH.x + PITCH.w / 2 + (TEAMS[p.team].attackDir === 1 ? -140 : 140); }
    }
    world.ball.x = PITCH.x + PITCH.w / 2;
    world.ball.y = PITCH.y + PITCH.h / 2;
    world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0; world.ball.vz = 0;
    world.ball.carrier = null;
    world.ball.lastTouch = kickTeam;
    world.controlled = 3;
    // Opponents stay outside the centre circle at kick-off.
    const cx = PITCH.x + PITCH.w / 2; const cy = PITCH.y + PITCH.h / 2;
    for (const p of world.players) {
      if (p.team === kickTeam) continue;
      const d = dist(p.x, p.y, cx, cy);
      if (d < 140) {
        const a = d < 1 ? 0 : angleTo(cx, cy, p.x, p.y);
        p.x = clamp(cx + Math.cos(a) * 140, PITCH.x + 16, PITCH.x + PITCH.w - 16);
        p.y = clamp(cy + Math.sin(a) * 140, PITCH.y + 16, PITCH.y + PITCH.h - 16);
      }
    }
    updateControlled();
  }

  function matchMinute() {
    return (world.half - 1) * 45 + Math.min(45, Math.floor(world.clock / HALF_SECONDS * 45) + 1);
  }

  function setMessage(text, ms = 1800) {
    world.message = text; world.messageMs = ms;
  }

  function updateControlled() {
    // The controlled player is the home outfield player nearest the ball; the
    // carrier is always controlled when the home side has it — except the
    // keeper, who distributes on his own when he catches it.
    const ball = world.ball;
    if (ball.carrier && ball.carrier.team === 0 && ball.carrier.role !== 'GK') {
      world.controlled = ball.carrier.idx;
      return;
    }
    let best = null; let bestD = Infinity;
    for (const p of world.players) {
      if (p.team !== 0 || p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) {
      // Hysteresis: don't flicker between two equally near players.
      const cur = world.players[world.controlled];
      if (cur && cur.team === 0 && dist(cur.x, cur.y, ball.x, ball.y) < bestD + 34) return;
      world.controlled = best.idx;
    }
  }

  function kickBall(p, tx, ty, speed, lift) {
    const a = angleTo(p.x, p.y, tx, ty);
    world.ball.vx = Math.cos(a) * speed;
    world.ball.vy = Math.sin(a) * speed;
    world.ball.vz = lift;
    world.ball.z = Math.max(world.ball.z, 2);
    world.ball.carrier = null;
    world.ball.lastTouch = p.team;
    world.ball.lastTouchPlayer = p;
    p.hasBall = false;
    p.kickCd = 0.35;
  }

  function shoot(p, audio) {
    const goal = goalCenter(TEAMS[p.team].attackDir);
    const d = dist(p.x, p.y, goal.x, goal.y);
    const spread = (rng() - 0.5) * 46;
    const ty = clamp(goal.y + spread, goal.y - GOAL_HALF + 14, goal.y + GOAL_HALF - 14);
    const power = clamp(1.15 - d / 900, 0.45, 1);
    kickBall(p, goal.x, ty, SHOT_SPEED * (0.75 + 0.25 * power), 120 + 90 * power);
    world.shots[p.team] += 1;
    if (audio) audio.kick(power);
  }

  function passBall(p, audio) {
    // Best teammate: ahead of the ball, open, and reachable.
    const goal = goalCenter(TEAMS[p.team].attackDir);
    let best = null; let bestScore = -Infinity;
    for (const q of world.players) {
      if (q.team !== p.team || q === p) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      if (d < 30 || d > 620) continue;
      const ahead = ((q.x - p.x) * TEAMS[p.team].attackDir) / 620;
      let nearestOpp = Infinity;
      for (const o of world.players) {
        if (o.team === p.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(q.x, q.y, o.x, o.y));
      }
      const score = ahead * 2 + Math.min(nearestOpp, 160) / 160 - d / 620;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    if (!best) return false;
    const lead = 0.35;
    const tx = best.x + best.vx * lead;
    const ty = best.y + best.vy * lead;
    const d = dist(p.x, p.y, tx, ty);
    kickBall(p, tx, ty, Math.min(PASS_SPEED, 260 + d * 0.9), 50);
    if (audio) audio.kick(0.45);
    return true;
  }

  function tackle(p, audio) {
    if (p.tackleCd > 0 || p.tackleT > 0) return;
    const ball = world.ball;
    p.tackleT = 0.22;
    p.tackleCd = 1.0;
    const a = angleTo(p.x, p.y, ball.x, ball.y);
    p.lungeX = Math.cos(a); p.lungeY = Math.sin(a);
    const carrier = ball.carrier;
    if (carrier && carrier.team !== p.team && dist(p.x, p.y, carrier.x, carrier.y) < TACKLE_RANGE + 14) {
      // Tackle from behind the carrier's run is a foul some of the time.
      const behind = Math.cos(angleTo(carrier.x, carrier.y, p.x, p.y) - carrier.angle) < -0.7;
      if (behind && rng() < 0.12) {
        world.foulCount += 1;
        setMessage('FOUL! Free kick.', 2000);
        if (audio) audio.whistle();
        awardDeadBall('free', carrier.team, carrier.x, carrier.y);
        return;
      }
      // Clean tackle: the ball pops loose in front of the tackler.
      ball.carrier = null;
      carrier.hasBall = false;
      ball.vx = p.lungeX * 260; ball.vy = p.lungeY * 260;
      ball.vz = 60;
      ball.lastTouch = p.team;
      if (audio) audio.kick(0.5);
    }
  }

  function awardDeadBall(kind, team, x, y) {
    world.phase = PHASE_DEAD;
    world.phaseT = 1.2;
    world.deadBall = { kind, team, x, y };
    world.ball.vx = 0; world.ball.vy = 0; world.ball.vz = 0; world.ball.z = 0;
    world.ball.carrier = null;
  }

  function resumeFromDeadBall() {
    const db = world.deadBall;
    if (!db) { world.phase = PHASE_PLAY; return; }
    // Nearest outfield player of the awarded team takes it.
    let best = null; let bestD = Infinity;
    for (const p of world.players) {
      if (p.team !== db.team || p.role === 'GK') continue;
      const d = dist(p.x, p.y, db.x, db.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) {
      best.x = clamp(db.x - TEAMS[db.team].attackDir * 26, PITCH.x + 20, PITCH.x + PITCH.w - 20);
      best.y = clamp(db.y, PITCH.y + 20, PITCH.y + PITCH.h - 20);
      best.vx = 0; best.vy = 0;
      world.ball.x = db.x; world.ball.y = db.y;
      world.ball.carrier = best; best.hasBall = true;
    }
    world.deadBall = null;
    world.phase = PHASE_PLAY;
  }

  function onGoal(scoringTeam, scorer, audio) {
    // Attribute the goal: the last player to touch the ball if they are on the
    // scoring side, otherwise the scoring player nearest the goal.
    if (!scorer) {
      const last = world.ball.lastTouchPlayer;
      scorer = last && last.team === scoringTeam ? last : null;
      if (!scorer) {
        const goal = goalCenter(TEAMS[scoringTeam].attackDir);
        let bestD = Infinity;
        for (const p of world.players) {
          if (p.team !== scoringTeam) continue;
          const d = dist(p.x, p.y, goal.x, goal.y);
          if (d < bestD) { bestD = d; scorer = p; }
        }
      }
    }
    world.score[scoringTeam] += 1;
    world.scorers.push({ team: scoringTeam, name: scorer ? scorer.name : '—', num: scorer ? scorer.num : 0, minute: matchMinute() });
    world.phase = PHASE_CELEBRATE;
    world.phaseT = 2.8;
    world.celebrate = { scorer, t: 0, team: scoringTeam };
    world.events |= EVENT_GOAL;
    // Confetti over the scoring goal.
    const goal = goalCenter(TEAMS[scoringTeam].attackDir);
    world.confetti = [];
    for (let i = 0; i < 130; i += 1) {
      world.confetti.push({
        x: goal.x + (rng() - 0.5) * 260, y: goal.y + (rng() - 0.5) * 160,
        vx: (rng() - 0.5) * 120, vy: 40 + rng() * 130,
        color: pick(rng, ['#ffd23e', '#ffffff', TEAMS[scoringTeam].jersey, '#ff8a5c']),
        s: 3 + rng() * 4, r: rng() * TAU,
      });
    }
    setMessage(`GOAL! ${TEAMS[scoringTeam].name} ${world.score[0]} - ${world.score[1]}`, 3200);
    if (audio) { audio.goalCheer(); }
  }

  function checkGoalAndBounds(audio) {
    const b = world.ball;
    if (b.carrier) return;
    const cy = PITCH.y + PITCH.h / 2;
    const leftX = PITCH.x;
    const rightX = PITCH.x + PITCH.w;
    // Goals.
    if (b.x < leftX - 4 && Math.abs(b.y - cy) < GOAL_HALF - 2) {
      onGoal(1, null, audio);
      return;
    }
    if (b.x > rightX + 4 && Math.abs(b.y - cy) < GOAL_HALF - 2) {
      onGoal(0, null, audio);
      return;
    }
    // Out of bounds: sidelines first.
    if (b.y < PITCH.y - 2 || b.y > PITCH.y + PITCH.h + 2) {
      const x = clamp(b.x, PITCH.x + 30, PITCH.x + PITCH.w - 30);
      const y = b.y < PITCH.y ? PITCH.y + 6 : PITCH.y + PITCH.h - 6;
      const team = 1 - b.lastTouch;
      setMessage('Throw-in.', 1400);
      awardDeadBall('throw', team, x, y);
      return;
    }
    // Goal line, outside the mouth.
    if (b.x < leftX - 2 || b.x > rightX + 2) {
      const attackingLeft = b.x < leftX;
      const last = b.lastTouch;
      // The team that last touched it attacking that end decides the restart.
      const endAttacker = attackingLeft ? 1 : 0; // team shooting at the left goal is 1
      if (last === endAttacker) {
        // Attacker touched it last: goal kick for the defenders.
        const gx = attackingLeft ? PITCH.x + 150 : PITCH.x + PITCH.w - 150;
        setMessage('Goal kick.', 1400);
        awardDeadBall('goalkick', 1 - last, gx, cy + (rng() - 0.5) * 120);
      } else {
        // Defender touched it last: corner for the attackers.
        const cx = attackingLeft ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
        const cyy = b.y < cy ? PITCH.y + 14 : PITCH.y + PITCH.h - 14;
        setMessage('Corner!', 1400);
        awardDeadBall('corner', endAttacker, cx, cyy);
      }
    }
  }

  function movePlayer(p, tx, ty, dt, sprint) {
    const dx = tx - p.x; const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) {
      p.vx *= Math.max(0, 1 - 6 * dt);
      p.vy *= Math.max(0, 1 - 6 * dt);
      return;
    }
    const max = PLAYER_MAX_SPEED * p.speedMul * (sprint ? PLAYER_SPRINT / PLAYER_MAX_SPEED : 1);
    const ax = (dx / d) * PLAYER_ACCEL;
    const ay = (dy / d) * PLAYER_ACCEL;
    p.vx += ax * dt; p.vy += ay * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > max) { p.vx = (p.vx / sp) * max; p.vy = (p.vy / sp) * max; }
    p.angle = Math.atan2(p.vy, p.vx);
  }

  function stepPlayerPhysics(p, dt) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Players stay on the pitch (a small margin so the keeper can reach the line).
    p.x = clamp(p.x, PITCH.x - 6, PITCH.x + PITCH.w + 6);
    p.y = clamp(p.y, PITCH.y - 6, PITCH.y + PITCH.h + 6);
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 20) p.runPhase += dt * sp * 0.055;
    if (p.kickCd > 0) p.kickCd -= dt;
    if (p.tackleCd > 0) p.tackleCd -= dt;
    if (p.tackleT > 0) {
      p.tackleT -= dt;
      p.vx = p.lungeX * 430; p.vy = p.lungeY * 430;
    }
  }

  /** AI intent for one player: { mx, my, sprint, shoot, pass, tackle }. */
  function aiControl(p, dt) {
    const b = world.ball;
    const myGoal = ownGoalCenter(TEAMS[p.team].attackDir);
    const oppGoal = goalCenter(TEAMS[p.team].attackDir);
    const carrier = b.carrier;
    const out = { mx: 0, my: 0, sprint: false, shoot: false, pass: false, tackle: false };

    if (carrier === p) {
      // With the ball: think every 0.25 s. A keeper who catches it distributes
      // straight away instead of dribbling upfield.
      if (p.role === 'GK') { out.pass = true; return out; }
      p.aiT -= dt;
      if (p.aiT <= 0) {
        p.aiT = 0.25;
        const dGoal = dist(p.x, p.y, oppGoal.x, oppGoal.y);
        let nearestOpp = Infinity;
        for (const o of world.players) {
          if (o.team === p.team) continue;
          nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, o.x, o.y));
        }
        p.aiAction = null;
        if (dGoal < 240 && rng() < 0.3) p.aiAction = 'shoot';
        else if (nearestOpp < 46 && rng() < 0.75) p.aiAction = 'pass';
        else if (dGoal < 150) p.aiAction = 'shoot';
      }
      if (p.aiAction === 'shoot') { out.shoot = true; p.aiAction = null; return out; }
      if (p.aiAction === 'pass') { out.pass = true; p.aiAction = null; return out; }
      // Dribble at goal, steering around the nearest opponent.
      let tx = oppGoal.x; let ty = oppGoal.y + (rng() - 0.5) * 30;
      let nearestOpp = null; let nd = Infinity;
      for (const o of world.players) {
        if (o.team === p.team) continue;
        const d = dist(p.x, p.y, o.x, o.y);
        if (d < nd) { nd = d; nearestOpp = o; }
      }
      if (nearestOpp && nd < 90) {
        const away = angleTo(nearestOpp.x, nearestOpp.y, p.x, p.y);
        tx = p.x + Math.cos(away) * 60 + TEAMS[p.team].attackDir * 80;
        ty = p.y + Math.sin(away) * 60;
      }
      out.mx = tx; out.my = ty;
      out.sprint = dist(p.x, p.y, oppGoal.x, oppGoal.y) > 320;
      return out;
    }

    if (p.role === 'GK') {
      // Track the ball along the goal line; rush out when danger is close.
      const danger = dist(b.x, b.y, myGoal.x, myGoal.y);
      const ballComing = (b.vx * TEAMS[p.team].attackDir < -120) || danger < 170;
      let tx = myGoal.x + TEAMS[p.team].attackDir * 20;
      let ty = clamp(b.y, myGoal.y - 62, myGoal.y + 62);
      if (carrier && carrier.team !== p.team && danger < 150) { tx = b.x; ty = b.y; out.sprint = true; }
      else if (ballComing && danger < 200 && !carrier) { tx = b.x; ty = b.y; out.sprint = true; }
      out.mx = tx; out.my = ty;
      return out;
    }

    // Off the ball.
    if (carrier && carrier.team === p.team) {
      // Teammate has it: push up into space, ahead of the ball.
      const shift = (b.x - (PITCH.x + PITCH.w / 2)) * 0.3 * TEAMS[p.team].attackDir;
      out.mx = clamp(p.homeX + shift + TEAMS[p.team].attackDir * 60, PITCH.x + 24, PITCH.x + PITCH.w - 24);
      out.my = clamp(p.homeY + (b.y - (PITCH.y + PITCH.h / 2)) * 0.25, PITCH.y + 24, PITCH.y + PITCH.h - 24);
      return out;
    }
    if (carrier && carrier.team !== p.team) {
      // Defending: the nearest outfield chases, the rest cover their zone.
      let nearest = null; let nd = Infinity;
      for (const q of world.players) {
        if (q.team !== p.team || q.role === 'GK') continue;
        const d = dist(q.x, q.y, carrier.x, carrier.y);
        if (d < nd) { nd = d; nearest = q; }
      }
      if (nearest === p) {
        out.mx = carrier.x + carrier.vx * 0.15; out.my = carrier.y + carrier.vy * 0.15;
        out.sprint = nd > 60;
        if (nd < 26) out.tackle = true; // lunge only when right on the carrier
        return out;
      }
      const shift = (b.x - (PITCH.x + PITCH.w / 2)) * 0.3 * TEAMS[p.team].attackDir;
      out.mx = clamp(p.homeX + shift, PITCH.x + 24, PITCH.x + PITCH.w - 24);
      out.my = clamp(p.homeY + (b.y - (PITCH.y + PITCH.h / 2)) * 0.25, PITCH.y + 24, PITCH.y + PITCH.h - 24);
      return out;
    }
    // Loose ball: nearest outfield goes for it, the rest hold shape.
    let nearest = null; let nd = Infinity;
    for (const q of world.players) {
      if (q.team !== p.team || q.role === 'GK') continue;
      const d = dist(q.x, q.y, b.x, b.y);
      if (d < nd) { nd = d; nearest = q; }
    }
    if (nearest === p) {
      out.mx = b.x; out.my = b.y; out.sprint = nd > 90;
      return out;
    }
    out.mx = p.homeX; out.my = p.homeY;
    return out;
  }

  function trapBall(audio) {
    const b = world.ball;
    if (b.carrier || Math.hypot(b.vx, b.vy) > 240 || b.z > 26) return;
    let best = null; let bestD = Infinity;
    for (const p of world.players) {
      if (p.kickCd > 0.1) continue;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best && bestD < CONTROL_RANGE) {
      b.carrier = best; best.hasBall = true;
      b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
      b.lastTouch = best.team;
      b.lastTouchPlayer = best;
    }
  }

  /** Goalkeeper saves: a fast ball heading at goal that reaches the keeper is
   * caught (slow) or parried (fast) — but only one roll per approach, when the
   * ball first enters the keeper's reach, so a well-placed shot can beat him. */
  function gkSaves(audio) {
    const b = world.ball;
    if (b.carrier) return;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 200) return;
    for (const gk of world.players) {
      if (gk.role !== 'GK') continue;
      const d = dist(gk.x, gk.y, b.x, b.y);
      const entering = (gk._lastD ?? Infinity) > 34 && d <= 34;
      gk._lastD = d;
      if (!entering) continue;
      const goal = ownGoalCenter(TEAMS[gk.team].attackDir);
      const toGoal = angleTo(b.x, b.y, goal.x, goal.y);
      const velAngle = Math.atan2(b.vy, b.vx);
      if (Math.cos(velAngle - toGoal) < 0.4) continue;
      const saveChance = speed < 430 ? 0.8 : 0.65;
      if (rng() > saveChance) continue; // beaten — the shot goes in
      if (speed < 430) {
        b.carrier = gk; gk.hasBall = true;
        b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
        b.lastTouch = gk.team; b.lastTouchPlayer = gk;
        setMessage('Save!', 1200);
        if (audio) audio.kick(0.3);
      } else {
        const away = angleTo(goal.x, goal.y, b.x, b.y) + (rng() - 0.5) * 1.2;
        b.vx = Math.cos(away) * speed * 0.55;
        b.vy = Math.sin(away) * speed * 0.55;
        b.vz = 90;
        b.lastTouch = gk.team; b.lastTouchPlayer = gk;
        setMessage('Save!', 1200);
        if (audio) audio.kick(0.5);
      }
      break;
    }
  }

  function stepBall(dt, audio) {
    const b = world.ball;
    if (b.carrier) {
      const p = b.carrier;
      const fx = Math.cos(p.angle); const fy = Math.sin(p.angle);
      b.x = p.x + fx * 17;
      b.y = p.y + fy * 17;
      b.z = 0;
      b.spin += dt * 6;
      return;
    }
    const fr = Math.exp(-BALL_FRICTION * dt);
    b.vx *= fr; b.vy *= fr;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > BALL_MAX_SPEED) { b.vx = (b.vx / sp) * BALL_MAX_SPEED; b.vy = (b.vy / sp) * BALL_MAX_SPEED; }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Lift: shots arc, then drop and bounce.
    if (b.z > 0 || b.vz !== 0) {
      b.vz -= 950 * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (Math.abs(b.vz) > 90) { if (audio) audio.bounce(); }
        b.vz = -b.vz * 0.42;
        if (Math.abs(b.vz) < 40) b.vz = 0;
      }
    }
    b.spin += dt * (sp / 24);
  }

  function stepPlay(dt, input, audio) {
    world.clock += dt;
    const b = world.ball;
    const controlledPlayer = world.players[world.controlled];

    for (const p of world.players) {
      const isControlled = p === controlledPlayer && !world.autopilot;
      if (isControlled) {
        const axis = input ? input.moveAxis() : { x: 0, y: 0 };
        const sprint = input ? input.sprint() : false;
        if (axis.x !== 0 || axis.y !== 0) {
          const max = PLAYER_MAX_SPEED * p.speedMul * (sprint ? PLAYER_SPRINT / PLAYER_MAX_SPEED : 1);
          const target = { x: axis.x * max, y: axis.y * max };
          p.vx += (target.x - p.vx) * Math.min(1, 10 * dt);
          p.vy += (target.y - p.vy) * Math.min(1, 10 * dt);
          p.angle = Math.atan2(axis.y, axis.x);
        } else {
          p.vx *= Math.max(0, 1 - 6 * dt);
          p.vy *= Math.max(0, 1 - 6 * dt);
        }
        // Carrier speed is a touch lower so dribbling feels weighty.
        if (b.carrier === p) { p.vx *= 0.94; p.vy *= 0.94; }
        if (input) {
          const actions = input.takeActions(ACTION_SHOOT | ACTION_PASS | ACTION_TACKLE);
          const clicks = input.takeClicks();
          if (actions & ACTION_SHOOT) { // shoot
            if (b.carrier === p) shoot(p, audio);
            else if (b.carrier && b.carrier.team !== p.team) tackle(p, audio);
          }
          if (actions & ACTION_PASS) { // pass
            if (b.carrier === p) passBall(p, audio);
          }
          if (actions & ACTION_TACKLE) { // tackle
            if (!(b.carrier === p)) tackle(p, audio);
          }
          for (const click of clicks) {
            if (b.carrier === p) {
              // Click to shoot at that spot.
              kickBall(p, click.x, click.y, SHOT_SPEED * 0.85, 110);
              world.shots[p.team] += 1;
              if (audio) audio.kick(0.8);
            }
          }
        }
      } else {
        const ctl = aiControl(p, dt);
        if (ctl.shoot && b.carrier === p) shoot(p, audio);
        else if (ctl.pass && b.carrier === p) passBall(p, audio);
        else if (ctl.tackle) tackle(p, audio);
        else movePlayer(p, ctl.mx, ctl.my, dt, ctl.sprint);
      }
      stepPlayerPhysics(p, dt);
    }

    stepBall(dt, audio);
    gkSaves(audio);
    trapBall(audio);
    checkGoalAndBounds(audio);
    updateControlled();

    // End of half.
    if (world.phase === PHASE_PLAY && world.clock >= HALF_SECONDS) {
      if (world.half === 1) {
        world.phase = PHASE_HALFTIME;
        world.phaseT = 4.5;
        world.events |= EVENT_HALFTIME;
        setMessage('HALF-TIME', 4200);
        if (audio) audio.whistle(true);
      } else {
        world.phase = PHASE_FINISHED;
        world.phaseT = 0;
        world.events |= EVENT_FINISH;
        if (audio) { audio.whistle(true); audio.fanfare(); }
      }
    }
  }

  function swapEnds() {
    for (const t of TEAMS) t.attackDir *= -1;
    for (const p of world.players) {
      const spot = formationSpot(TEAMS[p.team], p.idx, TEAMS[p.team].attackDir);
      p.homeX = spot.x; p.homeY = spot.y;
    }
  }

  // ---- public API ----
  world.reset = function reset() {
    world.score = [0, 0];
    world.scorers = [];
    world.shots = [0, 0];
    world.half = 1;
    world.clock = 0;
    world.phase = PHASE_TITLE;
    world.phaseT = 0;
    world.message = ''; world.messageMs = 0;
    world.deadBall = null;
    world.celebrate = null;
    world.confetti = [];
    world.events = 0;
    world.foulCount = 0;
    placeForKickoff(0);
  };

  world.startMatch = function startMatch(audio) {
    world.reset();
    world.kickoffTeam = 0;
    placeForKickoff(0);
    world.phase = PHASE_COUNTDOWN;
    world.phaseT = 3.2;
    world.countdownT = 3.2;
    world.lastBeep = -1;
    if (audio) audio.beep(false);
  };

  world.step = function step(dt, input, audio) {
    if (world.messageMs > 0) world.messageMs -= dt * 1000;
    for (const c of world.confetti) {
      c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 60 * dt; c.r += dt * 3;
    }
    world.confetti = world.confetti.filter((c) => c.y < 720);
    switch (world.phase) {
      case PHASE_TITLE:
        break;
      case PHASE_COUNTDOWN: {
        world.phaseT -= dt;
        world.countdownT = world.phaseT;
        const n = Math.ceil(world.phaseT);
        if (n !== world.lastBeep && n > 0 && audio) { audio.beep(false); world.lastBeep = n; }
        if (world.phaseT <= 0) {
          world.phase = PHASE_PLAY;
          if (audio) { audio.beep(true); audio.whistle(); audio.startCrowd(); }
        }
        break;
      }
      case PHASE_PLAY:
        stepPlay(dt, input, audio);
        break;
      case PHASE_DEAD:
        world.phaseT -= dt;
        // Players drift back to shape during the stoppage.
        for (const p of world.players) {
          if (p.role === 'GK') continue;
          movePlayer(p, p.homeX, p.homeY, dt, false);
          stepPlayerPhysics(p, dt);
        }
        if (world.phaseT <= 0) resumeFromDeadBall();
        break;
      case PHASE_CELEBRATE: {
        world.phaseT -= dt;
        if (world.celebrate) world.celebrate.t += dt;
        const sc = world.celebrate && world.celebrate.scorer;
        if (sc) {
          // The scorer jogs a little victory lap; everyone else watches.
          sc.celebrateT += dt;
          const a = sc.celebrateT * 2.2;
          movePlayer(sc, sc.x + Math.cos(a) * 40, sc.y + Math.sin(a) * 40, dt, false);
          stepPlayerPhysics(sc, dt);
        }
        if (world.phaseT <= 0) {
          world.celebrate = null;
          // The team that conceded kicks off.
          const lastScorer = world.scorers[world.scorers.length - 1];
          const kickTeam = lastScorer ? 1 - lastScorer.team : 0;
          world.kickoffTeam = kickTeam;
          placeForKickoff(kickTeam);
          world.phase = PHASE_DEAD;
          world.phaseT = 1.2;
          world.deadBall = { kind: 'kickoff', team: kickTeam, x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
        }
        break;
      }
      case PHASE_HALFTIME:
        world.phaseT -= dt;
        if (world.phaseT <= 0) {
          swapEnds();
          world.half = 2;
          world.clock = 0;
          world.kickoffTeam = 1;
          placeForKickoff(1);
          world.phase = PHASE_COUNTDOWN;
          world.phaseT = 2.2;
          world.countdownT = 2.2;
          world.lastBeep = -1;
          setMessage('SECOND HALF', 2000);
        }
        break;
      case PHASE_FINISHED:
        if (audio) audio.stopCrowd();
        break;
      default:
        break;
    }
  };

  // Test/staging helpers: force a goal without playing it out.
  world.forceGoal = function forceGoal(team, scorerIdx, audio) {
    const scorer = world.players.find((p) => p.team === team && p.idx === scorerIdx) ?? null;
    onGoal(team, scorer, audio);
  };

  world.reset();
  return world;
}
