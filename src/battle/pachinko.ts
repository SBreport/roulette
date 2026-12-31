// 구슬 받기의 규칙. 못판 위에서 쏟아진 구슬을 머리 위 바구니로 받는다. 놓친 구슬은 바닥에 떨어져 사라진다.
// 뛰어다니기와 고정(still) 두 가지다. 고정은 제자리에서 바구니만 조금씩 움직인다.
// 빠르기와 시작 자리, 못판의 범퍼 자리는 판마다 무작위라 누구에게나 똑같다.
// 화면은 pachinkoView.ts 가 맡는다.

export type PachinkoEntry = { name: string; hue: number };

/** 길이 단위는 사람 그림의 한 칸(키 약 28). 못판은 왼쪽 위가 (0,0), 발 디디는 바닥이 y=tall */
export const PITCH = 26; // 줄 설 때 한 사람 몫의 가장 좁은 폭
/** 바구니 주둥이의 반폭과, 바닥에서 주둥이까지의 높이 */
export const HALF = 11;
export const REACH = 40;
/** 금구슬 하나가 치는 은구슬 수 */
export const GOLD_WORTH = 10;
/** 구슬 반지름. 못판의 배율 k 를 곱해 쓴다 */
export const BALL = 2;
export const GOLD_BALL = 4.2;

export type Catcher = {
  id: number; // 참가자는 명단의 번호, 꽝은 음수
  name: string;
  hue: number;
  dummy: boolean;
  /** 끝에 순위가 정해질 때까지 모두 in */
  state: 'in' | 'out';
  /** 줄 설 때의 자리. 왼쪽부터 0. 판을 만들 때 섞고, 구슬이 그치면 서 있는 차례대로 다시 매긴다 */
  slot: number;
  /** 바구니 가운데의 가로 자리 */
  x: number;
  vx: number;
  /** 받은 은구슬 수 */
  count: number;
  /** 받은 금구슬 수 */
  gold: number;
  /** 지금까지 공개된 합계. reveal 전에는 0 */
  shown: number;
  /** 노리는 구슬이 다가온 정도 0~1. 까치발을 들고 뻗는다 */
  hope: number;
  /** out 뒤 흐른 시간 */
  gone: number;
};

/** rail 은 천장을 따라 쏘아지는 중, fall 은 못 사이, miss 는 놓쳐서 바닥에 떨어지는 중 */
export type Ball = {
  id: number;
  state: 'rail' | 'fall' | 'miss';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
};

export type Gold = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  /** wait 은 아직 안 나옴, fall 은 못 사이, rim 은 바구니 테두리 위를 튀는 중, in 은 들어감 */
  state: 'wait' | 'fall' | 'rim' | 'in';
  /** 들어간 뒤에만 있다 */
  winner: Catcher | null;
};

export const scoreOf = (top: Catcher) => top.count + top.gold * GOLD_WORTH;

export type Peg = { x: number; y: number };
/** 못판의 장치. 범퍼는 세게 튕기고, 바람개비는 돌면서 구슬을 채 간다 */
export type Bumper = { x: number; y: number; r: number; hit: number }; // hit 은 맞은 뒤 흐른 시간
export type Wheel = { x: number; y: number; r: number; angle: number; spin: number };

export type PachinkoEvent =
  | { type: 'count'; n: number }
  /** 구슬이 쏟아지기 시작한다 */
  | { type: 'pour' }
  /** 못·범퍼·바람개비에 튕겼다. 많으므로 소리 쪽에서 솎는다 */
  | { type: 'ting'; kind: 'peg' | 'bumper' | 'wheel' }
  | { type: 'catch'; top: Catcher }
  /** 바닥에 떨어졌다. near 는 아깝게 놓친 사람 */
  | { type: 'miss'; near: Catcher | null }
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
  /** 추가 구슬이 이 사람 위에서 튕겨 나갔다. step 은 1부터 */
  | { type: 'hop'; top: Catcher; step: number }
  | { type: 'extra'; top: Catcher }
  /** 순위 확정. 꽝은 rank 0 */
  | { type: 'out'; top: Catcher; rank: number }
  | { type: 'done' };

