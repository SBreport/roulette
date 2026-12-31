// 구슬 받기의 규칙. 위쪽 못판에서 쏟아진 구슬이 물결 뒤에 숨었다가 고르게 퍼져 나와 번호 칸의 바구니로 떨어진다.
// 못판만 거치면 가운데가 몇 배 유리하다. 그래서 물결에서 나올 자리를 새로 뽑고, 어느 자리에 누가 있는지는 보지 않는다.
// 화면은 pachinkoView.ts 가 맡는다.

export type PachinkoEntry = { name: string; hue: number };

/** 길이 단위는 사람 그림의 한 칸(키 약 28). 아래 칸은 왼쪽 위가 (0,0), 물결 바로 밑이 y=0, 발 디디는 바닥이 y=LOW */
export const PITCH = 26; // 여럿일 때 한 칸의 폭
export const LOW = 180;
/** 바구니 주둥이의 높이와 반폭, 바닥에서 바구니를 든 사람 키까지 */
export const MOUTH = 140;
export const HALF = 11;
/** 금구슬 하나가 치는 은구슬 수 */
export const GOLD_WORTH = 10;
export const BALL = 2;
export const GOLD_BALL = 4.2;
/** 위쪽 못판은 따로 노는 좌표다. 왼쪽 위가 (0,0), 물결에 잠기는 곳이 y=TOP_H */
export const TOP_W = 300;
export const TOP_H = 170;

export type Catcher = {
  id: number; // 참가자는 명단의 번호, 꽝은 음수
  name: string;
  hue: number;
  dummy: boolean;
  /** 끝에 순위가 정해질 때까지 모두 in */
  state: 'in' | 'out';
  /** 지금 서 있는 칸. 왼쪽부터 0 */
  slot: number;
  /** 사다리로 받은 번호. 1부터. 끝까지 그대로다 */
  number: number;
  /** 바구니 가운데의 가로 자리. 자기 칸 안에서 구슬 쪽으로 움직인다 */
  x: number;
  vx: number;
  /** 받은 은구슬 수 */
  count: number;
  /** 받은 금구슬 수 */
  gold: number;
  /** 지금까지 공개된 합계. reveal 전에는 0 */
  shown: number;
  /** 머리 위로 다가오는 구슬이 있는 정도 0~1. 까치발을 들고 뻗는다 */
  hope: number;
  /** out 뒤 흐른 시간 */
  gone: number;
};

/** 사다리. 세로줄 k 의 가로 자리는 칸 k 와 같다. 층마다 이웃한 두 줄(at, at+1)을 잇는 가로대가 있다 */
export type Ladder = {
  layers: number;
  rungs: { layer: number; at: number }[];
  /** 내려온 정도 0~1. 1 이면 다 섰다 */
  progress: number;
  /** 사람마다(tops 와 같은 순서) 층을 지난 뒤의 세로줄. [0] 이 맨 위, 길이는 layers + 1 */
  paths: number[][];
};

/** top 은 위쪽 못판(TOP 좌표), wave 는 물결 뒤에 숨음, low 는 아래(칸 좌표), miss 는 못 받고 바닥에서 사라지는 중 */
export type Ball = { id: number; state: 'top' | 'wave' | 'low' | 'miss'; x: number; y: number; vx: number; vy: number };

export type Gold = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** wait 은 아직 물결 뒤, fall 은 못 사이, rim 은 바구니 테두리 위를 튀는 중, in 은 들어감 */
  state: 'wait' | 'fall' | 'rim' | 'in';
  /** 들어간 뒤에만 있다 */
  winner: Catcher | null;
};

export const scoreOf = (top: Catcher) => top.count + top.gold * GOLD_WORTH;

export type Peg = { x: number; y: number };
/** 위쪽 못판의 장치. 범퍼는 세게 튕기고, 바람개비는 돌면서 구슬을 채 간다 */
export type Bumper = { x: number; y: number; r: number; hit: number }; // hit 은 맞은 뒤 흐른 시간
export type Wheel = { x: number; y: number; r: number; angle: number; spin: number };

