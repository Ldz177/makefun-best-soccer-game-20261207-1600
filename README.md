[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Ldz177/makefun-best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Ldz177/makefun-best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Striker Showdown — make.fun bounty entry

Build the best soccer game, 8 December 2026.
Bounty: https://make.fun/bounty/best-soccer-game-20261207-1600

## The game

A top-down 5-a-side football match that plays offline in a desktop browser
from static files — no network, no build step. You control the Azure Strikers
against the AI Crimson Rovers over two 90-second halves.

- **Playing:** WASD or Arrow keys move the nearest player to the ball (the
  ringed player is yours; control switches automatically). SPACE shoots at
  goal, J / X / K passes to the best-placed teammate, L or SHIFT tackles,
  hold SHIFT to sprint, click anywhere to shoot at that spot. P pauses,
  R restarts, M mutes.
- **The match:** countdown kick-off, live scoreboard with clock and half,
  goals with confetti and a crowd roar, kick-offs after every goal, throw-ins,
  corners, goal kicks and free kicks after a foul from behind. Half-time
  swaps ends; full-time shows the final score, every scorer with their
  minute, shots and fouls — then play again.
- **The AI:** the ball carrier dribbles at goal, passes when pressed and
  shoots in range; teammates push into space, the nearest defender chases
  and tackles, and the keeper tracks the ball along his line, rushes out on
  danger and distributes after a catch.
- **The stadium:** mow-striped pitch with penalty boxes, centre circle and
  corner arcs, netted goals, a 900-strong seeded crowd, floodlights, player
  shadows, running-leg animation and a lifting, spinning ball.
- **Sound:** everything is synthesised with WebAudio — whistle, kick thump,
  countdown beeps, goal cheer with air horns, a full-time fanfare and a low
  crowd bed. No audio files.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

or open `game/index.html` in a desktop browser (served over HTTP is the
reliable route for ES modules).

## Shots

`screenshots/` holds 4 frames rendered by the game's own code
(`game/src/shots.js` drives the real rules forward with an autopilot, so each
frame is what a real match looks like): the title over the teams lined up,
mid-match play in midfield, a goal with confetti over the net, and the
full-time screen.

## Layout

| Path | What it is |
|---|---|
| `main.ts` | Node 22 entry: copies `game/` + `screenshots/` to `/output` and writes `dossier.json` |
| `vendor/makefun-game.ts` | The kit's library, copied unchanged |
| `game/index.html` | The page; loads `src/main.js` as a module |
| `game/src/config.js` | Tunables: pitch, physics, teams, formations |
| `game/src/world.js` | Match state: physics, AI, goals, restarts, clock |
| `game/src/render.js` | Canvas painting: stadium, pitch, players, HUD, screens |
| `game/src/input.js` | Keyboard and mouse |
| `game/src/audio.js` | Synthesised WebAudio sounds |
| `game/src/shots.js` | Staged screenshot scenes (real gameplay, autopilot) |
| `game/src/main.js` | Boot, game loop, `?shot=` screenshot mode |
| `game/src/random.js` | Seeded RNG for crowd, decorations and AI jitter |
| `screenshots/` | 4 real renders of the game |
| `shots.json` | The 4 screenshot scenes and their seeds |

Everything in the game — the name, the teams, the art, the sounds — is
original, made for this bounty.