const COUNT_GAP = 0.7;
/** 한 사람 몫으로 초당 쏘는 구슬 수. POUR 초 동안 쏟고 끝으로 갈수록 SPEEDUP 만큼 빨라진다 */
const RATE = 2.9;
const RATE_STILL = 1.65;
const POUR = 10;
const SPEEDUP = 0.5;
const MOST_BALLS = 300;
/** 소나기: 이만큼의 구슬이 한곳(폭의 SPREAD 배 안)에 몰려 떨어지고, 자리는 SPOT 초마다 옮겨 간다 */
const SHOWER = 0.6;
const SPREAD = 0.14;
const SPOT = [1.3, 2.4];
/** 달리는 빠르기와 순발력, 이 높이 안의 구슬만 보고 노린다 */
const RUN = 105;
const ACCEL = 900;
const SIGHT = 95;
/** 고정일 때 바구니가 움직이는 빠르기와, 제자리에서 벗어나는 최대 거리 */
const LEAN = 40;
const LEAN_FAR = 9;
/** 서로 이보다 가까우면 밀려난다. 몸 폭의 절반쯤 */
const PERSONAL = 13;
/** 공개: 마지막 금구슬 뒤 멈칫, 줄 서는 시간, 투명해지는 시간, 은구슬을 세는 시간, 금구슬·동점·순위 사이 */
const HOLD = 0.7;
const LINE_UP = 0.8;
const FADE = 0.8;
const TALLY = 4.1;
const BONUS_GAP = 0.8;
const TIE_WAIT = 0.6;
const OUT_WAIT = 0.5;
const DONE_WAIT = 1.2;
/** 못판의 치수. 모두 배율 k 를 곱한다. 못판 높이가 BOARD 일 때 k=1 */
const BOARD = 350;
const PEG_Y = 46;
const PEG_X = 20;
const PEG_GAP = 17;
const PIN = 1.5;
/** 못판만 거치면 벽 쪽에 구슬이 몰린다. 떨어질 자리를 고르게 뽑아 두고 그쪽으로 살짝 당긴다 */
const PULL = 16;
const GRAVITY = 330;
const TOP_SPEED = 340;
const CELL = 20;
/** 천장 모서리의 둥근 정도 */
export const CORNER = 36;
/** 마지막 못과 주둥이 사이. 사람들이 보고 뛰어올 틈이다 */
const GAP = 50;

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
/** 벽에서 접는다 */
const fold = (x: number, width: number) => {
  const m = ((x % (2 * width)) + 2 * width) % (2 * width);
  return m > width ? 2 * width - m : m;
};

/** 바구니 테두리 사이를 뛰는 포물선. 닿을 사람이 움직이므로 끝점은 매번 다시 잰다 */
type Hop = { x0: number; y0: number; t: number; dur: number; up: number; who: Catcher; side: number };
type Drop = Ball & { goal: number }; // goal 은 떨어질 가로 자리. 천장에서도 여기서 떨어져 나온다
type Shot = Gold & { delay: number; hop: Hop | null; left: number; last: boolean; target: Catcher };
/** 움직임에만 쓰는 값. 화면은 볼 필요가 없다 */
type Runner = Catcher & { want: Drop | null; think: number; pace: number; roam: number; after: Shot | null };

export class PachinkoSim {
  tops: Catcher[];
  balls: Ball[] = [];
  golds: Gold[] = [];
  events: PachinkoEvent[] = [];
  pegs: Peg[] = [];
  bumpers: Bumper[] = [];
  wheels: Wheel[] = [];
  /** 고정 모드인가 */
  readonly still: boolean;
  running = false;
  done = false;
  phase: 'ready' | 'count' | 'pour' | 'gold' | 'reveal' = 'ready';
  /** 동점을 가르는 구슬이 from 에게서 top 에게 뛰는 중. t 는 0~1, 처음 떨어질 때 from 은 null */
  extra: { from: Catcher | null; top: Catcher; t: number } | null = null;
  width = 0;
  tall = BOARD;
  slots = 0;
  pitch = PITCH;
  /** 못판의 배율. 못판이 높으면 못·구슬·중력이 함께 커져 떨어지는 시간이 같다 */
  k = 1;

  private _runners: Runner[];
  private _balls: Drop[] = [];
  private _shots: Shot[] = [];
  private _count = 3;
  private _wait = 0;
  private _time = 0; // 쏟기 시작한 뒤
  private _spawn = 0;
  private _spot = { x: 0, left: 0 };
  private _ids = 0;
  private _above = 0;
  private _last = 0;
  private _story: Generator<number, void, number> | null = null; // 금구슬 뒤의 공개
  private _cells: Peg[][] = [];
  private _cols = 1;
  private _shift = Math.random(); // 범퍼 자리를 판마다 옆으로 민다. 그 밑의 자리만 손해 보지 않게

