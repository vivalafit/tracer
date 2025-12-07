# Terminal Raycaster Demo

Small Node.js ASCII raycaster (WASD to move/turn, HUD with FPS and CPU).

## How to run
- Ensure Node 16+ is available (`node -v`).
- From the repo root: `cd terminal-raycaster`
- Start: `node main.js`
- Controls: `W/S` move forward/back, `A/D` rotate, `Ctrl+C` to quit.

## What it shows
- Рендерить простий 2.5D лабіринт ~60 FPS в терміналі.
- HUD раз на 0.5 с: `FPS`, приблизний CPU% одного ядра, час CPU за інтервал.
- Мінімеп зверху: `@` — гравець, `#` — стіни, `.` — прохід.

## Tuning
- `TERM_W`, `TERM_H` у `main.js` — роздільна здатність (більше = важче).
- `map` на початку `main.js` задає карту (`#` — стіни, `.` — порожнеча).
- `px`, `py` — стартова позиція (координати в клітинках).
- Розмір кроку променя та `FOV` можна змінити у `castRay` / константі `FOV` для балансу швидкість/якість.
