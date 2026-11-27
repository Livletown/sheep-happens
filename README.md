# Sheep Happens

A tiny 2D physics destruction sandbox for phone browsers (landscape). Blow things up, set them
on fire, grow mushrooms on them, dissolve them, freeze them, zap them. No goals, no deaths
(yours), no menus beyond a pause panel.

- **Left thumb**: floating joystick (run). **Bottom-right**: jump.
- **Right side**: use the selected tool: drag-and-release to throw (bomb, potions), tap to swing
  the sledgehammer, touch-drag-release to grab and fling with telekinesis.
- **Top bar**: tools, potion selector (fire, fungus, acid, water, frost, lightning), pause.

Desktop: arrow keys / A-D to run, Space / W to jump, mouse for the tool.

## Develop

```
npm ci
npx playwright install chromium firefox
npm run build          # dist/index.html (single file, JS inlined) + manifest + sw.js + icons
node serve.mjs         # http://localhost:4173
npm test               # typecheck + unit + build + browser tests (Chromium + Firefox)
npm run test:soak      # 3 seeds x 10 simulated minutes of chaos (headless)
npm run test:perf      # 60 s heavy chaos with CPU throttling x4 (Chromium, Windows GPU flags)
```

URL parameters: `?seed=123` fixes the world seed; `?manual=1` freezes the simulation for tests.

See [REPORT.md](REPORT.md) for what was built, test results and measured performance.