  constructor(entries: PachinkoEntry[], dummies: number, still = false) {
    this.still = still;
    const all = [
      ...entries.map((entry, id) => ({ id, name: entry.name, hue: entry.hue, dummy: false })),
      ...Array.from({ length: dummies }, (_, i) => ({ id: -1 - i, name: '꽝', hue: 0, dummy: true })),
    ];
    this.slots = all.length;
    const slots = shuffle(all.map((_, i) => i));
    this._runners = all.map((who, i) => ({
      ...who,
      state: 'in' as const,
      slot: slots[i],
      x: 0,
      vx: 0,
      count: 0,
      gold: 0,
      shown: 0,
      hope: 0,
      gone: 0,
      want: null,
      think: 0,
      pace: rand(0.7, 1.3), // 오늘의 몸 상태
      roam: 0,
      after: null,
    }));
    this.tops = this._runners;
    this.fit(0, BOARD);
  }

  /** 구슬이 쏟아지기 전까지 화면 모양에 맞춘다. 폭은 줄 설 자리보다 좁아지지 않고, 너무 휑하지도 않게 */
  fit(width: number, tall: number) {
    if (this.phase !== 'ready' && this.phase !== 'count') return;
    const least = Math.max(5, this.slots) * PITCH;
    const wide = clamp(width, least, least * 1.5);
    const high = clamp(tall, 220, 1200);
    if (this.pegs.length && Math.abs(wide - this.width) < 2 && Math.abs(high - this.tall) < 2) return;
    this.width = wide;
    this.tall = high;
    this.k = high / BOARD;
    this.pitch = wide / Math.max(1, this.slots);
    for (const top of this._runners) top.x = top.roam = (top.slot + 0.5) * this.pitch;
    this._build();
  }

  get mouth() {
    return this.tall - REACH;
  }

