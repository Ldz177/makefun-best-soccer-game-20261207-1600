// Keyboard + mouse input. Actions are edge-triggered bits consumed once per frame
// by the main loop; movement is a live axis read every step.
export const ACTION_CONFIRM = 1 << 0;
export const ACTION_SHOOT = 1 << 1;
export const ACTION_PASS = 1 << 2;
export const ACTION_TACKLE = 1 << 3;
export const ACTION_PAUSE = 1 << 4;
export const ACTION_RESTART = 1 << 5;
export const ACTION_MUTE = 1 << 6;

const KEY_ACTIONS = {
  Enter: ACTION_CONFIRM, Space: ACTION_SHOOT,
  KeyJ: ACTION_PASS, KeyX: ACTION_PASS, KeyK: ACTION_PASS,
  KeyL: ACTION_TACKLE, ShiftLeft: ACTION_TACKLE, ShiftRight: ACTION_TACKLE,
  KeyP: ACTION_PAUSE, Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART, KeyM: ACTION_MUTE,
};

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  const clicks = [];
  let mouse = { x: 0, y: 0 };

  function onKeyDown(e) {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    const a = KEY_ACTIONS[e.code];
    if (a !== undefined) actions |= a;
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function onMouseMove(e) {
    const r = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function onMouseDown(e) {
    onMouseMove(e);
    clicks.push({ x: mouse.x, y: mouse.y });
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  // Movement axis: WASD or arrows, normalised.
  function moveAxis() {
    let x = 0; let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x, y };
  }

  return {
    moveAxis,
    sprint() { return keys.has('ShiftLeft') || keys.has('ShiftRight'); },
    /**
     * Take and clear only the action bits in `mask` (default: all). The main
     * loop takes the menu bits (confirm/pause/restart/mute) and the world
     * takes the play bits (shoot/pass/tackle) — neither may eat the other's.
     */
    takeActions(mask = 0xFF) { const a = actions & mask; actions &= ~mask; return a; },
    takeClicks() { return clicks.splice(0, clicks.length); },
    mousePos() { return mouse; },
    /** Test/autopilot helper: pretend keys are held. */
    setKeys(codes, held) {
      for (const c of codes) { if (held) keys.add(c); else keys.delete(c); }
    },
  };
}
