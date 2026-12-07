// Canvas painting: the stadium, the pitch, the players, the ball, the HUD and
// the title / pause / full-time screens. Everything is drawn from world state,
// so a staged world paints exactly what a real match looks like.
import { BALL_R, GOAL_DEPTH, GOAL_HALF, PITCH, PLAYER_R, TEAMS } from './config.js';

export const TITLE_START_BUTTON = { x: 490, y: 528, w: 300, h: 64 };
export const RESULTS_RESTART_BUTTON = { x: 490, y: 588, w: 300, h: 56 };

const TAU = Math.PI * 2;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
// Deterministic 2D hash in [0,1): same seed, same pitch texture.
function hash2(ix, iy) {
  let h = (ix * 374761393 + iy * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawStands(world) {
    ctx.fillStyle = '#0d2b18';
    ctx.fillRect(0, 0, 1280, 720);
    // Running track ring around the pitch.
    ctx.fillStyle = '#b3541e';
    ctx.fillRect(PITCH.x - 34, PITCH.y - 34, PITCH.w + 68, PITCH.h + 68);
    ctx.fillStyle = '#8f3d14';
    ctx.fillRect(PITCH.x - 26, PITCH.y - 26, PITCH.w + 52, PITCH.h + 52);
    // Seating rows: faint bands so the stands read as tiers.
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 3; i += 1) {
      ctx.fillRect(0, 14 + i * 16, 1280, 2);
      ctx.fillRect(0, 674 + i * 16, 1280, 2);
      ctx.fillRect(14 + i * 16, 60, 2, 600);
      ctx.fillRect(1238 + i * 16, 60, 2, 600);
    }
    // Crowd: each spectator is a tiny person — coloured shirt, head above it.
    for (const d of world.crowd) {
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = ((d.x * 7 + d.y * 13) % 3 === 0) ? '#e8b98a' : '#f2c89b';
      ctx.beginPath();
      ctx.arc(d.x, d.y - d.r * 0.95, Math.max(1.2, d.r * 0.45), 0, TAU);
      ctx.fill();
    }
    // Floodlight glows in the corners.
    ctx.fillStyle = 'rgba(255, 250, 200, 0.10)';
    for (const [x, y] of [[40, 40], [1240, 40], [40, 680], [1240, 680]]) {
      ctx.beginPath(); ctx.arc(x, y, 90, 0, TAU); ctx.fill();
    }
  }

  function drawPitch() {
    const { x, y, w, h } = PITCH;
    // Mow stripes.
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
      ctx.fillRect(x + (w / 12) * i, y, w / 12 + 1, h);
    }
    // Grass blade speckles: faint light/dark flecks, deterministic per cell.
    for (let gy = 0; gy < 28; gy += 1) {
      for (let gx = 0; gx < 48; gx += 1) {
        const h1 = hash2(gx, gy);
        if (h1 < 0.45) continue;
        ctx.fillStyle = h1 > 0.72 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(x + gx * (w / 48) + hash2(gy, gx) * 8, y + gy * (h / 28) + hash2(gx + 99, gy) * 8, 2, 2);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, 74, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 4, 0, TAU); ctx.fill();
    // Penalty and goal areas, both ends.
    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + w;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(gx, gx + dir * 190), y + h / 2 - 150, 190, 300);
      ctx.strokeRect(Math.min(gx, gx + dir * 84), y + h / 2 - 84, 84, 168);
      ctx.beginPath();
      ctx.arc(gx + dir * 132, y + h / 2, 4, 0, TAU);
      ctx.fill();
      // Penalty arc.
      ctx.beginPath();
      ctx.arc(gx + dir * 132, y + h / 2, 74, side === 0 ? -Math.PI / 3.2 : Math.PI - Math.PI / 3.2, side === 0 ? Math.PI / 3.2 : Math.PI + Math.PI / 3.2);
      ctx.stroke();
      // Corner arcs.
      for (const cy of [y, y + h]) {
        ctx.beginPath();
        ctx.arc(gx, cy, 14, side === 0 ? (cy === y ? 0 : -Math.PI / 2) : (cy === y ? Math.PI / 2 : Math.PI), side === 0 ? (cy === y ? Math.PI / 2 : 0) : (cy === y ? Math.PI : Math.PI * 1.5));
        ctx.stroke();
      }
    }
  }

  function drawGoals() {
    const { x, y, w, h } = PITCH;
    const cy = y + h / 2;
    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + w;
      const out = side === 0 ? -GOAL_DEPTH : GOAL_DEPTH;
      // Net: shaded mesh box behind the line, darker at the back for depth.
      const nx0 = Math.min(gx, gx + out); const nx1 = Math.max(gx, gx + out);
      const netGrad = ctx.createLinearGradient(nx0, 0, nx1, 0);
      netGrad.addColorStop(0, 'rgba(255,255,255,0.26)');
      netGrad.addColorStop(1, 'rgba(255,255,255,0.06)');
      ctx.fillStyle = netGrad;
      ctx.fillRect(nx0, cy - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i += 1) {
        const nx = gx + (out * i) / 4;
        ctx.beginPath(); ctx.moveTo(nx, cy - GOAL_HALF); ctx.lineTo(nx, cy + GOAL_HALF); ctx.stroke();
      }
      for (let i = 0; i <= 6; i += 1) {
        const ny = cy - GOAL_HALF + (GOAL_HALF * 2 * i) / 6;
        ctx.beginPath(); ctx.moveTo(nx0, ny); ctx.lineTo(nx1, ny); ctx.stroke();
      }
      // Diagonal mesh so the net reads as a box, not a flat sheet.
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i <= 4; i += 1) {
        const dx0 = nx0 + (GOAL_DEPTH * i) / 4;
        ctx.beginPath(); ctx.moveTo(dx0, cy - GOAL_HALF); ctx.lineTo(nx0 + (GOAL_DEPTH * (i + 1)) / 4, cy + GOAL_HALF); ctx.stroke();
      }
      // Posts and crossbar: white with a soft drop shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(gx - 1, cy - GOAL_HALF - 1, 7, 7);
      ctx.fillRect(gx - 1, cy + GOAL_HALF - 1, 7, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx - 3, cy - GOAL_HALF - 3, 7, 7);
      ctx.fillRect(gx - 3, cy + GOAL_HALF - 3, 7, 7);
      ctx.fillRect(gx - 2, cy - GOAL_HALF, 5, GOAL_HALF * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(gx + 3, cy - GOAL_HALF, 1, GOAL_HALF * 2);
    }
  }

  function drawPlayer(p, world, isControlled) {
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 11, 15, 6, 0, 0, TAU); ctx.fill();
    const moving = Math.hypot(p.vx, p.vy) > 30;
    const legSwing = moving ? Math.sin(p.runPhase) * 7 : 0;
    const px = Math.cos(p.angle); const py = Math.sin(p.angle);
    const nx = -py; const ny = px;
    // Legs.
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - nx * 4, p.y - ny * 4);
    ctx.lineTo(p.x - nx * 4 + px * legSwing, p.y - ny * 4 + py * legSwing + 9);
    ctx.moveTo(p.x + nx * 4, p.y + ny * 4);
    ctx.lineTo(p.x + nx * 4 - px * legSwing, p.y + ny * 4 - py * legSwing + 9);
    ctx.stroke();
    // Body: jersey circle with trim ring.
    ctx.fillStyle = team.jersey;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, TAU); ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R - 1, 0, TAU); ctx.stroke();
    // Head.
    ctx.fillStyle = '#f2c89b';
    ctx.beginPath(); ctx.arc(p.x + px * 2, p.y + py * 2 - 2, 6.5, 0, TAU); ctx.fill();
    // Number: bigger, dark outline first so it reads on any jersey.
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(String(p.num), p.x, p.y + 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(p.num), p.x, p.y + 1);
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + px * (PLAYER_R + 2), p.y + py * (PLAYER_R + 2));
    ctx.lineTo(p.x + px * (PLAYER_R + 9), p.y + py * (PLAYER_R + 9));
    ctx.stroke();
    // Controlled ring + name.
    if (isControlled) {
      const pulse = 3 + Math.sin(Date.now() / 180) * 1.2;
      const rOuter = PLAYER_R + 8 + pulse * 0.3;
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, rOuter, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 5, 0, TAU); ctx.stroke();
      // Down-pointing marker above the controlled player.
      ctx.fillStyle = '#ffd23e';
      const my = p.y - PLAYER_R - 30;
      ctx.beginPath();
      ctx.moveTo(p.x - 6, my - 5); ctx.lineTo(p.x + 6, my - 5); ctx.lineTo(p.x, my + 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const label = `${p.name}  #${p.num}`;
      ctx.font = 'bold 12px sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillRect(p.x - tw / 2 - 5, p.y - PLAYER_R - 26, tw + 10, 17);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, p.x, p.y - PLAYER_R - 17);
    }
  }

  function drawBall(b) {
    const speed = Math.hypot(b.vx, b.vy);
    // Speed trail on fast balls.
    if (speed > 300) {
      const ux = b.vx / speed; const uy = b.vy / speed;
      for (let i = 1; i <= 3; i += 1) {
        ctx.fillStyle = `rgba(255,255,255,${0.22 - i * 0.06})`;
        ctx.beginPath();
        ctx.arc(b.x - ux * i * 9, b.y - uy * i * 9 - b.z * 0.55, BALL_R - i * 1.6, 0, TAU);
        ctx.fill();
      }
    }
    // Shadow stays on the ground while the ball lifts: smaller and fainter
    // the higher the ball goes, so height reads at a glance.
    const lift = clamp(b.z / 160, 0, 0.6);
    ctx.fillStyle = `rgba(0,0,0,${(0.32 - lift * 0.18).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(b.x, b.y + 6, 9 - lift * 4, 4 - lift * 1.5, 0, 0, TAU); ctx.fill();
    const bx = b.x; const by = b.y - b.z * 0.55;
    const grad = ctx.createRadialGradient(bx - 2.5, by - 3, 1, bx, by, BALL_R + 1);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.7, '#f2f2f2');
    grad.addColorStop(1, '#c9c9c9');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(bx, by, BALL_R, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(bx, by, BALL_R, 0, TAU); ctx.stroke();
    // Rotating pentagon patches: one in the middle, three around the edge.
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = b.spin + (i * TAU) / 5 - Math.PI / 2;
      const px2 = bx + Math.cos(a) * 2.6; const py2 = by + Math.sin(a) * 2.6;
      if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 3; i += 1) {
      const a = b.spin * 1.3 + (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * 4.6, by + Math.sin(a) * 4.6, 1.4, 0, TAU);
      ctx.fill();
    }
  }

  function drawScoreboard(world) {
    const t0 = TEAMS[0]; const t1 = TEAMS[1];
    ctx.fillStyle = 'rgba(6,24,14,0.92)';
    ctx.fillRect(330, 10, 620, 52);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(330, 10, 620, 52);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = t0.jersey;
    ctx.fillText(t0.name, 430, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`${world.score[0]}  -  ${world.score[1]}`, 640, 37);
    ctx.fillStyle = t1.jersey;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(t1.name, 850, 36);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 18px sans-serif';
    // Clock + half sit under the score, inside the bar's lower half.
    ctx.fillStyle = '#cfe8d8';
    ctx.font = '14px sans-serif';
    const halfLabel = world.phase === 'finished' ? 'FULL-TIME' : world.half === 1 ? '1ST HALF' : '2ND HALF';
    ctx.fillText(`${fmtClock(world.clock)}   ${halfLabel}`, 640, 52);
    ctx.textAlign = 'center';
  }

  function drawBanner(text, sub, color) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 250, 1280, 130);
    if (text.startsWith('GOAL')) {
      const glow = ctx.createRadialGradient(640, 315, 20, 640, 315, 520);
      glow.addColorStop(0, 'rgba(255,210,62,0.22)');
      glow.addColorStop(1, 'rgba(255,210,62,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 250, 1280, 130);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || '#ffd23e';
    ctx.font = text.startsWith('GOAL') ? 'bold 76px sans-serif' : 'bold 64px sans-serif';
    ctx.fillText(text, 640, 300);
    if (sub) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '22px sans-serif';
      ctx.fillText(sub, 640, 352);
    }
  }

  function drawConfetti(world) {
    for (const c of world.confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.r);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2);
      ctx.restore();
    }
  }

  function drawTitle(world) {
    ctx.fillStyle = 'rgba(4,18,10,0.72)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('STRIKER SHOWDOWN', 640, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = '28px sans-serif';
    ctx.fillText('Azure Strikers  vs  Crimson Rovers  ·  5-a-side  ·  two 90-second halves', 640, 252);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#cfe8d8';
    ctx.fillText('Move: WASD or Arrow keys  ·  Shoot: SPACE (or click where to shoot)', 640, 330);
    ctx.fillText('Pass: J / X / K  ·  Tackle: L or SHIFT  ·  Sprint: hold SHIFT while moving', 640, 362);
    ctx.fillText('Pause: P  ·  Restart: R  ·  Mute: M  ·  First to the final whistle wins', 640, 394);
    ctx.fillText('You are AZURE, attacking the right-hand goal first.', 640, 426);
    // Start button.
    const b = TITLE_START_BUTTON;
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#1a2b1f';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('KICK OFF', b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.fillStyle = '#9db8a8';
    ctx.font = '15px sans-serif';
    ctx.fillText('or press ENTER', 640, b.y + b.h + 28);
  }

  function drawFinished(world) {
    ctx.fillStyle = 'rgba(4,18,10,0.78)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const winner = world.score[0] > world.score[1] ? 0 : world.score[1] > world.score[0] ? 1 : -1;
    const title = winner === -1 ? 'DRAW!' : winner === 0 ? 'AZURE WIN!' : 'CRIMSON WIN!';
    ctx.fillStyle = '#9db8a8';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('F U L L - T I M E', 640, 92);
    ctx.fillStyle = winner === 0 ? '#ffd23e' : winner === 1 ? '#ff8a5c' : '#ffffff';
    ctx.font = 'bold 72px sans-serif';
    ctx.fillText(title, 640, 150);
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(540, 184, 200, 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(`AZURE ${world.score[0]}  -  ${world.score[1]} CRIMSON`, 640, 238);
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#cfe8d8';
    if (world.scorers.length === 0) {
      ctx.fillText('No goals — a goalless stalemate.', 640, 300);
    } else {
      ctx.fillText('Goals', 640, 292);
      ctx.font = '19px sans-serif';
      world.scorers.forEach((s, i) => {
        ctx.fillStyle = TEAMS[s.team].jersey;
        ctx.fillText(`${s.minute}'  ${s.name} (#${s.num}) — ${TEAMS[s.team].name}`, 640, 326 + i * 28);
      });
    }
    ctx.fillStyle = '#9db8a8';
    ctx.font = '17px sans-serif';
    ctx.fillText(`Shots ${world.shots[0]} - ${world.shots[1]}   ·   Fouls ${world.foulCount}`, 640, 340 + world.scorers.length * 28 + 20);
    const b = RESULTS_RESTART_BUTTON;
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#1a2b1f';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('PLAY AGAIN', b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.fillStyle = '#9db8a8';
    ctx.font = '15px sans-serif';
    ctx.fillText('or press ENTER', 640, b.y + b.h + 26);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4,18,10,0.6)';
    ctx.fillRect(0, 0, 1280, 720);
    drawBanner('PAUSED', 'Press P or ENTER to resume  ·  R to restart', '#ffffff');
  }

  function drawCountdown(world) {
    const n = Math.max(1, Math.ceil(world.countdownT));
    ctx.fillStyle = 'rgba(4,18,10,0.45)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 140px sans-serif';
    ctx.fillText(String(n), 640, 330);
    ctx.fillStyle = '#ffffff';
    ctx.font = '26px sans-serif';
    ctx.fillText(world.half === 2 ? 'Second half — get ready' : 'Kick-off — get ready', 640, 450);
  }

  function drawHints() {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(64, 668, 1152, 40);
    ctx.fillStyle = '#cfe8d8';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WASD / Arrows move  ·  SPACE shoot  ·  J pass  ·  L / SHIFT tackle  ·  P pause  ·  M mute', 640, 688);
  }

  function draw(world, opts) {
    const screen = opts.screen;
    drawStands(world);
    drawPitch();
    drawGoals();
    // Players: goalkeepers first so outfielders draw over them near the line.
    const ordered = [...world.players].sort((a, b) => (a.role === 'GK' ? -1 : 0) - (b.role === 'GK' ? -1 : 0));
    for (const p of ordered) drawPlayer(p, world, screen !== 'title' && p.team === 0 && p.idx === world.controlled);
    drawBall(world.ball);
    drawConfetti(world);
    drawScoreboard(world);
    if (screen !== 'title' && screen !== 'finished') drawHints();
    if (world.messageMs > 0 && world.message && screen !== 'title') {
      const big = world.message.startsWith('GOAL') || world.message === 'HALF-TIME';
      if (big) {
        let sub = null;
        if (world.message.startsWith('GOAL') && world.celebrate && world.celebrate.scorer) {
          const sc = world.celebrate.scorer;
          sub = `${sc.name}  #${sc.num}  —  ${TEAMS[sc.team].name}`;
        }
        drawBanner(world.message, sub, '#ffd23e');
      }
      else {
        ctx.font = 'bold 22px sans-serif';
        const w2 = ctx.measureText(world.message).width;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(640 - w2 / 2 - 16, 78, w2 + 32, 34);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(world.message, 640, 96);
      }
    }
    if (screen === 'title') drawTitle(world);
    else if (screen === 'countdown') drawCountdown(world);
    else if (screen === 'paused') drawPaused();
    else if (screen === 'finished') drawFinished(world);
    else if (screen === 'halftime') drawBanner('HALF-TIME', `AZURE ${world.score[0]} - ${world.score[1]} CRIMSON — ends swap`, '#ffffff');
  }

  return { draw };
}