  /** 천장. 양 끝이 둥글다 */
  roof(x: number) {
    const r = CORNER * this.k;
    const in_ = Math.min(x, this.width - x);
    return in_ >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - in_) ** 2));
  }

  start(above: number, last: number) {
    if (this.running) return;
    this.running = true;
    this._above = above;
    this._last = last;
    if (this._people().length < 2) {
      this._rank();
      this._done();
    } else this._countdown();
  }

  step(realDt: number) {
    // 긴 프레임에도 순서가 어긋나지 않게 잘게 나눈다.
    for (let rest = realDt; rest > 1e-9; rest -= 0.01) this._tick(Math.min(rest, 0.01));
  }

  private _tick(dt: number) {
    if (!this.running) return;
    for (const top of this.tops) if (top.state === 'out') top.gone += dt;
    for (const wheel of this.wheels) wheel.angle += wheel.spin * dt;
    for (const bumper of this.bumpers) bumper.hit += dt;
    this._flow(dt);
    if (this.phase === 'pour' || (this.phase === 'gold' && !this._story)) this.still ? this._lean(dt) : this._run(dt);
    if (this.done) return;
    if (this._story) this._tell(dt);
    else if (this.phase === 'count') {
      this._wait -= dt;
      if (this._wait > 0) return;
      this.events.push({ type: 'count', n: --this._count });
      this._wait = COUNT_GAP;
      if (this._count === 0) {
        this.phase = 'pour';
        this.events.push({ type: 'pour' });
      }
    } else if (this.phase === 'pour') this._fill(dt);
    else if (this.phase === 'gold') this._gold(dt);
  }

  private _countdown() {
    this.phase = 'count';
    this._count = 3;
    this._wait = COUNT_GAP;
    this.events.push({ type: 'count', n: 3 });
  }

  /** 못과 범퍼, 바람개비를 폭과 높이에 맞춰 박는다 */
  private _build() {
    const { k, width } = this;
    const parts = Math.max(1, Math.round(width / (270 * k)));
    const w = width / parts;
    this.bumpers = [];
    this.wheels = [];
    const low = this.mouth - GAP;
    const at = (part: number) => PEG_Y * k + (low - PEG_Y * k) * part;
    const put = (part: number, r: number) =>
      clamp(((part + this._shift) % parts) * w, (r + 9) * k, width - (r + 9) * k);
    for (let i = 0; i < parts; i++) {
      for (const [x, y, r] of [
        [0.26, 0.22, 8],
        [0.74, 0.22, 8],
        [0.5, 0.45, 9],
      ])
        this.bumpers.push({ x: put(i + x, r), y: at(y), r: r * k, hit: 9 });
      for (const [x, spin] of [
        [0.28, 3.2],
        [0.72, -3.2],
      ])
        this.wheels.push({ x: put(i + x, 11), y: at(0.68), r: 11 * k, angle: 0, spin });
    }
    this.pegs = [];
    const cols = Math.max(4, Math.round(width / (PEG_X * k)));
    const step = width / cols;
    for (let row = 0; PEG_Y * k + row * PEG_GAP * k <= low; row++) {
      const y = (PEG_Y + row * PEG_GAP) * k;
      for (let i = row % 2 ? 0.5 : 1; i < cols; i++) {
        const x = i * step;
        const near = [...this.bumpers, ...this.wheels].some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 9 * k);
        if (!near && y > this.roof(x) + 14 * k) this.pegs.push({ x, y });
      }
    }
    // 구슬이 있는 격자 하나만 보면 되게, 금구슬까지 닿을 수 있는 격자마다 넣어 둔다.
    const cell = CELL * k;
    const reach = (PIN + GOLD_BALL) * k;
    this._cols = Math.ceil(width / cell) + 1;
    this._cells = Array.from({ length: this._cols * (Math.ceil(this.tall / cell) + 1) }, () => []);
    for (const peg of this.pegs) {
      for (let cy = Math.floor((peg.y - reach) / cell); cy <= Math.floor((peg.y + reach) / cell); cy++) {
        for (let cx = Math.floor((peg.x - reach) / cell); cx <= Math.floor((peg.x + reach) / cell); cx++) {
          if (cx >= 0 && cx < this._cols) this._cells[cy * this._cols + cx]?.push(peg);
        }
      }
    }
  }

  // --- 쏟기와 구슬 ---

  private _fill(dt: number) {
    this._time += dt;
    if (this._time >= POUR) {
      // 마지막 한 알까지 받고 나서 금구슬로 넘어간다.
      if (!this._balls.some((ball) => ball.state !== 'miss')) this._hush();
      return;
    }
    this._spot.left -= dt;
    if (this._spot.left <= 0) this._spot = { x: rand(0, this.width), left: rand(SPOT[0], SPOT[1]) };
    // 고정은 칸이 넓으면 바구니가 막지 못하는 틈도 넓으므로 그만큼 더 붓는다.
    const rate = this.still ? RATE_STILL * Math.max(1, this.pitch / (2 * HALF + LEAN_FAR)) : RATE;
    this._spawn += dt * rate * this.slots * (1 + SPEEDUP * (this._time / POUR - 0.5));
    while (this._spawn >= 1) {
      this._spawn--;
      if (this._balls.length >= MOST_BALLS) continue;
      // 벽을 넘는 몫은 반대쪽 끝에 떨어뜨린다. 접으면 끝자리만 들쭉날쭉해진다.
      const near = this._spot.x + (1 + rand(-SPREAD, SPREAD)) * this.width;
      const goal = Math.random() < SHOWER ? near % this.width : rand(0, this.width);
      // 오른쪽 벽에서 쏘아 올려 천장을 타고 왼쪽으로 달리다 goal 에서 떨어진다.
      const x = this.width - 0.5;
      this._balls.push({
        id: this._ids++,
        state: 'rail',
        x: x - rand(0, 0.02) * this.width,
        y: this.roof(x),
        vx: -this.width * rand(1.5, 1.9),
        vy: 0,
        age: 0,
        goal: clamp(goal, 3 * this.k, x - 3 * this.k),
      });
    }
    this.balls = this._balls;
  }

  private _flow(dt: number) {
    let gone = false;
    const { mouth, tall } = this;
    const low = mouth - GAP + 4 * this.k;
    for (const ball of this._balls) {
      const was = ball.y;
      if (ball.state === 'rail') this._slide(ball, dt);
      else if (ball.state === 'fall') {
        ball.vx += (ball.goal - ball.x) * PULL * dt;
        this._bounce(ball, dt, BALL * this.k, 1);
        // 마지막 못을 벗어나면 뽑아 둔 자리로 간다. 못에서 흩어진 만큼 끝자리만 몰리거나 비는 일이 없게.
        if (ball.y >= low && ball.y < mouth) {
          ball.vx = clamp((ball.goal - ball.x) / Math.max(0.01, this._land(ball).t), -240 * this.k, 240 * this.k);
        }
        if (was < mouth && ball.y >= mouth && this._catch(ball)) gone = true;
      } else {
        ball.age += dt;
        ball.vy += 420 * dt;
        ball.x = clamp(ball.x + ball.vx * dt, 0, this.width);
        ball.y += ball.vy * dt;
        if (ball.y > tall - 1.5) {
          ball.y = tall - 1.5;
          ball.vy *= -0.45;
          ball.vx *= 0.7;
        }
        if (ball.age >= 0.9) gone = true;
      }
    }
    if (!gone) return;
    this._balls = this._balls.filter((ball) => ball.age >= 0 && (ball.state !== 'miss' || ball.age < 0.9));
    this.balls = this._balls;
  }

  /** 천장을 타고 달린다 */
  private _slide(ball: Drop, dt: number) {
    ball.x = Math.max(ball.goal, ball.x + ball.vx * dt);
    ball.y = this.roof(ball.x) + BALL * this.k;
    if (ball.x > ball.goal) return;
    ball.state = 'fall';
    ball.vx = rand(-40, 40) * this.k;
  }

  /** 못판의 물리. 무엇에 튕겼으면 true */
  private _bounce(ball: Ball | Gold, dt: number, r: number, slow: number) {
    const { k, width } = this;
    let hit = false;
    const ting = (kind: 'peg' | 'bumper' | 'wheel') => {
      hit = true;
      if (slow === 1) this.events.push({ type: 'ting', kind });
    };
    ball.age += dt;
    ball.vy += GRAVITY * slow * k * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    // 끼여서 오래 걸리는 구슬은 그냥 떨어진다.
    if (ball.age < 6) {
      const cell = this._cells[Math.floor(ball.y / (CELL * k)) * this._cols + Math.floor(ball.x / (CELL * k))];
      for (const peg of cell ?? []) {
        if (!this._hit(ball, peg.x, peg.y, PIN * k + r, rand(0.5, 0.65))) continue;
        ball.vx += rand(-9, 9) * k;
        ting('peg');
      }
      for (const bumper of this.bumpers) {
        if (!this._hit(ball, bumper.x, bumper.y, bumper.r + r, 0.6)) continue;
        const d = Math.hypot(ball.x - bumper.x, ball.y - bumper.y) || 1;
        ball.vx += ((ball.x - bumper.x) / d) * 70 * k;
        ball.vy += ((ball.y - bumper.y) / d) * 70 * k;
        bumper.hit = 0;
        ting('bumper');
      }
      for (const wheel of this.wheels) {
        if (!this._hit(ball, wheel.x, wheel.y, wheel.r + r, 0.5)) continue;
        ball.vx -= (ball.y - wheel.y) * wheel.spin * 0.9;
        ball.vy += (ball.x - wheel.x) * wheel.spin * 0.9;
        ting('wheel');
      }
    }
    if (ball.x < r || ball.x > width - r) {
      ball.x = clamp(ball.x, r, width - r);
      ball.vx *= -0.6;
    }
    const roof = this.roof(ball.x) + r;
    if (ball.y < roof) {
      ball.y = roof;
      ball.vy = Math.abs(ball.vy) * 0.5;
    }
    const speed = Math.hypot(ball.vx, ball.vy) / (TOP_SPEED * k);
    if (speed > 1) {
      ball.vx /= speed;
      ball.vy /= speed;
    }
    return hit;
  }

  private _hit(ball: Ball | Gold, x: number, y: number, reach: number, bounce: number) {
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
    return into < -12 * this.k;
  }

  /** 주둥이 높이를 지나는 순간. 가운데가 더 가까운 사람이 받는다 */
  private _catch(ball: Drop) {
    let top: Catcher | null = null;
    let gap = HALF + 9;
    for (const it of this.tops) {
      const d = Math.abs(it.x - ball.x);
      if (d < gap) {
        gap = d;
        top = it;
      }
    }
    if (top && gap < HALF) {
      top.count++;
      ball.age = -1; // _flow 가 지운다
      this.events.push({ type: 'catch', top });
      return true;
    }
    ball.state = 'miss';
    ball.age = 0;
    ball.vx *= 0.4;
    this.events.push({ type: 'miss', near: top });
    return false;
  }

  // --- 뛰어다니기 ---

  /** 구슬이 주둥이 높이에 닿을 자리와 남은 시간. 못에 또 맞으면 달라진다 */
  private _land(ball: Ball) {
    const g = GRAVITY * this.k;
    const t = (Math.sqrt(ball.vy * ball.vy + 2 * g * Math.max(0, this.mouth - ball.y)) - ball.vy) / g;
    return { x: fold(ball.x + ball.vx * t, this.width), t };
  }

  private _run(dt: number) {
    const crowd = this.phase === 'gold' && this._shots.length > 0;
    const seen: { ball: Drop; x: number; t: number }[] = [];
    if (!crowd) {
      const from = this.mouth - SIGHT * Math.sqrt(this.k);
      for (const ball of this._balls) {
        if (ball.state === 'fall' && ball.y > from && ball.y < this.mouth) seen.push({ ball, ...this._land(ball) });
      }
    }
    // 명단 순서가 먼저 고르는 순서가 되지 않게 매번 섞는다.
    for (const top of shuffle(this._runners.slice())) {
      const speed = RUN * top.pace * Math.sqrt(this.k);
      let goal = top.x;
      let hope = 0;
      if (crowd) {
        const gold = top.after;
        goal = this._huddle(top);
        if (gold && gold.state !== 'in') hope = 1 - Math.abs(gold.x - top.x) / 40;
      } else {
        top.think -= dt;
        let aim = seen.find((it) => it.ball === top.want);
        if (!aim && top.think <= 0) {
          aim = this._pick(top, seen, speed);
          top.want = aim?.ball ?? null;
          top.think = rand(0.05, 0.16);
          if (!aim && Math.abs(top.roam - top.x) < 6) top.roam = this._wander(top);
        }
        goal = aim ? aim.x : top.roam;
        if (aim) {
          top.roam = aim.x;
          hope = 1 - aim.t / 0.5;
        }
      }
      const want = clamp((goal - top.x) * 9, -speed, speed);
      top.vx += clamp(want - top.vx, -ACCEL * dt, ACCEL * dt);
      top.x = clamp(top.x + top.vx * dt, HALF, this.width - HALF);
      top.hope += (clamp(hope, 0, 1) - top.hope) * (1 - Math.exp(-dt * 10));
    }
    // 겹치면 살살 밀어낸다. 스쳐 지나가는 것은 막지 않는다.
    const line = this._runners.slice().sort((a, b) => a.x - b.x);
    for (let i = 1; i < line.length; i++) {
      const push = (PERSONAL - (line[i].x - line[i - 1].x)) * 4 * dt;
      if (push <= 0) continue;
      line[i].x = Math.min(this.width - HALF, line[i].x + push);
      line[i - 1].x = Math.max(HALF, line[i - 1].x - push);
    }
  }

  /** 고정: 제 칸에 떨어질 구슬 쪽으로 바구니만 내민다 */
  private _lean(dt: number) {
    const reach = clamp(this.pitch / 2 - HALF, 0, LEAN_FAR);
    const next: ({ x: number; t: number } | undefined)[] = [];
    for (const ball of this._balls) {
      if (ball.state !== 'fall' || ball.y < this.mouth - GAP * 1.5 || ball.y >= this.mouth) continue;
      const it = this._land(ball);
      const slot = Math.min(this.slots - 1, Math.floor(it.x / this.pitch));
      if (!next[slot] || it.t < next[slot].t) next[slot] = it;
    }
    for (const top of this.tops) {
      const center = (top.slot + 0.5) * this.pitch;
      const aim = next[top.slot];
      const to = clamp(aim?.x ?? center, center - reach, center + reach);
      const move = clamp(to - top.x, -LEAN * dt, LEAN * dt);
      top.x += move;
      top.vx = move / dt;
      let hope = aim ? 1 - aim.t / 0.5 : 0;
      for (const gold of this._shots)
        if (gold.state === 'fall' || gold.state === 'rim')
          hope = Math.max(hope, 1 - Math.abs(gold.x - top.x) / (this.pitch * 2));
      top.hope += (clamp(hope, 0, 1) - top.hope) * (1 - Math.exp(-dt * 8));
    }
  }

  /** 닿을 수 있고 아무도 노리지 않는 구슬 가운데 가까운 것 */
  private _pick(top: Runner, seen: { ball: Drop; x: number; t: number }[], speed: number) {
    let best: (typeof seen)[number] | undefined;
    let least = Number.POSITIVE_INFINITY;
    for (const it of seen) {
      const far = Math.abs(it.x - top.x);
      if (far - HALF > speed * it.t || this._runners.some((other) => other.want === it.ball)) continue;
      const cost = it.t + far / speed + rand(0, 0.15);
      if (cost < least) {
        least = cost;
        best = it;
      }
    }
    return best;
  }

  /** 노릴 것이 없으면 아직 높이 있는 구슬 밑으로 가 본다 */
  private _wander(top: Runner) {
    const high = this._balls.filter((ball) => ball.state === 'fall' && Math.abs(ball.x - top.x) < 110);
    const x = high.length ? high[int(0, high.length - 1)].x : top.x + rand(-45, 45);
    return clamp(x, HALF, this.width - HALF);
  }

  /** 금구슬 밑에 어깨를 맞대고 몰린다 */
  private _huddle(top: Runner) {
    const gold = top.after;
    if (!gold || gold.state === 'in') return top.x;
    const pals = this._pals(gold);
    const half = (pals.length * PERSONAL) / 2;
    const room = Math.max(half + HALF / 2, 0);
    const center = this.width > room * 2 ? clamp(gold.x, room, this.width - room) : this.width / 2;
    return center + (pals.indexOf(top) + 0.5) * PERSONAL - half;
  }

  /** 이 금구슬을 쫓는 사람들. 왼쪽부터 */
  private _pals(gold: Shot) {
    return this._runners.filter((it) => this.still || it.after === gold).sort((a, b) => a.x - b.x);
  }

  // --- 금구슬 ---

  private _goldCount() {
    return clamp(Math.round(this.slots / 5), 1, 4);
  }

  /** 구슬을 끊는다 */
  private _hush() {
    this.phase = 'gold';
    this._wait = 0.7;
    this.events.push({ type: 'hush', golds: this._goldCount() });
  }

  private _gold(dt: number) {
    if (!this._shots.length) {
      this._wait -= dt;
      if (this._wait > 0) return;
      // 서 있는 자리에 따라 금구슬이 잘 가지 않게, 받을 사람은 모두에게서 똑같은 확률로 먼저 뽑는다.
      const winners = shuffle(this._runners.slice()).slice(0, this._goldCount());
      const strips = shuffle(winners.map((_, i) => i));
      this._shots = winners.map((target, i) => ({
        id: this._ids++,
        // 고정은 사람이 따라올 수 없으므로 받을 사람 근처로 떨어뜨린다.
        x: this.still
          ? clamp(target.x + rand(-0.22, 0.22) * this.width, 6 * this.k, this.width - 6 * this.k)
          : ((strips[i] + rand(0.2, 0.8)) / winners.length) * this.width,
        y: GOLD_BALL * this.k,
        vx: rand(-30, 30) * this.k,
        vy: 0,
        age: 0,
        state: 'wait' as const,
        winner: null,
        delay: 0.2 + i * 0.25,
        hop: null,
        left: i === winners.length - 1 ? int(4, 6) : int(1, 3),
        last: i === winners.length - 1,
        target,
      }));
      this.golds = this._shots;
      for (const gold of this._shots) gold.y += this.roof(gold.x);
      this._follow(shuffle(this._runners.slice()));
    }
    for (const gold of this._shots) this._roll(gold, dt);
    if (this._shots.every((gold) => gold.state === 'in')) this._story = this._show();
  }

  /** 아직 안 들어간 금구슬에 고르게 붙는다. 받을 사람은 제 것을 쫓는다 */
  private _follow(tops: Runner[]) {
    const open = this._shots.filter((gold) => gold.state !== 'in');
    let at = 0;
    for (const top of tops) {
      if (top.gold) top.after = null;
      else top.after = open.find((gold) => gold.target === top) ?? open[at++ % Math.max(1, open.length)] ?? null;
    }
  }

  private _roll(gold: Shot, dt: number) {
    if (gold.state === 'in') return;
    if (gold.state === 'wait') {
      gold.delay -= dt;
      if (gold.delay > 0) return;
      gold.state = 'fall';
      this.events.push({ type: 'gold', gold });
    }
    const rim = this.mouth - GOLD_BALL;
    if (!gold.hop) {
      if (this._bounce(gold, dt, GOLD_BALL * this.k, 0.8))
        this.events.push({ type: 'bounce', gold, kind: 'peg', top: null });
      if (gold.y < this.mouth - GAP + 12) return;
      // 못을 벗어나면 가장 가까운 사람의 테두리로
      const near = this._pals(gold).sort((a, b) => Math.abs(a.x - gold.x) - Math.abs(b.x - gold.x))[0];
      const dur = Math.min(0.4, (0.8 * (rim - gold.y)) / Math.max(1, gold.vy));
      this._leap(gold, near, Math.sign(gold.x - near.x) || 1, dur, -gold.vy * dur);
    }
    const hop = gold.hop!;
    hop.t += dt;
    const s = Math.min(1, hop.t / hop.dur);
    const x1 = hop.who.x + hop.side * HALF;
    const y1 = hop.side ? rim : this.mouth + 4;
    const fallen = y1 - hop.y0 + hop.up;
    gold.x = clamp(hop.x0 + (x1 - hop.x0) * s, 0, this.width);
    gold.y = hop.y0 - hop.up * s + fallen * s * s;
    gold.vx = (x1 - hop.x0) / hop.dur;
    gold.vy = (2 * fallen * s - hop.up) / hop.dur;
    if (s < 1) return;
    if (!hop.side) {
      const top = gold.target;
      gold.state = 'in';
      gold.winner = top;
      gold.vx = gold.vy = 0;
      top.gold++;
      this.events.push({ type: 'jackpot', gold, top });
      this._follow(this._runners.filter((it) => it.after === gold));
      return;
    }
    gold.state = 'rim';
    this.events.push({ type: 'bounce', gold, kind: 'rim', top: hop.who });
    gold.left--;
    // 마지막은 높게 솟았다 들어간다.
    if (gold.left <= 0) return this._leap(gold, gold.target, 0, gold.last ? 1.1 : 0.7, gold.last ? 120 : 80);
    const pals = this._pals(gold);
    const at = pals.indexOf(hop.who as Runner);
    const far = Math.max(60, this.pitch * 3.1);
    const near = pals.filter((it, i) => it !== hop.who && Math.abs(i - at) <= 3 && Math.abs(it.x - gold.x) < far);
    // 받을 사람이 아직 멀면 그쪽으로 튄다.
    const off = (it: Catcher) => Math.abs(it.x - gold.target.x);
    if (off(hop.who) > far * gold.left) near.sort((a, b) => off(a) - off(b)).splice(1);
    const dur = gold.last ? 0.3 + gold.left * 0.09 : 0.36;
    this._leap(gold, near[int(0, near.length - 1)] ?? hop.who, Math.random() < 0.5 ? -1 : 1, dur, 14 + 70 * dur);
  }

  /** side 가 0 이면 바구니 속으로 */
  private _leap(gold: Shot, who: Catcher, side: number, dur: number, up: number) {
    gold.hop = { x0: gold.x, y0: gold.y, t: 0, dur, up, who, side };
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
    // 서 있는 차례 그대로 한 줄로 벌려 선다.
    const line = this._runners.slice().sort((a, b) => a.x - b.x);
    const from = line.map((top) => top.x);
    line.forEach((top, i) => (top.slot = i));
    for (let past = 0; past < LINE_UP; ) {
      const dt = yield 0;
      past += dt;
      const s = Math.min(1, past / LINE_UP);
      line.forEach((top, i) => {
        const x = from[i] + ((i + 0.5) * this.pitch - from[i]) * s * s * (3 - 2 * s);
        top.vx = s < 1 ? (x - top.x) / dt : 0;
        top.x = x;
        top.hope *= 0.95;
      });
    }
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

    for (let tied = this._tied(), round = 0; tied; tied = this._tied(), round++) {
      yield BONUS_GAP;
      this.events.push({ type: 'tie', tops: tied });
      yield TIE_WAIT;
      // 받을 사람을 똑같은 확률로 먼저 뽑는다. 튀는 길은 보여 주기만 한다. 또 동점이면 짧게.
      const top = tied[int(0, tied.length - 1)];
      const path = [top];
      for (let left = round ? 1 : int(3, 5); left > 0; left--) {
        const others = tied.filter((one) => one !== path[0]);
        path.unshift(others[int(0, others.length - 1)]);
      }
      for (const [i, to] of path.entries()) {
        if (i) this.events.push({ type: 'hop', top: path[i - 1], step: i });
        this.extra = { from: path[i - 1] ?? null, top: to, t: 0 };
        const time = i ? 0.26 + (0.2 * i) / (path.length - 1) : 0.4; // 갈수록 느려진다
        for (let past = 0; past < time; ) {
          past += yield 0;
          this.extra.t = Math.min(1, past / time);
        }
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