export type PachinkoEvent =
  /** 사다리를 다 내려와 자리가 정해졌다 */
  | { type: 'seated' }
  | { type: 'count'; n: number }
  /** 구슬이 쏟아지기 시작한다 */
  | { type: 'pour' }
  /** 물살이 from 칸부터 to 칸까지로 몰린다. 오른쪽 끝을 넘으면 왼쪽 끝으로 이어진다. power 는 세기 1~2 */
  | { type: 'current'; from: number; to: number; power: number }
  /** 못·범퍼·바람개비에 튕겼다. where 는 위쪽인지 아래인지. 많으므로 소리 쪽에서 솎는다 */
  | { type: 'ting'; where: 'top' | 'low'; kind: 'peg' | 'bumper' | 'wheel' }
  | { type: 'catch'; top: Catcher }
  /** 은구슬이 그치고 금구슬 시간 */
  | { type: 'hush'; golds: number }
  | { type: 'gold'; gold: Gold }
  | { type: 'bounce'; gold: Gold; kind: 'peg' | 'rim'; top: Catcher | null }
  /** 금구슬이 들어갔다 */
  | { type: 'jackpot'; gold: Gold; top: Catcher }
  /** 바구니가 투명해지기 시작한다 */
  | { type: 'reveal' }
  /** 아직 남은 모두의 shown 이 한꺼번에 1 올랐다. step 은 1부터 */
  | { type: 'tally'; step: number }
  /** 이 사람의 은구슬이 다 나왔다 */
  | { type: 'stop'; top: Catcher }
  /** 이 사람의 금구슬 하나가 공개됐다 */
  | { type: 'bonus'; top: Catcher }
  /** 당첨 경계에서 동점. 추가 구슬로 가른다 */
  | { type: 'tie'; tops: Catcher[] }
  | { type: 'extra'; top: Catcher }
  /** 순위 확정. 꽝은 rank 0 */
  | { type: 'out'; top: Catcher; rank: number }
  | { type: 'done' };

