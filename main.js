// Minimal ASCII raycaster with HUD (FPS + CPU usage)
const fs = require('fs');
const path = require('path');

const map = [
  '################',
  '#..............#',
  '#...##....##...#',
  '#..............#',
  '#....######....#',
  '#..............#',
  '#...##....##...#',
  '#..............#',
  '################',
];

const MAP_W = map[0].length;
const MAP_H = map.length;

let px = 8; // player x (start near center)
let py = 2.5; // player y (free cell)
let angle = 0;
const FOV = Math.PI / 3;
const TERM_W = 96;
const TERM_H = 32;

let hud = '';
let frames = 0;
let lastCpu = process.cpuUsage();
let lastTs = Date.now();
let lastEvent = '';
const INPUT_LOG_PATH = path.join(__dirname, 'input-log.txt');
const MAX_INPUT_LOG = 100;
let inputLog = [];
let lastLogWrite = 0;
const CLEAR = '\x1b[2J';
const HOME = '\x1b[H';
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const ALT_SCREEN_ON = '\x1b[?1049h';
const ALT_SCREEN_OFF = '\x1b[?1049l';
// Mouse tracking: 1003 = any-motion, 1006 = SGR coords (Alacritty/Windows Terminal).
const MOUSE_ON = '\x1b[?1003h\x1b[?1006h';
const MOUSE_OFF = '\x1b[?1003l\x1b[?1006l';
const MOUSE_SENS = 0.1; // increase for more visible turns
let lastMouseX = null;

function isWall(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= MAP_W || iy >= MAP_H) return true;
  return map[iy][ix] === '#';
}

function castRay(a) {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let dist = 0;
  const maxDist = 20;
  const step = 0.02;
  while (dist < maxDist) {
    const x = px + dx * dist;
    const y = py + dy * dist;
    if (isWall(x, y)) break;
    dist += step;
  }
  return dist;
}

function render() {
  frames += 1;
  const rows = Array.from({ length: TERM_H }, () => Array(TERM_W).fill(' '));
  for (let x = 0; x < TERM_W; x += 1) {
    const rayAngle = angle - FOV / 2 + (x / TERM_W) * FOV;
    const dist = castRay(rayAngle);
    const wallH = Math.min(TERM_H, Math.max(1, Math.floor(TERM_H / dist)));
    const yStart = Math.floor((TERM_H - wallH) / 2);
    for (let y = yStart; y < yStart + wallH; y += 1) {
      let shade = '.';
      if (dist < 1.5) shade = '#';
      else if (dist < 3) shade = 'X';
      else if (dist < 5) shade = '=';
      rows[y][x] = shade;
    }
  }
  // Build frame buffer in memory to reduce flicker.
  const mmH = Math.min(MAP_H, TERM_H - 1);
  const mmW = Math.min(MAP_W, TERM_W);
  for (let my = 0; my < mmH; my += 1) {
    for (let mx = 0; mx < mmW; mx += 1) {
      let ch = map[my][mx] === '#' ? '#' : '.';
      if (Math.floor(py) === my && Math.floor(px) === mx) ch = '@';
      rows[my][mx] = ch;
    }
  }

  // Heading indicator on minimap
  const dirCh = (() => {
    const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    if (a < Math.PI / 4 || a >= 7 * Math.PI / 4) return '>';
    if (a < 3 * Math.PI / 4) return 'v';
    if (a < 5 * Math.PI / 4) return '<';
    return '^';
  })();
  if (Math.floor(py) >= 0 && Math.floor(py) < mmH && Math.floor(px) >= 0 && Math.floor(px) < mmW) {
    rows[Math.floor(py)][Math.floor(px)] = dirCh;
  }

  const frame = rows.map(r => r.join('')).join('\n');
  const hudLine = hud ? `${hud}\n` : '';
  // HOME + clear to end ensures старий текст не мерехтить, альт-буфер ізольований.
  process.stdout.write(HOME + '\x1b[J' + hudLine + frame);
}

