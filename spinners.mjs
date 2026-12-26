// Tool-loading indicator animations: the default weaving orb plus all 18
// braille animations adapted from unicode-animations (MIT, Gunnar Gray).

const BRAILLE_DOT_MAP = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80]
];

function makeGrid(rows, cols) {
  return Array.from({length: rows}, () => Array(cols).fill(false));
}

function gridToBraille(grid) {
  const rows = grid.length;
  const cols = grid[0] ? grid[0].length : 0;
  const chars = Math.ceil(cols / 2);
  let result = '';
  for (let c = 0; c < chars; c++) {
    let code = 0x2800;
    for (let r = 0; r < 4 && r < rows; r++) {
      for (let d = 0; d < 2; d++) {
        const col = c * 2 + d;
        if (col < cols && grid[r]?.[col]) code |= BRAILLE_DOT_MAP[r][d];
      }
    }
    result += String.fromCodePoint(code);
  }
  return result;
}

function genScan() {
  const W = 8, H = 4, frames = [];
  for (let pos = -1; pos < W + 1; pos++) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (c === pos || c === pos - 1) g[r][c] = true;
      }
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genRain() {
  const W = 8, H = 4, totalFrames = 12, frames = [];
  const offsets = [0, 3, 1, 5, 2, 7, 4, 6];
  for (let f = 0; f < totalFrames; f++) {
    const g = makeGrid(H, W);
    for (let c = 0; c < W; c++) {
      const row = (f + offsets[c]) % (H + 2);
      if (row < H) g[row][c] = true;
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genScanLine() {
  const W = 6, H = 4, frames = [];
  for (const row of [0, 1, 2, 3, 2, 1]) {
    const g = makeGrid(H, W);
    for (let c = 0; c < W; c++) {
      g[row][c] = true;
      if (row > 0) g[row - 1][c] = c % 2 === 0;
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genPulse() {
  const W = 6, H = 4, frames = [];
  const cx = W / 2 - 0.5, cy = H / 2 - 0.5;
  for (const r of [0.5, 1.2, 2, 3, 3.5]) {
    const g = makeGrid(H, W);
    for (let row = 0; row < H; row++) {
      for (let col = 0; col < W; col++) {
        const dist = Math.hypot(col - cx, row - cy);
        if (Math.abs(dist - r) < 0.9) g[row][col] = true;
      }
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genSnake() {
  const W = 4, H = 4, path = [];
  for (let r = 0; r < H; r++) {
    if (r % 2 === 0) {
      for (let c = 0; c < W; c++) path.push([r, c]);
    } else {
      for (let c = W - 1; c >= 0; c--) path.push([r, c]);
    }
  }
  const frames = [];
  for (let i = 0; i < path.length; i++) {
    const g = makeGrid(H, W);
    for (let t = 0; t < 4; t++) {
      const idx = (i - t + path.length) % path.length;
      g[path[idx][0]][path[idx][1]] = true;
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genSparkle() {
  const patterns = [
    [1,0,0,1,0,0,1,0, 0,0,1,0,0,1,0,0, 0,1,0,0,1,0,0,1, 1,0,0,0,0,1,0,0],
    [0,1,0,0,1,0,0,1, 1,0,0,1,0,0,0,1, 0,0,0,1,0,1,0,0, 0,0,1,0,1,0,1,0],
    [0,0,1,0,0,1,0,0, 0,1,0,0,0,0,1,0, 1,0,1,0,0,0,0,1, 0,1,0,1,0,0,0,1],
    [1,0,0,0,0,0,1,1, 0,0,1,0,1,0,0,0, 0,0,0,0,1,0,1,0, 1,0,0,1,0,0,1,0],
    [0,0,0,1,1,0,0,0, 0,1,0,0,0,1,0,1, 1,0,0,1,0,0,0,0, 0,1,0,0,0,1,0,1],
    [0,1,1,0,0,0,0,1, 0,0,0,1,0,0,1,0, 0,1,0,0,0,1,0,0, 0,0,1,0,1,0,0,0]
  ];
  const W = 8, H = 4, frames = [];
  for (const pat of patterns) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) g[r][c] = Boolean(pat[r * W + c]);
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genCascade() {
  const W = 8, H = 4, frames = [];
  for (let offset = -2; offset < W + H; offset++) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        const diag = c + r;
        if (diag === offset || diag === offset - 1) g[r][c] = true;
      }
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genColumns() {
  const W = 6, H = 4, frames = [];
  for (let col = 0; col < W; col++) {
    for (let fillTo = H - 1; fillTo >= 0; fillTo--) {
      const g = makeGrid(H, W);
      for (let pc = 0; pc < col; pc++) {
        for (let r = 0; r < H; r++) g[r][pc] = true;
      }
      for (let r = fillTo; r < H; r++) g[r][col] = true;
      frames.push(gridToBraille(g));
    }
  }
  const full = makeGrid(H, W);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) full[r][c] = true;
  frames.push(gridToBraille(full));
  frames.push(gridToBraille(makeGrid(H, W)));
  return frames;
}

function genOrbit() {
  const W = 2, H = 4;
  const path = [[0,0], [0,1], [1,1], [2,1], [3,1], [3,0], [2,0], [1,0]];
  const frames = [];
  for (let i = 0; i < path.length; i++) {
    const g = makeGrid(H, W);
    g[path[i][0]][path[i][1]] = true;
    const t1 = (i - 1 + path.length) % path.length;
    g[path[t1][0]][path[t1][1]] = true;
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genBreathe() {
  const stages = [
    [],
    [[1,0]],
    [[0,1],[2,0]],
    [[0,0],[1,1],[3,0]],
    [[0,0],[1,1],[2,0],[3,1]],
    [[0,0],[0,1],[1,1],[2,0],[3,1]],
    [[0,0],[0,1],[1,0],[2,1],[3,0],[3,1]],
    [[0,0],[0,1],[1,0],[1,1],[2,0],[3,0],[3,1]],
    [[0,0],[0,1],[1,0],[1,1],[2,0],[2,1],[3,0],[3,1]]
  ];
  const frames = [];
  for (const dots of [...stages, ...stages.slice().reverse().slice(1)]) {
    const g = makeGrid(4, 2);
    for (const [r, c] of dots) g[r][c] = true;
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genWaveRows() {
  const W = 8, H = 4, totalFrames = 16, frames = [];
  for (let f = 0; f < totalFrames; f++) {
    const g = makeGrid(H, W);
    for (let c = 0; c < W; c++) {
      const phase = f - c * 0.5;
      const row = Math.round((Math.sin(phase * 0.8) + 1) / 2 * (H - 1));
      g[row][c] = true;
      if (row > 0) g[row - 1][c] = (f + c) % 3 === 0;
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genCheckerboard() {
  const W = 6, H = 4, frames = [];
  for (let phase = 0; phase < 4; phase++) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        g[r][c] = phase < 2 ? (r + c + phase) % 2 === 0 : (r + c + phase) % 3 === 0;
      }
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genHelix() {
  const W = 8, H = 4, totalFrames = 16, frames = [];
  for (let f = 0; f < totalFrames; f++) {
    const g = makeGrid(H, W);
    for (let c = 0; c < W; c++) {
      const phase = (f + c) * (Math.PI / 4);
      const y1 = Math.round((Math.sin(phase) + 1) / 2 * (H - 1));
      const y2 = Math.round((Math.sin(phase + Math.PI) + 1) / 2 * (H - 1));
      g[y1][c] = true;
      g[y2][c] = true;
    }
    frames.push(gridToBraille(g));
  }
  return frames;
}

function genFillSweep() {
  const W = 4, H = 4, frames = [];
  for (let row = H - 1; row >= 0; row--) {
    const g = makeGrid(H, W);
    for (let r = row; r < H; r++) {
      for (let c = 0; c < W; c++) g[r][c] = true;
    }
    frames.push(gridToBraille(g));
  }
  const full = makeGrid(H, W);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) full[r][c] = true;
  frames.push(gridToBraille(full));
  frames.push(gridToBraille(full));
  for (let row = 0; row < H; row++) {
    const g = makeGrid(H, W);
    for (let r = row + 1; r < H; r++) {
      for (let c = 0; c < W; c++) g[r][c] = true;
    }
    frames.push(gridToBraille(g));
  }
  frames.push(gridToBraille(makeGrid(H, W)));
  return frames;
}

function genDiagonalSwipe() {
  const W = 4, H = 4, frames = [];
  const maxDiag = W + H - 2;
  for (let d = 0; d <= maxDiag; d++) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (r + c <= d) g[r][c] = true;
      }
    }
    frames.push(gridToBraille(g));
  }
  const full = makeGrid(H, W);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) full[r][c] = true;
  frames.push(gridToBraille(full));
  for (let d = 0; d <= maxDiag; d++) {
    const g = makeGrid(H, W);
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (r + c > d) g[r][c] = true;
      }
    }
    frames.push(gridToBraille(g));
  }
  frames.push(gridToBraille(makeGrid(H, W)));
  return frames;
}

export const spinners = {
  orb: {
    type: 'orb',
    label: '编织球（默认）'
  },
  braille: {
    type: 'unicode',
    frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
    interval: 80,
    label: '点阵旋转'
  },
  braillewave: {
    type: 'unicode',
    frames: ['⠁⠂⠄⡀', '⠂⠄⡀⢀', '⠄⡀⢀⠠', '⡀⢀⠠⠐', '⢀⠠⠐⠈', '⠠⠐⠈⠁', '⠐⠈⠁⠂', '⠈⠁⠂⠄'],
    interval: 100,
    label: '点阵波浪'
  },
  dna: {
    type: 'unicode',
    frames: ['⠋⠉⠙⠚', '⠉⠙⠚⠒', '⠙⠚⠒⠂', '⠚⠒⠂⠂', '⠒⠂⠂⠒', '⠂⠂⠒⠲', '⠂⠒⠲⠴', '⠒⠲⠴⠤', '⠲⠴⠤⠄', '⠴⠤⠄⠋', '⠤⠄⠋⠉', '⠄⠋⠉⠙'],
    interval: 80,
    label: 'DNA 链'
  },
  scan: {
    type: 'unicode',
    frames: genScan(),
    interval: 70,
    label: '横向扫描'
  },
  rain: {
    type: 'unicode',
    frames: genRain(),
    interval: 100,
    label: '数字雨'
  },
  scanline: {
    type: 'unicode',
    frames: genScanLine(),
    interval: 120,
    label: '扫描线'
  },
  pulse: {
    type: 'unicode',
    frames: genPulse(),
    interval: 180,
    label: '脉冲扩散'
  },
  snake: {
    type: 'unicode',
    frames: genSnake(),
    interval: 80,
    label: '贪吃蛇'
  },
  sparkle: {
    type: 'unicode',
    frames: genSparkle(),
    interval: 150,
    label: '星光闪烁'
  },
  cascade: {
    type: 'unicode',
    frames: genCascade(),
    interval: 60,
    label: '斜向瀑布'
  },
  columns: {
    type: 'unicode',
    frames: genColumns(),
    interval: 60,
    label: '逐列填充'
  },
  orbit: {
    type: 'unicode',
    frames: genOrbit(),
    interval: 100,
    label: '双星轨道'
  },
  breathe: {
    type: 'unicode',
    frames: genBreathe(),
    interval: 100,
    label: '呼吸点阵'
  },
  waverows: {
    type: 'unicode',
    frames: genWaveRows(),
    interval: 90,
    label: '波纹行'
  },
  checkerboard: {
    type: 'unicode',
    frames: genCheckerboard(),
    interval: 250,
    label: '棋盘格'
  },
  helix: {
    type: 'unicode',
    frames: genHelix(),
    interval: 80,
    label: '双螺旋'
  },
  fillsweep: {
    type: 'unicode',
    frames: genFillSweep(),
    interval: 100,
    label: '升降填充'
  },
  diagswipe: {
    type: 'unicode',
    frames: genDiagonalSwipe(),
    interval: 60,
    label: '对角扫过'
  }
};

export const spinnerIds = Object.keys(spinners);

export function spinnerOptions() {
  return Object.fromEntries(
    Object.entries(spinners).map(([id, spec]) => [id, {type: spec.type, label: spec.label}])
  );
}

export function spinnerStyles() {
  // Match the live status once in sidebar.css, regardless of the catalog size.
  const rules = [];
  for (const [id, spec] of Object.entries(spinners)) {
    if (spec.type !== 'unicode') continue;
    const {frames, interval} = spec;
    const count = frames.length;
    const duration = count * interval;
    const stops = frames.map((frame, index) => `${+(index * 100 / count).toFixed(4)}% { content: ${JSON.stringify(frame)}; }`);
    stops.push(`100% { content: ${JSON.stringify(frames[count - 1])}; }`);
    const anim = `agy-spinner-${id} ${duration}ms steps(1, end) infinite`;
    rules.push(`@keyframes agy-spinner-${id} { ${stops.join(' ')} }`);
    rules.push(`html[data-agy-spinner="${id}"] { --agy-spinner-frame: ${JSON.stringify(frames[0])}; --agy-spinner-animation: ${anim}; }`);
    rules.push(`.agy-spinner-preview[data-spinner="${id}"]::before { content: ${JSON.stringify(frames[0])}; animation: ${anim}; }`);
  }
  rules.push(`@media (prefers-reduced-motion: reduce) {
    .agy-spinner-preview::before { animation: none !important; }
  }`);
  return rules.join('\n');
}
