// Tunables for Striker Showdown. All distances are canvas pixels (1280x720), all
// speeds pixels per second, all times seconds unless noted.
export const STEP = 1 / 60;
export const BEST_KEY = 'striker-showdown-best';

// The pitch: a full-pitch view, stands around the edges, scoreboard strip on top.
export const PITCH = { x: 64, y: 96, w: 1152, h: 560 };
export const GOAL_HALF = 78; // half the goal-mouth height
export const GOAL_DEPTH = 26;
export const HALF_SECONDS = 90;
export const PLAYER_R = 15;
export const BALL_R = 7;

// Physics
export const PLAYER_ACCEL = 1500;
export const PLAYER_MAX_SPEED = 235;
export const PLAYER_SPRINT = 305;
export const PLAYER_FRICTION = 0.86; // per-second velocity retention while coasting
export const BALL_FRICTION = 0.62; // rolling friction (per second, exponential)
export const BALL_MAX_SPEED = 900;
export const PASS_SPEED = 430;
export const SHOT_SPEED = 720;
export const TACKLE_RANGE = 34;
export const CONTROL_RANGE = 26; // ball sticks to a dribbling player within this
export const STEAL_RANGE = 22;

export const TEAMS = [
  {
    id: 0, name: 'AZURE', full: 'Azure Strikers', short: 'AZR',
    jersey: '#1e7ae8', shorts: '#0d3f8f', socks: '#ffffff', trim: '#9cc8ff',
    attackDir: 1, // attacks the right-hand goal
    players: [
      { role: 'GK', num: 1, name: 'Marsh', speed: 1.0 },
      { role: 'DF', num: 2, name: 'Cole', speed: 0.97 },
      { role: 'DF', num: 3, name: 'Vega', speed: 0.97 },
      { role: 'MF', num: 4, name: 'Reyes', speed: 1.0 },
      { role: 'FW', num: 9, name: 'Kane', speed: 1.04 },
    ],
  },
  {
    id: 1, name: 'CRIMSON', full: 'Crimson Rovers', short: 'CRM',
    jersey: '#d92626', shorts: '#5c0d0d', socks: '#ffd23e', trim: '#ffb3b3',
    attackDir: -1, // attacks the left-hand goal
    players: [
      { role: 'GK', num: 1, name: 'Holt', speed: 1.0 },
      { role: 'DF', num: 2, name: 'Barnes', speed: 0.95 },
      { role: 'DF', num: 3, name: 'Okafor', speed: 0.95 },
      { role: 'MF', num: 4, name: 'Silva', speed: 0.99 },
      { role: 'FW', num: 10, name: 'Diaz', speed: 1.05 },
    ],
  },
];

// Home formation spots, as fractions of the pitch (x from own goal to opponent
// goal, y from top touchline to bottom). Away is the mirror image.
export const FORMATION = [
  { x: 0.06, y: 0.50 }, // GK
  { x: 0.30, y: 0.24 }, // DF
  { x: 0.30, y: 0.76 }, // DF
  { x: 0.55, y: 0.50 }, // MF
  { x: 0.74, y: 0.50 }, // FW
];

// Crowd colours for the stands (seeded, drawn as dots).
export const CROWD_COLORS = ['#f2f2f2', '#ffd23e', '#ff8a5c', '#7ec8ff', '#c9a7ff', '#8dff9e', '#ff6b81', '#3a3a3a'];