/** 사다리: 만든 뒤 기다리는 시간과 내려오는 시간 */
const LADDER_WAIT = 0.5;
const LADDER_TIME = 2.6;
const COUNT_GAP = 0.7;
/** 바구니 하나 몫으로 초당 쏘는 구슬 수. POUR 초 동안 쏟고 끝으로 갈수록 SPEEDUP 만큼 빨라진다 */
const RATE = 2.15;
const POUR = 14;
const SPEEDUP = 0.5;
const MOST_BALLS = 300;
/** 물살 한 바퀴에 칸 하나가 받는 구슬 수의 기준. 토막마다 SWING 배로 흔들어 사람 사이를 벌린다 */
const SHARE = 8;
const SWING = [0.4, 2.2];
/** 물살을 타지 않고 전체에 고르게 나오는 비율 */
const CALM = 0.2;
/** 공개: 마지막 금구슬 뒤 멈칫, 투명해지는 시간, 은구슬을 세는 시간, 금구슬·동점·순위 사이 */
const HOLD = 0.8;
const FADE = 0.8;
const TALLY = 4.5;
const BONUS_GAP = 0.8;
const TIE_WAIT = 0.6;
const EXTRA_FALL = 0.7;
const OUT_WAIT = 0.5;
const DONE_WAIT = 1.2;
/** 아래 못. 줄 수, 첫 줄 높이, 줄 간격 */
export const PEG_ROWS = 6;
const PEG_Y = 26;
const PEG_GAP = 15;
/** 위쪽 못판의 못 반지름과 중력 */
const PIN = 1.5;
const GRAVITY = 170;
const CELL = 20;
/** 바구니가 쫓아가는 빠르기 */
const CHASE = 40;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const int = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = int(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * 아래 못의 걸음. 자리 u 는 반 칸 단위(0~2M)라 짝수 줄은 짝수, 홀수 줄은 홀수다.
 * 좌우 반반이고 벽에서는 안쪽으로만 가면 고른 분포가 그대로 남고, 거꾸로 걸어도 같은 걸음이다.
 */
export function pegStep(u: number, M: number) {
  if (u <= 0) return 1;
  if (u >= 2 * M) return 2 * M - 1;
  return Math.random() < 0.5 ? u - 1 : u + 1;
}

/** 벽에서 접는다 */
export const fold = (x: number, width: number) => (x < 0 ? -x : x > width ? 2 * width - x : x);

/** 포물선 토막. up 은 처음에 위로 튀는 빠르기 비슷한 값(길이 단위) */
type Arc = { x0: number; y0: number; x1: number; y1: number; t: number; dur: number; up: number };
type Moving = { x: number; y: number; vx: number; vy: number };

const arc = (x0: number, y0: number, x1: number, y1: number, dur: number, up = 0): Arc => ({
  x0,
  y0,
  x1,
  y1,
  t: 0,
  dur,
  up,
});

/** 토막을 따라 옮긴다. 끝났으면 true */
function follow(who: Moving, a: Arc, dt: number) {
  a.t += dt;
  const s = Math.min(1, a.t / a.dur);
  const fallen = a.y1 - a.y0 + a.up;
  who.x = a.x0 + (a.x1 - a.x0) * s;
  who.y = a.y0 - a.up * s + fallen * s * s;
  who.vx = (a.x1 - a.x0) / a.dur;
  who.vy = (2 * fallen * s - a.up) / a.dur;
  return a.t >= a.dur;
}

/** 움직임에만 쓰는 값. 화면은 볼 필요가 없다 */
type Drop = Ball & {
  age: number; // 위쪽에서는 나온 뒤, 물결에서는 남은, miss 에서는 흐른 시간
  arc: Arc | null;
  row: number; // 다음에 닿을 못 줄. PEG_ROWS 면 바구니로 가는 중
  path: number[]; // 줄마다 닿을 못(반 칸 단위)
  goal: number; // 떨어질 가로 자리
};

/** 금구슬 길의 한 토막. 끝에서 닿는 것이 hit */
type Leg = Arc & { hit: 'peg' | 'rim' | null; slot: number };
type Shot = Gold & { delay: number; legs: Leg[]; at: number; target: Catcher };

export class PachinkoSim {
  tops: Catcher[];
  balls: Ball[] = [];
  golds: Gold[] = [];
  ladder: Ladder;
  events: PachinkoEvent[] = [];
  pegs: Peg[] = [];
  topPegs: Peg[] = [];
  bumpers: Bumper[] = [
    { x: 78, y: 62, r: 8, hit: 9 },
    { x: 222, y: 62, r: 8, hit: 9 },
    { x: 150, y: 96, r: 9, hit: 9 },
  ];
  wheels: Wheel[] = [
    { x: 92, y: 124, r: 11, angle: 0, spin: 3.2 },
    { x: 208, y: 124, r: 11, angle: 0, spin: -3.2 },
  ];
  running = false;
  done = false;
  phase: 'ladder' | 'ready' | 'count' | 'pour' | 'gold' | 'reveal' = 'ladder';
  /** 동점을 가르는 구슬이 떨어지는 중. t 는 0~1 */
  extra: { top: Catcher; t: number } | null = null;
  width = 0;
  slots = 0;
  pitch = PITCH;

  private _balls: Drop[] = [];
  private _shots: Shot[] = [];
  private _ladderT = 0;
  private _count = 3;
  private _wait = 0;
  private _time = 0; // 쏟기 시작한 뒤
  private _spawn = 0;
  private _ids = 0;
  private _above = 0;
  private _last = 0;
  private _hushed = -1; // 새 구슬을 끊은 뒤 흐른 시간. 아니면 -1
  private _story: Generator<number, void, number> | null = null; // 금구슬 뒤의 공개
  private _segments: { from: number; to: number }[] = [];
  private _segment = { from: 0, to: 0 }; // to 는 칸 수를 넘을 수 있다
  private _quota = 0;
  private _power = 1.5;
  private _cells: Peg[][] = [];
  private _d = 13;
  private _m = 1;

  constructor(entries: PachinkoEntry[], dummies: number) {
    const all = [
      ...entries.map((entry, id) => ({ id, name: entry.name, hue: entry.hue, dummy: false })),
      ...Array.from({ length: dummies }, (_, i) => ({ id: -1 - i, name: '꽝', hue: 0, dummy: true })),
    ];
    const n = all.length;
    this._resize(n);
    // 끝 칸을 먼저 고르게 뽑고, 홀짝 자리바꿈으로 거기에 이르는 가로대를 만든다.
    const dest = shuffle(all.map((_, i) => i));
    this.tops = all.map((who, i) => ({
      ...who,
      state: 'in' as const,
      slot: i,
      number: dest[i] + 1,
      x: (i + 0.5) * this.pitch,
      vx: 0,
      count: 0,
      gold: 0,
      shown: 0,
      hope: 0,
      gone: 0,
    }));
    const col = all.map((_, i) => i); // 세로줄에 지금 있는 사람
    const paths = all.map((_, i) => [i]);
    const rungs: Ladder['rungs'] = [];
    for (let layer = 0; layer < n; layer++) {
      for (let at = layer % 2; at + 1 < n; at += 2) {
        if (dest[col[at]] <= dest[col[at + 1]]) continue;
        [col[at], col[at + 1]] = [col[at + 1], col[at]];
        rungs.push({ layer, at });
      }
      col.forEach((who, k) => paths[who].push(k));
    }
    this.ladder = { layers: n, rungs, progress: n ? 0 : 1, paths };
    if (!n) this.phase = 'ready';
    this._buildTop();
  }

  start(above: number, last: number) {
    if (this.running) return;
    this.running = true;
    this._above = above;
    this._last = last;
    if (this._people().length < 2) {
      if (this.phase === 'ladder') this._seat();
      this._rank();
      this._done();
    } else if (this.phase === 'ready') this._countdown();
  }

  step(realDt: number) {
    // 긴 프레임에도 순서가 어긋나지 않게 잘게 나눈다.
    for (let rest = realDt; rest > 1e-9; rest -= 0.01) this._tick(Math.min(rest, 0.01));
  }

  private _tick(dt: number) {
    if (this.phase === 'ladder') {
      this._ladderT += dt;
      this.ladder.progress = clamp((this._ladderT - LADDER_WAIT) / LADDER_TIME, 0, 1);
      if (this.ladder.progress < 1) return;
      this._seat();
      if (this.running && !this.done) this._countdown();
      return;
    }
    if (!this.running) return;
    for (const top of this.tops) if (top.state === 'out') top.gone += dt;
    for (const wheel of this.wheels) wheel.angle += wheel.spin * dt;
    for (const bumper of this.bumpers) bumper.hit += dt;
    if (this._hushed >= 0) this._hushed += dt;
    this._flow(dt);
    this._chase(dt);
    if (this.done) return;
    if (this._story) this._tell(dt);
    else if (this.phase === 'count') {
      this._wait -= dt;
      if (this._wait > 0) return;
      this.events.push({ type: 'count', n: --this._count });
      this._wait = COUNT_GAP;
      if (this._count === 0) this._pour();
    } else if (this.phase === 'pour') this._fill(dt);
    else if (this.phase === 'gold') this._gold(dt);
  }

  private _seat() {
    this.ladder.progress = 1;
    for (const top of this.tops) {
      top.slot = top.number - 1;
      top.x = (top.slot + 0.5) * this.pitch;
    }
    this.phase = 'ready';
    this.events.push({ type: 'seated' });
  }

  private _countdown() {
    this.phase = 'count';
    this._count = 3;
    this._wait = COUNT_GAP;
    this.events.push({ type: 'count', n: 3 });
  }

  /** 칸 수에 맞춰 폭과 아래 못을 다시 만든다 */
  private _resize(slots: number) {
    this.slots = slots;
    this.width = Math.max(5, slots) * PITCH;
    this.pitch = this.width / Math.max(1, slots);
    this._m = Math.round(this.width / 13);
    this._d = this.width / this._m;
    this.pegs = [];
    for (let row = 0; row < PEG_ROWS; row++) {
      for (let i = 0; i <= this._m - (row % 2); i++) {
        this.pegs.push({ x: (i + (row % 2) / 2) * this._d, y: PEG_Y + row * PEG_GAP });
      }
    }
  }

  private _buildTop() {
    for (let row = 0; row < 8; row++) {
      for (let x = row % 2 ? 20 : 10; x < TOP_W - 4; x += 20) {
        const peg = { x, y: 30 + row * 17 };
        const near = [...this.bumpers, ...this.wheels].some((o) => Math.hypot(o.x - x, o.y - peg.y) < o.r + 9);
        if (!near) this.topPegs.push(peg);
      }
    }
    const cols = Math.ceil(TOP_W / CELL);
    this._cells = Array.from({ length: cols * Math.ceil(TOP_H / CELL) }, () => []);
    // 구슬이 있는 격자 하나만 보면 되게, 닿을 수 있는 격자마다 넣어 둔다.
    const reach = PIN + BALL;
    for (const peg of this.topPegs) {
      for (let cy = Math.floor((peg.y - reach) / CELL); cy <= Math.floor((peg.y + reach) / CELL); cy++) {
        for (let cx = Math.floor((peg.x - reach) / CELL); cx <= Math.floor((peg.x + reach) / CELL); cx++) {
          if (cx >= 0 && cx < cols) this._cells[cy * cols + cx]?.push(peg);
        }
      }
    }
  }

  // --- 쏟기와 구슬 ---

  private _pour() {
    this.phase = 'pour';
    this._spawn = 1;
    this.events.push({ type: 'pour' });
  }

  private _fill(dt: number) {
    this._time += dt;
    if (this._time >= POUR) {
      // 아래로 나온 마지막 한 알까지 받고 나서 금구슬로 넘어간다.
      this._hushed = Math.max(0, this._hushed);
      if (!this._balls.some((ball) => ball.state === 'low')) this._hush();
      return;
    }
    // 칸이 넓으면 바구니가 막지 못하는 틈도 넓으므로 그만큼 더 붓는다.
    const reach = clamp(this.pitch / 2 - HALF, 0, 9);
    this._spawn += dt * RATE * (this.width / (2 * HALF + reach)) * (1 + SPEEDUP * (this._time / POUR - 0.5));
    while (this._spawn >= 1) {
      this._spawn--;
      if (this._balls.length >= MOST_BALLS) continue;
      // 오른쪽 레일에서 세기를 달리해 왼쪽으로 쏜다.
      const ball: Drop = {
        id: this._ids++,
        state: 'top',
        x: TOP_W - 6,
        y: rand(10, 22),
        vx: -rand(40, 260),
        vy: -rand(0, 50),
        age: 0,
        arc: null,
        row: 0,
        path: [],
        goal: 0,
      };
      this._balls.push(ball);
      this.balls.push(ball);
      // 스무 칸이 넘으면 위 못판을 다 거치기에는 300 개가 모자란다. 넘는 몫은 물결에서 바로 나온다.
      if (Math.random() * this.slots >= 20) this._sink(ball);
    }
  }

  private _flow(dt: number) {
    let gone = false;
    for (const ball of this._balls) {
      if (ball.state === 'top') this._bounce(ball, dt);
      else if (ball.state === 'wave') {
        ball.age -= dt;
        if (ball.age <= 0 && this._hushed < 0) this._emerge(ball);
      } else if (ball.state === 'low') this._descend(ball, dt);
      else {
        ball.age += dt;
        ball.vy += 400 * dt;
        ball.x = clamp(ball.x + ball.vx * dt, 0, this.width);
        ball.y = Math.min(LOW, ball.y + ball.vy * dt);
        if (ball.age >= 0.4) {
          ball.row = -1;
          gone = true;
        }
      }
    }
    // 끊은 뒤 0.4초면 아직 아래로 나오지 않은 것은 지운다.
    const cut = this._hushed >= 0.4;
    if (!gone && !cut) return;
    this._balls = this._balls.filter((b) => b.row >= 0 && !(cut && (b.state === 'top' || b.state === 'wave')));
    this.balls = this._balls.slice();
  }

  /** 위쪽 못판의 물리 */
  private _bounce(ball: Drop, dt: number) {
    ball.age += dt;
    ball.vy += GRAVITY * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const cols = Math.ceil(TOP_W / CELL);
    const cell = this._cells[Math.floor(ball.y / CELL) * cols + Math.floor(ball.x / CELL)];
    if (cell) {
      for (const peg of cell) {
        if (!this._hit(ball, peg.x, peg.y, PIN + BALL, rand(0.5, 0.65))) continue;
        ball.vx += rand(-9, 9);
        this.events.push({ type: 'ting', where: 'top', kind: 'peg' });
      }
    }
    for (const bumper of this.bumpers) {
      if (!this._hit(ball, bumper.x, bumper.y, bumper.r + BALL, 0.6)) continue;
      const d = Math.hypot(ball.x - bumper.x, ball.y - bumper.y) || 1;
      ball.vx += ((ball.x - bumper.x) / d) * 70;
      ball.vy += ((ball.y - bumper.y) / d) * 70;
      bumper.hit = 0;
      this.events.push({ type: 'ting', where: 'top', kind: 'bumper' });
    }
    for (const wheel of this.wheels) {
      if (!this._hit(ball, wheel.x, wheel.y, wheel.r + BALL, 0.5)) continue;
      ball.vx -= (ball.y - wheel.y) * wheel.spin * 0.9;
      ball.vy += (ball.x - wheel.x) * wheel.spin * 0.9;
      this.events.push({ type: 'ting', where: 'top', kind: 'wheel' });
    }
    if (ball.x < BALL || ball.x > TOP_W - BALL) {
      ball.x = clamp(ball.x, BALL, TOP_W - BALL);
      ball.vx *= -0.6;
    }
    if (ball.y < BALL) {
      ball.y = BALL;
      ball.vy *= -0.5;
    }
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 280) {
      ball.vx *= 280 / speed;
      ball.vy *= 280 / speed;
    }
    if (ball.y >= TOP_H || ball.age > 7) this._sink(ball);
  }

  private _hit(ball: Ball, x: number, y: number, reach: number, bounce: number) {
    const dx = ball.x - x;
    const dy = ball.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) return false;
    const d = Math.sqrt(d2) || 1;
    const nx = dx / d;
    const ny = dy / d;
    ball.x = x + nx * reach;
    ball.y = y + ny * reach;
    const into = ball.vx * nx + ball.vy * ny;
    if (into >= 0) return false;
    ball.vx -= (1 + bounce) * into * nx;
    ball.vy -= (1 + bounce) * into * ny;
    return into < -12;
  }

  /**
   * 물결에 잠긴다. 물살 알림이 한 박자 먼저 나가게 여기서 자리를 뽑는다.
   * 나올 자리를 뽑으면 벽에서 되튄 구슬 탓에 끝 칸만 들쭉날쭉해지므로, 떨어질 자리를 뽑고 못을 거꾸로 올라간다.
   */
  private _sink(ball: Drop) {
    if (this._quota <= 0) this._turn();
    this._quota--;
    const { from, to } = this._segment;
    ball.state = 'wave';
    ball.age = rand(0.5, 1.1);
    ball.goal = Math.random() < CALM ? rand(0, this.width) : (rand(from, to + 1) % this.slots) * this.pitch;
    ball.path = [2 * clamp(Math.floor(ball.goal / this._d), 0, this._m - 1) + 1];
    while (ball.path.length < PEG_ROWS) ball.path.unshift(pegStep(ball.path[0], this._m));
    ball.x = fold((ball.path[0] / 2 + rand(-0.5, 0.5)) * this._d, this.width);
    ball.y = 0;
    ball.vx = ball.vy = 0;
  }

  /** 다음 물살 토막. 한 바퀴에 모든 칸을 한 번씩 지난다. 양 끝을 이어 돌려서 끝 칸도 가운데 칸과 똑같다 */
  private _turn() {
    if (!this._segments.length) {
      const [lo, hi] = this.slots <= 5 ? [1, 2] : [3, 5];
      const start = int(0, this.slots - 1);
      for (let at = 0; at < this.slots; ) {
        const next = Math.min(this.slots, at + int(lo, hi));
        const from = (start + at) % this.slots;
        this._segments.push({ from, to: from + next - at - 1 });
        at = next;
      }
      shuffle(this._segments);
    }
    this._segment = this._segments.pop()!;
    // 배수는 자리와 따로 뽑는다. 어느 칸이든 기대값은 같고 판마다 몰리는 곳만 다르다.
    const swing = rand(SWING[0], SWING[1]);
    this._quota = Math.max(1, Math.round(SHARE * (this._segment.to - this._segment.from + 1) * swing));
    this._power = 1 + (swing - SWING[0]) / (SWING[1] - SWING[0]);
    this.events.push({ type: 'current', ...this._segment, power: this._power });
  }

  private _emerge(ball: Drop) {
    ball.state = 'low';
    ball.row = 0;
    ball.arc = arc(ball.x, 0, (ball.path[0] * this._d) / 2, PEG_Y - BALL, rand(0.16, 0.24));
    ball.y = 0;
  }

  /** 못 사이를 내려간다 */
  private _descend(ball: Drop, dt: number) {
    const a = ball.arc!;
    const was = ball.y;
    const over = follow(ball, a, dt);
    if (ball.row === PEG_ROWS) {
      if (was < MOUTH && ball.y >= MOUTH) this._catch(ball);
      return;
    }
    if (!over) return;
    this.events.push({ type: 'ting', where: 'low', kind: 'peg' });
    ball.row++;
    if (ball.row < PEG_ROWS) {
      ball.arc = arc(a.x1, a.y1, (ball.path[ball.row] * this._d) / 2, a.y1 + PEG_GAP, rand(0.16, 0.24), rand(5, 11));
    } else {
      // 끝이 주둥이보다 살짝 아래라야 높이를 지나는 순간이 잡힌다.
      ball.arc = arc(a.x1, a.y1, ball.goal, MOUTH + 0.1, rand(0.3, 0.4), rand(5, 11));
    }
  }

  private _catch(ball: Drop) {
    const top = this.tops.find((t) => Math.abs(ball.x - t.x) < HALF);
    if (!top) {
      ball.state = 'miss';
      ball.age = 0;
      return;
    }
    ball.row = -1;
    this._balls.splice(this._balls.indexOf(ball), 1);
    this.balls.splice(this.balls.indexOf(ball), 1);
    top.count++;
    this.events.push({ type: 'catch', top });
  }

  /** 바구니는 제 칸 안에서 먼저 닿을 구슬 쪽으로 간다 */
  private _chase(dt: number) {
    const reach = Math.max(0, Math.min(this.pitch / 2 - HALF, 9));
    const next: (Drop | undefined)[] = [];
    if (this._hushed < 0) {
      for (const ball of this._balls) {
        if (ball.state !== 'low' || ball.row < PEG_ROWS - 1 || ball.y >= MOUTH) continue;
        const slot = clamp(Math.floor(ball.goal / this.pitch), 0, this.slots - 1);
        if (!next[slot] || ball.y > next[slot]!.y) next[slot] = ball;
      }
    }
    for (const top of this.tops) {
      if (top.state !== 'in') {
        top.vx = top.hope = 0;
        continue;
      }
      const center = (top.slot + 0.5) * this.pitch;
      const ball = next[top.slot];
      const aim = ball ? ball.goal : center;
      const to = clamp(aim, center - reach, center + reach);
      const move = clamp(to - top.x, -CHASE * dt, CHASE * dt);
      top.x += move;
      top.vx = move / dt;
      let hope = ball ? clamp((ball.y - PEG_Y) / (MOUTH - PEG_Y), 0, 1) : 0;
      for (const gold of this._shots) {
        if (gold.state === 'wait' || gold.state === 'in') continue;
        hope = Math.max(hope, 1 - Math.abs(gold.x - top.x) / (this.pitch * 2));
      }
      top.hope += (hope - top.hope) * (1 - Math.exp(-dt * 8));
    }
  }

  // --- 금구슬 ---

  private _goldCount() {
    return clamp(Math.round(this.slots / 5), 1, 4);
  }

  /** 구슬을 끊는다. 금구슬 받을 사람도 여기서 정한다 */
  private _hush() {
    this.phase = 'gold';
    this._wait = 0.8;
    this.events.push({ type: 'hush', golds: this._goldCount() });
  }

  private _gold(dt: number) {
    if (!this._shots.length) {
      this._wait -= dt;
      if (this._wait > 0 || this._balls.some((ball) => ball.state !== 'miss')) return;
      // 자리에 따라 금구슬이 잘 가는 곳이 생기지 않게, 모두에게서 똑같은 확률로 먼저 뽑고 길은 거꾸로 만든다.
      const winners = shuffle(this.tops.slice()).slice(0, this._goldCount());
      this._shots = winners.map((top, i) => this._aim(top, i, i === winners.length - 1));
      this.golds = this._shots;
    }
    for (const gold of this._shots) this._roll(gold, dt);
    if (this._shots.every((gold) => gold.state === 'in')) this._story = this._show();
  }

  /** 받을 사람에게서 거꾸로 길을 만든다 */
  private _aim(target: Catcher, index: number, last: boolean): Shot {
    const n = this.slots;
    const center = (slot: number) => (slot + 0.5) * this.pitch;
    const rimY = MOUTH - GOLD_BALL;
    // 테두리에서 튈 칸들
    const chain: number[] = [];
    let at = target.slot;
    for (let k = last ? int(4, 7) : int(1, 3); k > 0; k--) {
      const near = [-3, -2, -1, 1, 2, 3].map((s) => at + s).filter((s) => s >= 0 && s < n);
      at = near[int(0, near.length - 1)];
      chain.unshift(at);
    }
    const taps = chain.map((slot) => ({ slot, x: center(slot) + (Math.random() < 0.5 ? -HALF : HALF) }));
    // 마지막 줄의 못과, 거기 닿을 수 있는 첫 줄의 못
    const goal = taps[0].x;
    const end = 2 * clamp(Math.floor(goal / this._d), 0, this._m - 1) + 1;
    const endX = (end * this._d) / 2;
    const reach = (this._d * (PEG_ROWS - 1)) / 2;
    const x = rand(Math.max(0, endX - reach), Math.min(this.width, endX + reach));
    let u = 2 * clamp(Math.round(x / this._d), 0, this._m);
    const y = PEG_Y - GOLD_BALL;
    const rowTime = last ? 0.3 : 0.2;
    const legs: Leg[] = [{ ...arc(x, 0, (u * this._d) / 2, y, rowTime), hit: 'peg', slot: 0 }];
    const push = (x1: number, y1: number, dur: number, up: number, hit: Leg['hit'], slot = 0) => {
      const from = legs[legs.length - 1];
      legs.push({ ...arc(from.x1, from.y1, x1, y1, dur, up), hit, slot });
    };
    for (let row = 1; row < PEG_ROWS; row++) {
      const rest = PEG_ROWS - 1 - row;
      const ways = [u - 1, u + 1].filter((v) => v >= 0 && v <= 2 * this._m && Math.abs(end - v) <= rest);
      u = ways[int(0, ways.length - 1)];
      push((u * this._d) / 2, y + row * PEG_GAP, rowTime * rand(0.85, 1.15), rand(6, 12), 'peg');
    }
    // 남는 시간은 테두리 위 튀기에 갈수록 짧게 나눠 준다.
    const total = last ? rand(6, 6.8) : rand(2.3, 2.8);
    const leap = last ? 1.1 : 0.7;
    const drop = 0.3;
    const spare = total - rowTime * PEG_ROWS - drop - leap;
    let wait = 0.3;
    push(taps[0].x, rimY, drop, 8, 'rim', taps[0].slot);
    const gaps = taps.length - 1;
    const sum = (gaps * (gaps + 3)) / 2;
    for (let i = 1; i <= gaps; i++) {
      const share = (gaps - i + 2) / sum;
      const dur = Math.max(0.2, (spare - wait) * share);
      push(taps[i].x, rimY, dur, 16 + 90 * dur * share, 'rim', taps[i].slot);
    }
    if (!gaps) wait = Math.max(wait, spare);
    // 마지막은 높게 솟았다 들어간다.
    push(center(target.slot), MOUTH + 4, leap, last ? 120 : 80, null);
    return {
      id: this._ids++,
      x,
      y: 0,
      vx: 0,
      vy: 0,
      state: 'wait',
      winner: null,
      delay: wait + index * 0.28,
      legs,
      at: 0,
      target,
    };
  }

  private _roll(gold: Shot, dt: number) {
    if (gold.state === 'in') return;
    if (gold.state === 'wait') {
      gold.delay -= dt;
      if (gold.delay > 0) return;
      gold.state = 'fall';
      this.events.push({ type: 'gold', gold });
    }
    const leg = gold.legs[gold.at];
    if (!follow(gold, leg, dt)) return;
    gold.at++;
    if (leg.hit === 'peg') this.events.push({ type: 'bounce', gold, kind: 'peg', top: null });
    else if (leg.hit === 'rim') {
      gold.state = 'rim';
      const top = this.tops.find((t) => t.slot === leg.slot) ?? null;
      this.events.push({ type: 'bounce', gold, kind: 'rim', top });
    }
    if (gold.at < gold.legs.length) return;
    const top = gold.target;
    gold.state = 'in';
    gold.winner = top;
    gold.vx = gold.vy = 0;
    top.gold++;
    this.events.push({ type: 'jackpot', gold, top });
  }

  // --- 공개와 순위 ---

  private _tell(dt: number) {
    if (this._wait > 0) {
      this._wait -= dt;
      if (this._wait > 0) return;
    }
    const next = this._story!.next(dt);
    if (next.done) this._story = null;
    else this._wait = next.value;
  }

  /** 금구슬 뒤의 차례. yield 는 기다릴 초이고, 돌아오는 값은 그 틱의 dt */
  private *_show(): Generator<number, void, number> {
    yield HOLD;
    this.phase = 'reveal';
    this.events.push({ type: 'reveal' });
    yield FADE;

    const most = Math.max(...this.tops.map((top) => top.count));
    for (const top of this.tops) if (!top.count) this.events.push({ type: 'stop', top });
    // 빠르게 세다가 끝이 가까울수록 느려진다. 느려지는 몫(약 1.9초)을 빼고 나머지를 고르게 나눈다.
    const quick = clamp((TALLY - 1.9) / most, 0.06, 0.12);
    for (let step = 1; step <= most; step++) {
      yield quick + 0.55 * Math.exp((step - most) / 3);
      for (const top of this.tops) if (top.count >= step) top.shown++;
      this.events.push({ type: 'tally', step });
      for (const top of this.tops) if (top.count === step) this.events.push({ type: 'stop', top });
    }

    // 은구슬이 적은 사람부터 금구슬을 얹는다.
    for (const top of shuffle(this.tops.filter((t) => t.gold)).sort((a, b) => a.count - b.count)) {
      yield BONUS_GAP;
      top.shown += top.gold * GOLD_WORTH;
      this.events.push({ type: 'bonus', top });
    }

    for (let tied = this._tied(); tied; tied = this._tied()) {
      yield BONUS_GAP;
      this.events.push({ type: 'tie', tops: tied });
      yield TIE_WAIT;
      const top = tied[int(0, tied.length - 1)];
      this.extra = { top, t: 0 };
      for (let past = 0; past < EXTRA_FALL; ) {
        past += yield 0;
        this.extra.t = Math.min(1, past / EXTRA_FALL);
      }
      this.extra = null;
      top.count++;
      top.shown++;
      this.events.push({ type: 'extra', top });
    }

    yield OUT_WAIT;
    this._rank();
    yield DONE_WAIT;
    this._done();
  }

  private _people() {
    return this.tops.filter((top) => !top.dummy);
  }

  /** 당첨 구간의 위나 아래 경계에 걸친 동점자들. 없으면 null */
  private _tied() {
    const people = this._people();
    const scores = people.map(scoreOf).sort((a, b) => b - a);
    for (const cut of [this._above, this._last]) {
      if (cut > 0 && cut < people.length && scores[cut - 1] === scores[cut]) {
        return people.filter((top) => scoreOf(top) === scores[cut]);
      }
    }
    return null;
  }

  /** 합계가 많은 순. 경계 밖의 동점은 무작위 */
  private _rank() {
    const order = shuffle(this._people()).sort((a, b) => scoreOf(b) - scoreOf(a));
    for (const top of [...order, ...this.tops.filter((t) => t.dummy)]) {
      top.state = 'out';
      top.vx = top.hope = 0;
      this.events.push({ type: 'out', top, rank: top.dummy ? 0 : order.indexOf(top) + 1 });
    }
  }

  private _done() {
    this.done = true;
    this.events.push({ type: 'done' });
  }
}