function updateHud() {
  const now = Date.now();
  const dt = now - lastTs;
  const cpuDelta = process.cpuUsage(lastCpu);
  const cpuMs = (cpuDelta.user + cpuDelta.system) / 1000;
  const fps = (frames * 1000) / dt;
  const cpuPct = (cpuMs / dt) * 100;
  const yawDeg = ((angle * 180 / Math.PI) % 360 + 360) % 360;
  hud = `FPS: ${fps.toFixed(1)} | CPU: ${cpuPct.toFixed(1)}% | cpuTime ${cpuMs.toFixed(2)}ms/${dt}ms | yaw ${yawDeg.toFixed(1)}° | evt ${lastEvent}`;
  frames = 0;
  lastTs = now;
  lastCpu = process.cpuUsage();
}

function tryMove(step) {
  const nx = px + Math.cos(angle) * step;
  const ny = py + Math.sin(angle) * step;
  if (!isWall(nx, py)) px = nx;
  if (!isWall(px, ny)) py = ny;
}

function recordEvent(text, buf) {
  const bytes = buf ? ` | bytes ${Array.from(buf).join(' ')}` : '';
  inputLog.push(`${new Date().toISOString()} ${text}${bytes}`);
  if (inputLog.length > MAX_INPUT_LOG) inputLog = inputLog.slice(-MAX_INPUT_LOG);
  const now = Date.now();
  if (now - lastLogWrite > 200) {
    lastLogWrite = now;
    fs.writeFileSync(INPUT_LOG_PATH, inputLog.join('\n'));
  }
}

function handleInput(buf) {
  const str = buf.toString('utf8');
  // Debug: log raw input to stderr with ESC visible.
  fs.writeSync(2, str.replace(/\x1b/g, '<ESC>') + '\n');
  lastEvent = str.replace(/\x1b/g, '<ESC>').trim();
  recordEvent(lastEvent || '(empty)', buf);
  // Try mouse first (xterm SGR: \x1b[<btn;x;yM/m)
  if (parseMouse(str)) return;

  const key = str;
  if (key === '\u0003') {
    process.stdout.write('\nBye!\n');
    process.exit();
  }
  if (key === 'a') angle -= 0.1;
  if (key === 'd') angle += 0.1;
  if (key === 'w') tryMove(0.1);
  if (key === 's') tryMove(-0.1);
}

function parseMouse(str) {
  let handled = false;
  // SGR format: ESC [ < btn ; x ; y (M/m)
  const re = /\x1b\[<(\d+);(\d+);(\d+)([mM])/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    const x = parseInt(m[2], 10);
    // const y = parseInt(m[3], 10); // not used for now
    if (lastMouseX !== null) {
      const dx = x - lastMouseX;
      angle += dx * MOUSE_SENS;
    }
    lastMouseX = x;
    handled = true;
  }
  // Legacy X10 format: ESC [ M Cb Cx Cy (rare, but cheap to support)
  const reLegacy = /\x1b\[M(.)(.)(.)/g;
  while ((m = reLegacy.exec(str)) !== null) {
    const x = m[2].charCodeAt(0) - 32;
    if (lastMouseX !== null) {
      const dx = x - lastMouseX;
      angle += dx * MOUSE_SENS;
    }
    lastMouseX = x;
    handled = true;
  }
  return handled;
}

function setupInput() {
  if (process.stdin.isTTY) {
    process.stdin.setEncoding('utf8');
    process.stdin.setRawMode(true);
    process.stdout.write(MOUSE_ON);
  }
  process.stdin.resume();
  process.stdin.on('data', handleInput);
}

function main() {
  process.stdout.write(ALT_SCREEN_ON + CLEAR + HIDE_CURSOR);
  setupInput();
  setInterval(render, 1000 / 60);
  setInterval(updateHud, 500);
}

function cleanExit() {
  process.stdout.write(MOUSE_OFF + SHOW_CURSOR + ALT_SCREEN_OFF + '\n');
  process.exit();
}

process.on('SIGINT', cleanExit);
process.on('exit', () => process.stdout.write(MOUSE_OFF + SHOW_CURSOR + ALT_SCREEN_OFF));

main();
