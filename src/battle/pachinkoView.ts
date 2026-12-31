import { colorOf } from '../colors';
import { fontFamily } from '../data/constants';
import type { ColorTheme } from '../types/ColorTheme';
import {
  BALL,
  type Catcher,
  GOLD_BALL,
  GOLD_WORTH,
  type Gold,
  HALF,
  LOW,
  MOUTH,
  type PachinkoEvent,
  type PachinkoSim,
  scoreOf,
  TOP_H,
  TOP_W,
} from './pachinko';
import {
  type Art,
  artOf,
  canvasOf,
  drawBody,
  drawFace,
  drawLegs,
  type Face,
  type Look,
  line,
  oval,
  put,
  slab,
} from './raceArt';
import type { BattleSfx } from './sfx';
import type { BattleWinner } from './view';

// 구슬 받기 화면. 늘 밤이고 카메라는 고정이다. 위는 못판, 가운데는 물결, 아래는 바구니를 든 사람들.

type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
/** sl 은 아래 칸의 한 칸, st 는 못판의 한 칸이 화면에서 차지하는 크기 */
type Layout = { sl: number; st: number; lx: number; ly: number; tx: number; ty: number; wt: number; wave: number };
/** 사람마다의 몸짓. 값은 모두 그 일이 일어난 시각 */
type Mind = {
  got: number;
  streak: number;
  crouch: number;
  cheer: number;
  smack: number;
  face: Face;
  until: number;
};
/** 탑의 구슬 하나. y 는 바구니 위에서 잰 높이, born 은 튀어나온 시각 */
type Piece = { gold: boolean; col: number; y: number; born: number };
/** 사람마다의 탑. h 는 쌓인 높이 */
type Tower = { pieces: Piece[]; value: number; h: number; stopped: boolean };

const GOLD = '#ffd23f';
const NIGHT = '#120d24';
const LABEL = 48; // 미리 그려 두는 글자의 크기
const SAVOR = 0.6; // 끝나고 결과를 띄우기까지
const STAMP_TIME = 1;
const COUNT_LIFE = 0.68;
const FLASH_TIME = 0.15;
const RING_TIME = 0.45;
const ROOF = 22; // 못판 위의 둥근 지붕
const RAIL = 22; // 못판 오른쪽의 발사 레일
const MACHINE_W = TOP_W + RAIL + 16;
const MACHINE_H = ROOF + TOP_H;
const PIX = 4; // 구슬 그림의 곱기
const RIM = -(LOW - MOUTH); // 발끝에서 바구니 주둥이까지
const CLEAR_TIME = 0.8; // 바구니가 투명해지는 시간
const BEAD = 7.4; // 탑의 은구슬 지름. 한 줄에 셋이 바구니 폭
const FAT = BEAD * 1.5; // 폰처럼 길쭉한 화면의 은구슬 지름. 한 줄에 둘이 바구니 폭
const BIG = (BEAD * GOLD_WORTH) / 3; // 금구슬 지름은 은구슬 열 개의 높이
const POP_TIME = 0.16;
const THUD_TIME = 0.35;
const FLOAT_UP = 0.9; // +10 이 떠 있는 시간
/** 투명해진 바구니 속의 자리. 아래부터 */
const INSIDE = [5, 6, 7, 7, 6].reduce<Point[]>(
  (spots, n, row) =>
    spots.concat(
      Array.from({ length: n }, (_, i) => ({
        x: (i - (n - 1) / 2) * 3.2 + Math.sin(row * 7 + i * 3) * 0.8,
        y: 11.5 - row * 2.6 + Math.cos(row * 5 + i * 11) * 0.7,
      }))
    ),
  []
);
const GOLD_INSIDE = [
  [-4.5, 9],
  [4.5, 8],
  [0, 4],
  [-5, 1.5],
  [5.5, 2],
];
const clamp = (v: number, from = 0, to = 1) => Math.max(from, Math.min(to, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** 감쇠 진동 */
const jiggle = (t: number, decay: number, speed: number) => Math.exp(-t * decay) * Math.cos(t * speed);
const tint = (top: Catcher) => (top.dummy ? '#8d91a3' : colorOf(top.hue, 82, 56));

/** 은구슬·금구슬 하나. 한 번만 그려 두고 찍는다 */
function marble(radius: number, light: string, mid: string, dark: string, glow = 0) {
  const size = (radius + glow) * 2 * PIX;
  const [canvas, ctx] = canvasOf(size, size);
  const c = size / 2;
  const r = radius * PIX;
  if (glow) {
    const halo = ctx.createRadialGradient(c, c, r * 0.6, c, c, c);
    halo.addColorStop(0, 'rgba(255, 215, 80, 0.75)');
    halo.addColorStop(1, 'rgba(255, 190, 40, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);
  }
  const body = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
  body.addColorStop(0, light);
  body.addColorStop(0.5, mid);
  body.addColorStop(1, dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

export class PachinkoView {
  private _clock = 0;
  private _prize = { first: 1, last: 1 };
  private _count = { n: 3, life: 0 };
  private _doneFor = 0;
  private _dim = 0;
  private _flash = 0;
  private _shake = 0;
  private _heart = 0;
  private _sizzle = 0;
  private _step = -1; // 사다리에서 마지막으로 소리 낸 층
  private _uncut = 0; // 뚝 끊은 소리를 되돌릴 시각
  private _pings = 0;
  private _seated = -1; // 사다리를 다 내려온 시각
  private _gold: { since: number } | null = null;
  private _reveal = -1; // 투명해지기 시작한 시각
  private _tallied = 0; // 마지막으로 숫자가 오른 시각
  private _tie: Catcher[] = [];
  private _flashed = false;
  private _currents: { from: number; to: number; power: number; at: number; end: number }[] = [];
  private _minds = new Map<Catcher, Mind>();
  /** 순위가 정해진 사람. 꽝은 0 */
  private _ranks = new Map<Catcher, number>();
  private _towers = new Map<Catcher, Tower>();
  /** 바구니 주둥이의 화면 자리. 폴짝 뛰면 같이 움직인다 */
  private _mouths = new Map<Catcher, Point>();
  private _trails = new Map<Gold, { x: number; y: number; at: number }[]>();
  private _rings: { top: Catcher; at: number }[] = [];
  private _plus: { top: Catcher; at: number }[] = [];
  private _stamps: { top: Catcher; text: string; color: string; age: number }[] = [];
  private _labels = new Map<string, { image: HTMLCanvasElement; wide: number }>();
  private _portraits = new Map<string, ReturnType<typeof artOf>[0]>();
  private _now: Layout = { sl: 0, st: 1, lx: 0, ly: 0, tx: 0, ty: 0, wt: 0, wave: 1 };
  private _goal = 0; // 아래 칸 배율의 목표
  private _long = false; // 폰처럼 길쭉한 화면. 탑을 두 개씩 높이 쌓는다
  private _silver = marble(8, '#ffffff', '#c9d2e4', '#5d6786');
  private _golden = marble(8, '#fffbe0', '#ffd23f', '#a86a00', 8);
  private _bead = marble(8, '#fffbe0', '#ffd23f', '#a86a00'); // 빛무리 없는 금구슬
  private _basket = this._weave();
  private _glass = this._pane();
  private _machine = canvasOf(1, 1);
  private _machineKey = '';
  private _lowArt = canvasOf(1, 1);
  private _lowKey: { pegs: unknown; sl: number } = { pegs: null, sl: 0 };
  private _ladderArt = canvasOf(1, 1);
  private _ladderKey: { ladder: unknown; w: number; h: number } = { ladder: null, w: 0, h: 0 };

  constructor(
    private _sim: PachinkoSim,
    private _sfx: BattleSfx,
    private _image: (name: string) => CanvasImageSource | undefined
  ) {
    this._loud();
  }

  setPrize(first: number, last: number) {
    this._prize = { first, last };
  }

  private _loud() {
    this._uncut = 0;
    this._sfx.cut(false);
    this._sfx.hush(false);
  }

  private _mind(top: Catcher) {
    let mind = this._minds.get(top);
    if (!mind) {
      mind = { got: -9, streak: 0, crouch: -9, cheer: -9, smack: -9, face: 'smile', until: 0 };
      this._minds.set(top, mind);
    }
    return mind;
  }

  private _feel(top: Catcher, face: Face, left: number) {
    const mind = this._mind(top);
    mind.face = face;
    mind.until = this._clock + left;
  }

  // ---------------------------------------------------------------- 사건에 반응하기

  handle(event: PachinkoEvent) {
    switch (event.type) {
      case 'seated':
        this._seated = this._clock;
        for (const top of this._sim.tops) this._mind(top).got = this._clock;
        this._sfx.plop();
        break;
      case 'count':
        this._count = { n: event.n, life: COUNT_LIFE };
        this._sfx.count(event.n);
        break;
      case 'pour':
        this._gold = null;
        this._loud();
        for (const top of this._sim.tops) this._mind(top).got = this._clock;
        break;
      case 'current':
        if (this._gold) break; // 그친 뒤 마저 잠기는 구슬이 낸 것
        for (const it of this._currents) it.end = Math.min(it.end, this._clock + 0.3);
        // 오른쪽 끝을 넘는 물살은 넘은 만큼 왼쪽 끝에도 그린다.
        for (const by of event.to < this._sim.slots ? [0] : [0, this._sim.slots]) {
          const from = Math.max(0, event.from - by);
          const to = Math.min(this._sim.slots - 1, event.to - by);
          this._currents.push({ from, to, power: event.power, at: this._clock, end: Number.POSITIVE_INFINITY });
        }
        break;
      case 'ting':
        if (event.kind === 'bumper') this._sfx.thunk();
        else this._sfx.ting(event.where === 'top' ? 0.05 : 0.08);
        break;
      case 'catch':
        this._caught(event.top);
        break;
      case 'hush':
        this._gold = { since: this._clock };
        this._pings = 0;
        this._heart = 0.3;
        this._currents = [];
        for (const mind of this._minds.values()) mind.until = 0;
        // 뚝 끊었다가 바로 되살리고, 배경 쪽만 낮춘 채 둔다.
        this._sfx.cut(true);
        this._sfx.hush(true);
        this._uncut = this._clock + 0.25;
        this._sfx.clack();
        break;
      case 'bounce':
        this._sfx.goldPing(this._pings++);
        if (event.kind === 'rim') {
          this._shake = 0.12;
          this._sfx.clack();
          if (event.top) {
            this._mind(event.top).smack = this._clock;
            this._feel(event.top, 'hurt', 0.5);
          }
        }
        break;
      case 'jackpot': {
        const { top } = event;
        const mind = this._mind(top);
        mind.cheer = mind.got = this._clock;
        mind.streak = 4;
        this._feel(top, 'joy', 1.4);
        this._rings.push({ top, at: this._clock });
        this._plus.push({ top, at: this._clock });
        this._sfx.fanfare();
        break;
      }
      case 'reveal':
        this._reveal = this._clock;
        this._trails.clear();
        for (const mind of this._minds.values()) mind.until = 0;
        this._sfx.chime();
        break;
      case 'tally':
        this._sfx.tally(event.step, this._clock - this._tallied > 0.17);
        this._tallied = this._clock;
        break;
      case 'stop':
        this._tower(event.top).stopped = true;
        this._sfx.stop();
        break;
      case 'bonus':
        this._tower(event.top).stopped = false;
        this._stack(event.top, true, this._clock);
        this._feel(event.top, 'joy', 0.9);
        this._shake = 0.15;
        this._sfx.bonus();
        break;
      case 'tie':
        this._tie = event.tops;
        this._sfx.heart();
        break;
      case 'extra':
        // 물결에서 탑 위로 이미 떨어져 있으므로 바구니에서 다시 튀어나오지 않는다.
        this._stack(event.top, false, -9);
        this._sfx.tally(8, true);
        break;
      case 'out': {
        this._tie = [];
        this._ranks.set(event.top, event.rank);
        if (event.top.dummy || this._everyone()) break;
        if (this._fate(event.rank) !== '당첨') break;
        if (!this._flashed) this._flash = FLASH_TIME;
        this._flashed = true;
        this._stamps.push({ top: event.top, text: '당첨', color: '#e59a00', age: 0 });
        break;
      }
      case 'done':
        this._loud();
        this._sfx.win();
        break;
    }
  }

  private _tower(top: Catcher) {
    let tower = this._towers.get(top);
    if (!tower) this._towers.set(top, (tower = { pieces: [], value: 0, h: 0, stopped: false }));
    return tower;
  }

  /** 탑 위에 하나 얹는다. 은구슬은 한 줄에 셋씩 곧게 */
  private _stack(top: Catcher, gold: boolean, born: number) {
    const tower = this._tower(top);
    const last = tower.pieces[tower.pieces.length - 1];
    if (gold) {
      tower.pieces.push({ gold, col: 1, y: tower.h, born });
      tower.h += BIG;
      tower.value += GOLD_WORTH;
      return;
    }
    if (last && !last.gold && last.col < 2) tower.pieces.push({ gold, col: last.col + 1, y: last.y, born });
    else {
      tower.pieces.push({ gold, col: 0, y: tower.h, born });
      tower.h += BEAD;
    }
    tower.value++;
  }

  private _caught(top: Catcher) {
    const mind = this._mind(top);
    mind.streak = this._clock - mind.got < 0.6 ? mind.streak + 1 : 1;
    mind.got = this._clock;
    if (mind.streak >= 3) this._feel(top, 'joy', 0.7);
    this._sfx.catchNote();
    // 바로 옆 칸이 받으면 가끔 주저앉는다.
    for (const other of this._sim.tops) {
      if (other.state !== 'in' || Math.abs(other.slot - top.slot) !== 1 || other.hope > 0.3) continue;
      const it = this._mind(other);
      if (this._clock - it.crouch > 6 && Math.random() < 0.12) it.crouch = this._clock;
    }
  }

  /** 이 순위로 빠진 것이 무슨 뜻인가. BombView 와 같은 규칙 */
  private _fate(rank: number) {
    const { first, last } = this._prize;
    return rank >= first && rank <= last ? '당첨' : '탈락';
  }

  /** 모두에게 순위를 주는 판. 당첨 도장 대신 숫자판에 순위만 */
  private _everyone() {
    return this._prize.last - this._prize.first + 1 >= this._sim.tops.filter((top) => !top.dummy).length;
  }

  update(dt: number) {
    const sim = this._sim;
    this._clock += dt;
    this._count.life -= dt;
    this._flash = Math.max(0, this._flash - dt);
    this._shake = Math.max(0, this._shake - dt);
    if (sim.done) this._doneFor += dt;
    if (this._uncut && this._clock >= this._uncut) {
      this._uncut = 0;
      this._sfx.cut(false);
    }
    this._stamps.forEach((stamp) => (stamp.age += dt));
    this._stamps = this._stamps.filter((stamp) => stamp.age < STAMP_TIME);
    this._rings = this._rings.filter((ring) => this._clock - ring.at < RING_TIME);
    this._plus = this._plus.filter((it) => this._clock - it.at < FLOAT_UP);
    // 오른 합계만큼 바구니에서 은구슬이 튀어나온다.
    for (const top of sim.tops) {
      while (this._tower(top).value < top.shown) this._stack(top, false, this._clock);
    }
    this._currents = this._currents.filter((it) => this._clock < it.end);
    const goal = this._gold && !sim.done ? (this._reveal < 0 ? 0.6 : 0.74) : 0;
    this._dim += (goal - this._dim) * (1 - Math.exp(-dt * 9));
    if (this._goal) this._now.sl += (this._goal - this._now.sl) * (1 - Math.exp(-dt * 6));
    for (const gold of sim.golds) {
      if (gold.state !== 'fall' && gold.state !== 'rim') continue;
      let trail = this._trails.get(gold);
      if (!trail) this._trails.set(gold, (trail = []));
      trail.push({ x: gold.x, y: gold.y, at: this._clock });
      while (this._clock - trail[0].at > 0.14) trail.shift();
    }
    this._sounds(dt);
  }

  private _sounds(dt: number) {
    const sim = this._sim;
    if (sim.phase === 'ladder' && sim.ladder.progress > 0) {
      const step = Math.floor(sim.ladder.progress * 24);
      if (step !== this._step) this._sfx.trickle(step / 24);
      this._step = step;
    }
    if (this._gold && this._reveal < 0 && !sim.done && sim.golds.some((gold) => gold.state !== 'in')) {
      this._heart -= dt;
      if (this._heart <= 0) {
        this._heart = lerp(0.7, 0.3, clamp((this._clock - this._gold.since) / 6));
        this._sfx.heart();
      }
    }
    this._sizzle -= dt;
    if (this._sizzle <= 0 && !this._gold) {
      this._sizzle = 0.08 + Math.random() * 0.05;
      let hidden = 0;
      for (const ball of sim.balls) if (ball.state === 'wave') hidden++;
      if (hidden > 0) this._sfx.sizzle(clamp(hidden / 40));
    }
  }

  // ---------------------------------------------------------------- 자리잡기

  private _arrange(width: number, height: number, ui: number) {
    const sim = this._sim;
    this._long = height > width * 1.3;
    const head = 52 * ui;
    const names = 40 * ui; // 이름 두 줄
    this._goal = Math.max(0.1, Math.min((width - 8 * ui) / sim.width, (height * 0.5 - names) / LOW));
    const sl = this._now.sl || this._goal;
    const low = LOW * sl + names;
    const st = Math.max(0.1, Math.min((width - 12 * ui) / MACHINE_W, (height * 0.92 - head - low) / MACHINE_H));
    const spare = height - head - low - MACHINE_H * st;
    const wave = clamp(spare, height * 0.08, height * 0.14);
    const top = head + Math.max(0, spare - wave) / 2;
    const wt = top + MACHINE_H * st;
    this._now = {
      sl,
      st,
      lx: (width - sim.width * sl) / 2,
      ly: wt + wave,
      tx: (width - MACHINE_W * st) / 2 + 8 * st,
      ty: top + ROOF * st,
      wt,
      wave,
    };
  }

  /** 아래 칸 좌표를 화면으로 */
  private _low(x: number, y: number): Point {
    const { lx, ly, sl } = this._now;
    return { x: lx + x * sl, y: ly + y * sl };
  }

  // ---------------------------------------------------------------- 그리기

  render(ctx: Ctx, width: number, height: number, ui: number, _theme: ColorTheme, winners: BattleWinner[]) {
    const sim = this._sim;
    this._arrange(width, height, ui);
    const over = sim.done && this._doneFor > SAVOR;
    ctx.save();
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, width, height);
    if (this._shake > 0) {
      const power = (this._shake / 0.25) ** 2 * this._now.sl * 2.5;
      ctx.translate(Math.sin(this._shake * 97) * power, Math.cos(this._shake * 71) * power);
    }
    const laddering = sim.phase === 'ladder' && sim.tops.length > 1;
    const clear = this._reveal < 0 ? 0 : clamp((this._clock - this._reveal) / CLEAR_TIME);
    this._drawMachine(ctx);
    if (!laddering) this._drawBalls(ctx, true);
    if (laddering) {
      ctx.fillStyle = 'rgba(10, 6, 24, 0.66)';
      ctx.fillRect(0, 0, width, this._now.wt);
    }
    this._drawLowBoard(ctx, width, height, 1 - clear);
    if (!laddering) this._drawBalls(ctx, false);
    this._drawWaves(ctx, width);
    const veil = (alpha: number) => {
      ctx.fillStyle = `rgba(4, 2, 12, ${alpha})`;
      ctx.fillRect(-width * 0.1, -height * 0.1, width * 1.2, height * 1.2);
    };
    if (this._dim > 0.01) veil(this._dim);

    if (!laddering) {
      const squeeze = this._squeeze(ui);
      const lead = this._lead();
      const unit = (top: Catcher) => {
        this._drawCatcher(ctx, top, ui, clear);
        if (clear >= 1) this._drawTower(ctx, top, ui, squeeze, lead);
      };
      // 동점을 가를 때는 동점자만 밝게
      sim.tops.filter((top) => !this._tie.includes(top)).forEach(unit);
      if (this._tie.length) veil(0.6);
      this._tie.forEach(unit);
      this._drawExtra(ctx, squeeze);
    }
    this._drawLadder(ctx, ui);
    this._drawGolds(ctx);
    this._drawRings(ctx);
    this._drawPlus(ctx, ui);
    this._drawStamps(ctx, ui);
    ctx.restore();

    this._drawCount(ctx, width, height);
    if (over) this._drawWinners(ctx, width, height, winners);
    if (this._flash > 0) {
      ctx.fillStyle = `rgba(255, 244, 200, ${(this._flash / FLASH_TIME) * 0.7})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  /** 못판 바탕과 못은 배율이 바뀔 때만 다시 그린다. 범퍼와 바람개비만 매번 */
  private _drawMachine(ctx: Ctx) {
    const { st, tx, ty } = this._now;
    const key = `${Math.round(st * 40)}|${this._sim.topPegs.length}`;
    const [art, pen] = this._machine;
    if (key !== this._machineKey) {
      this._machineKey = key;
      art.width = Math.ceil(MACHINE_W * st);
      art.height = Math.ceil((MACHINE_H + 10) * st);
      pen.setTransform(st, 0, 0, st, 8 * st, ROOF * st);
      const right = TOP_W + RAIL;
      const dome = (grow: number, color: string) => {
        pen.fillStyle = color;
        pen.beginPath();
        pen.moveTo(-6 - grow, TOP_H + 10);
        pen.lineTo(-6 - grow, 26);
        pen.quadraticCurveTo(-6 - grow, -ROOF + 2 - grow, right / 2, -ROOF + 2 - grow);
        pen.quadraticCurveTo(right + grow, -ROOF + 2 - grow, right + grow, 26);
        pen.lineTo(right + grow, TOP_H + 10);
        pen.fill();
      };
      dome(2, '#8a6bd1');
      dome(0, '#5a478f');
      dome(-5, '#241a44');
      // 발사 레일
      line(pen, [TOP_W + 6, TOP_H + 8, TOP_W + 6, 30, TOP_W - 16, 2], 2.4, '#8d91a3');
      line(pen, [TOP_W + 16, TOP_H + 8, TOP_W + 16, 26, TOP_W - 8, -6], 2.4, '#8d91a3');
      for (let i = 0; i < 9; i++) oval(pen, 14 + i * 34, -9 + Math.abs(i - 4) * 1.6, 2.2, 2.2, GOLD);
      for (const { x, y } of this._sim.topPegs) {
        oval(pen, x, y + 0.7, 2, 2, '#120d24');
        oval(pen, x, y, 1.8, 1.8, '#d9b45a');
        oval(pen, x - 0.5, y - 0.6, 0.7, 0.7, '#fff3c4');
      }
    }
    ctx.drawImage(art, tx - 8 * st, ty - ROOF * st);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(st, st);
    for (const { x, y, r, hit } of this._sim.bumpers) {
      const pop = Math.max(0, 1 - hit / 0.18);
      const k = 1 + pop * 0.22;
      oval(ctx, x, y, r * k, r * k, '#33262b');
      oval(ctx, x, y, r * k - 1.4, r * k - 1.4, pop > 0.3 ? '#fff3b0' : '#ff6b6b');
      oval(ctx, x, y, r * 0.45, r * 0.45, '#ffd23f');
    }
    for (const { x, y, r, angle } of this._sim.wheels) {
      for (const turn of [angle, angle + Math.PI / 2]) {
        const dx = Math.cos(turn) * r;
        const dy = Math.sin(turn) * r;
        line(ctx, [x - dx, y - dy, x + dx, y + dy], 4, '#33262b');
        line(ctx, [x - dx, y - dy, x + dx, y + dy], 2.2, '#4ecb8f');
      }
      oval(ctx, x, y, 2.6, 2.6, '#f4f8ff');
    }
    ctx.restore();
  }

  /** 위(못판) 또는 아래(칸) 구슬 */
  private _drawBalls(ctx: Ctx, top: boolean) {
    const { sl, st, lx, ly, tx, ty } = this._now;
    const k = top ? st : sl;
    const x0 = top ? tx : lx;
    const y0 = top ? ty : ly;
    const size = Math.max(3, BALL * 2.5 * k);
    for (const ball of this._sim.balls) {
      if (top ? ball.state !== 'top' : ball.state !== 'low' && ball.state !== 'miss') continue;
      if (ball.state === 'miss') ctx.globalAlpha = 0.45;
      ctx.drawImage(this._silver, x0 + ball.x * k - size / 2, y0 + ball.y * k - size / 2, size, size);
      ctx.globalAlpha = 1;
    }
  }

  private _drawLowBoard(ctx: Ctx, width: number, height: number, pegAlpha: number) {
    const { sl, lx, ly } = this._now;
    const { pegs, width: wide, slots, pitch } = this._sim;
    const floor = ly + LOW * sl;
    ctx.fillStyle = '#2a2050';
    ctx.fillRect(0, floor, width, height - floor);
    ctx.fillStyle = '#5a478f';
    ctx.fillRect(0, floor, width, Math.max(1.5, 2 * sl));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    for (let i = 0; i <= slots; i++) ctx.fillRect(lx + i * pitch * sl - 0.5, floor - 30 * sl, 1, 30 * sl);
    const [art, pen] = this._lowArt;
    const key = this._lowKey;
    // 당겨 서는 동안에는 그려 둔 것을 늘여 쓰고, 멈추면 다시 그린다.
    if (key.pegs !== pegs || (Math.abs(key.sl - sl) > 0.03 * sl && Math.abs(this._goal - sl) < 0.02 * sl)) {
      this._lowKey = { pegs, sl };
      art.width = Math.ceil((wide + 8) * sl);
      art.height = Math.ceil(MOUTH * sl);
      pen.setTransform(sl, 0, 0, sl, 4 * sl, 0);
      for (const { x, y } of pegs) {
        oval(pen, x, y + 0.6, 1.7, 1.7, '#000000');
        oval(pen, x, y, 1.5, 1.5, '#8f86c4');
      }
    }
    const k = sl / this._lowKey.sl;
    ctx.globalAlpha = pegAlpha;
    ctx.drawImage(art, lx - 4 * sl, ly, art.width * k, art.height * k);
    ctx.globalAlpha = 1;
  }

  // 만화의 생략 물결. 화면 폭을 다 덮고 위아래가 모두 물결 모양이다.
  private _drawWaves(ctx: Ctx, width: number) {
    const { wt, wave, sl, lx } = this._now;
    const { pitch } = this._sim;
    const t = this._clock;
    const amp = Math.min(wave * 0.14, sl * 6);
    const step = Math.max(8, width / 64);
    // 물살이 몰리는 곳은 아래로 불룩해진다.
    const swell = (x: number) => {
      let most = 0;
      for (const { from, to, at, end } of this._currents) {
        const inside = Math.min(x - (lx + from * pitch * sl), lx + (to + 1) * pitch * sl - x);
        const k = clamp(inside / (pitch * sl * 0.6) + 0.5);
        most = Math.max(most, k * k * (3 - 2 * k) * clamp((t - at) * 5) * clamp((end - t) / 0.3));
      }
      return most;
    };
    const layers = [
      { color: '#24306e', edge: '#4f63b8', speed: -22, long: 88, grow: 1.25, lift: 0 },
      { color: '#2f4a94', edge: '#8fb2ff', speed: 34, long: 62, grow: 0.8, lift: 0.14 },
    ];
    for (const { color, edge, speed, long, grow, lift } of layers) {
      const bend = (x: number, shift: number) => Math.sin(((x + t * speed) / long) * Math.PI * 2 + shift) * amp * grow;
      const top: number[] = [];
      const bottom: number[] = [];
      for (let x = -step; x <= width + step * 2; x += step) {
        top.push(x, wt + wave * lift + bend(x, 0));
        bottom.push(x, wt + wave * (1 - lift) + bend(x, 2) + swell(x) * Math.min(wave * 0.25, sl * 18));
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < top.length; i += 2) ctx.lineTo(top[i], top[i + 1]);
      for (let i = bottom.length - 2; i >= 0; i -= 2) ctx.lineTo(bottom[i], bottom[i + 1]);
      ctx.fill();
      // 물살이 몰리는 곳은 앞 물결이 그 모양대로 밝아진다.
      if (lift)
        for (const { from, to, power, at, end } of this._currents) {
          const shine = clamp((t - at) * 5) * clamp((end - t) / 0.3) * (0.18 + power * 0.14);
          const x0 = lx + (from - 0.6) * pitch * sl;
          const x1 = lx + (to + 1.6) * pitch * sl;
          const glow = ctx.createLinearGradient(x0, 0, x1, 0);
          glow.addColorStop(0, 'rgba(150, 215, 255, 0)');
          glow.addColorStop(0.3, `rgba(150, 215, 255, ${shine})`);
          glow.addColorStop(0.7, `rgba(150, 215, 255, ${shine})`);
          glow.addColorStop(1, 'rgba(150, 215, 255, 0)');
          ctx.fillStyle = glow;
          ctx.fill();
        }
      line(ctx, top, 2, edge);
      line(ctx, bottom, 2.5, edge);
    }
  }

  /** 바구니 옆모습. 주둥이가 y=0 이고 배가 불룩하다 */
  private _shell(ctx: Ctx, grow: number, color: string) {
    const w = HALF + grow;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w, -grow);
    ctx.lineTo(w, -grow);
    ctx.bezierCurveTo(w + 3, 3, w + 1.5, 11, w - 3, 14 + grow);
    ctx.lineTo(3 - w, 14 + grow);
    ctx.bezierCurveTo(-w - 1.5, 11, -w - 3, 3, -w, -grow);
    ctx.fill();
  }

  /** 속이 안 보이는 짚바구니 */
  private _weave(): Art {
    const [art, ctx] = artOf(36, 22);
    ctx.translate(18, 5);
    this._shell(ctx, 1, '#33262b');
    this._shell(ctx, 0, '#dcb457');
    // 가로 단과 어긋난 엮음
    for (let row = 0; row < 4; row++) {
      const y = 2.4 + row * 3;
      const half = HALF + (row === 3 ? -1.5 : 0.8);
      line(ctx, [-half, y + 1.4, half, y + 1.4], 0.7, '#8f6a24');
      for (let x = -half + 1 + (row % 2) * 1.9; x < half - 0.5; x += 3.8) {
        line(ctx, [x, y - 0.7, x + 1.2, y + 0.7], 1.5, '#f2d584');
        line(ctx, [x + 1.9, y - 0.7, x + 1.9, y + 0.8], 0.6, '#a97f31');
      }
    }
    // 두툼한 테두리와 삐져나온 짚
    for (const [x, y, dx, dy] of [
      [-12, -1, -4, -2.4],
      [-11, 1, -4.5, 1],
      [-5, -2, -1.2, -2.6],
      [4, -2, 1.8, -2.2],
      [12, -1, 4, -2.8],
      [11.5, 1, 4.5, 0.4],
    ])
      line(ctx, [x, y, x + dx, y + dy], 0.8, '#f2d584');
    slab(ctx, -HALF - 2.2, -3, HALF * 2 + 4.4, 5, '#33262b', 2.5);
    slab(ctx, -HALF - 1.5, -2.3, HALF * 2 + 3, 3.6, '#e8c46a', 1.8);
    for (let x = -HALF; x < HALF; x += 2.6) line(ctx, [x, -1.9, x + 1.5, 0.8], 0.8, '#a97f31');
    return art;
  }

  /** 투명해진 바구니 */
  private _pane(): Art {
    const [art, ctx] = artOf(36, 22);
    ctx.translate(18, 5);
    this._shell(ctx, 0.9, 'rgba(225, 245, 255, 0.75)');
    ctx.globalCompositeOperation = 'destination-out';
    this._shell(ctx, 0, '#000000');
    ctx.globalCompositeOperation = 'source-over';
    this._shell(ctx, 0, 'rgba(170, 215, 255, 0.26)');
    line(ctx, [-HALF + 1.5, 3, -HALF + 2.5, 10], 1.4, 'rgba(255, 255, 255, 0.55)');
    slab(ctx, -HALF - 1.5, -2, HALF * 2 + 3, 2.6, 'rgba(230, 248, 255, 0.6)', 1.3);
    return art;
  }

  /** 지금 끝나면 당첨인 합계의 범위. 뒤에서 뽑는 판은 가장 적은 쪽이다 */
  private _lead() {
    const values = this._sim.tops
      .filter((top) => !top.dummy)
      .map((top) => this._value(top))
      .sort((a, b) => b - a);
    const { first, last } = this._everyone() ? { first: 1, last: 1 } : this._prize;
    return { from: values[last - 1] ?? 0, to: values[first - 1] ?? 0 };
  }

  private _face(top: Catcher, mind: Mind): Face {
    const rank = this._ranks.get(top);
    if (rank !== undefined) return (this._everyone() ? rank === 1 : this._fate(rank) === '당첨') ? 'joy' : 'cry';
    if (mind.until > this._clock) return mind.face;
    if (this._reveal >= 0) {
      const { from, to } = this._lead();
      const value = this._value(top);
      if (!top.dummy && value > 0 && value >= from && value <= to) return 'smile';
      return this._tower(top).stopped ? 'worn' : 'scared';
    }
    if (this._gold) return 'scared';
    if (top.hope > 0.55) return 'joy';
    if (this._sim.phase === 'pour' && this._clock - mind.got > 7) return 'cry';
    return 'smile';
  }

  private _drawCatcher(ctx: Ctx, top: Catcher, ui: number, clear: number) {
    const sim = this._sim;
    const { sl } = this._now;
    const t = this._clock;
    const mind = this._mind(top);
    const foot = this._low(top.x, LOW);
    const rank = this._ranks.get(top);
    const happy = rank !== undefined && this._face(top, mind) === 'joy';
    let up = 0;

    const phase = top.id * 2.3;
    // 평소의 들썩임
    const beat = Math.sin(t * 5.5 + phase) * 0.7;
    let tall = 1 + Math.sin(t * 7 + phase) * 0.045;
    let dx = 0;
    let lean = 0;
    // 까치발
    tall += top.hope * 0.13;
    up += top.hope * 2.5;
    // 받은 만큼 쫀득하게. 이어 받을수록 크다.
    const since = t - mind.got;
    if (since < 0.8) tall -= (0.1 + Math.min(4, mind.streak) * 0.035) * jiggle(since, 6, 22);
    const down = (t - mind.crouch) / 0.6;
    if (down < 1 && down >= 0) tall -= Math.sin(down * Math.PI) * 0.22;
    const smack = t - mind.smack;
    if (smack < 1.2) {
      tall -= Math.min(1, (1.2 - smack) * 3) * 0.24;
      lean += jiggle(smack, 4, 26) * 0.3;
    }
    if (this._gold && this._reveal < 0) {
      const gold = sim.golds.find((it) => it.state === 'fall' || it.state === 'rim');
      if (gold) {
        const near = clamp(1 - Math.hypot(gold.x - top.x, gold.y - MOUTH) / 110);
        lean += clamp((gold.x - top.x) / 90, -1, 1) * 0.16;
        tall += 0.04 + near * 0.12;
        up += near * 3;
        dx += Math.sin(t * 61) * (0.3 + near);
      }
    }
    if (t - mind.cheer < 1.4) up += Math.abs(Math.sin((t - mind.cheer) * 9)) * 9 * (1 - (t - mind.cheer) / 1.4);
    if (happy) up += Math.abs(Math.sin(t * 9 + phase)) * 6;
    // 사다리에서 막 내려선 폴짝
    const landed = t - this._seated;
    if (this._seated >= 0 && landed < 0.4) up += Math.sin((landed / 0.4) * Math.PI) * 9;

    const look: Look = {
      color: tint(top),
      dark: top.dummy ? '#5f6580' : colorOf(top.hue, 70, 38),
      image: top.dummy ? undefined : this._image(top.name),
      dummy: top.dummy,
      face: this._face(top, mind),
    };
    this._mouths.set(top, { x: foot.x, y: foot.y + (RIM - up) * sl });

    oval(ctx, foot.x, foot.y, 10 * sl, 2.6 * sl, 'rgba(0, 0, 0, 0.45)');
    ctx.save();
    ctx.translate(foot.x + dx * sl, foot.y - up * sl);
    ctx.scale(sl, sl);
    ctx.save();
    ctx.transform(1, 0, -lean, 1, 0, 0);
    // 넓이는 그대로
    ctx.scale(1 / Math.sqrt(tall), tall);
    drawLegs(ctx, null, look.dark);
    drawBody(ctx, 'lift', beat, look, false);
    // 바구니. 머리 위라 얼굴을 가리지 않는다. 투명해진 뒤에는 탑이 곧게 서야 하므로 흔들지 않는다.
    const still = this._reveal >= 0;
    const hit = !still && since < 0.5 ? jiggle(since, 9, 30) * 1.6 : 0;
    const tilt = still ? 0 : smack < 0.8 ? jiggle(smack, 4, 24) * 0.5 : (top.vx / 90) * 0.3;
    ctx.translate(0, RIM + hit);
    ctx.rotate(tilt);
    if (clear > 0) this._drawInside(ctx, top);
    ctx.globalAlpha = 1 - clear;
    put(ctx, this._basket, -18, -5);
    ctx.globalAlpha = clear;
    put(ctx, this._glass, -18, -5);
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.restore();
    this._drawName(ctx, top, foot, ui);
  }

  /** 아직 안 나온 구슬이 뒤섞여 비친다 */
  private _drawInside(ctx: Ctx, top: Catcher) {
    let golds = 0;
    for (const piece of this._tower(top).pieces) if (piece.gold) golds++;
    const silver = Math.min(INSIDE.length, top.count - (this._tower(top).value - golds * GOLD_WORTH));
    for (let i = 0; i < silver; i++) ctx.drawImage(this._silver, INSIDE[i].x - 2, INSIDE[i].y - 2, 4, 4);
    for (let i = 0; i < Math.min(GOLD_INSIDE.length, top.gold - golds); i++) {
      ctx.drawImage(this._bead, GOLD_INSIDE[i][0] - 4, GOLD_INSIDE[i][1] - 4, 8, 8);
    }
  }

  /** 지금 보이는 숫자. 날아가는 중인 금구슬은 얹힌 뒤에 센다 */
  private _value(top: Catcher) {
    const tower = this._tower(top);
    let value = tower.value;
    for (const piece of tower.pieces) if (piece.gold && this._clock - piece.born < THUD_TIME) value -= GOLD_WORTH;
    return value;
  }

  private _ceiling(ui: number) {
    return 60 * ui; // 위 가운데 버튼 막대 아래
  }

  /** 가장 높아질 탑이 화면에 들어가게 모두 똑같이 줄인다. 끝 합계로 재서 세는 동안 바뀌지 않는다 */
  private _squeeze(ui: number) {
    if (this._reveal < 0) return 1;
    const { sl, ly } = this._now;
    let most = 1;
    for (const top of this._sim.tops) {
      const flat = Math.ceil((top.count + 2) / 3) * BEAD + top.gold * BIG;
      most = Math.max(most, this._long ? this._heap(scoreOf(top) + 1) : flat);
    }
    const room = ly + (MOUTH - 4) * sl - this._ceiling(ui) - 36 * ui; // 36 은 숫자 자리
    return clamp(room / (most * sl), 0.05, 1);
  }

  /** 두 개씩 쌓은 탑의 높이 */
  private _heap(value: number) {
    return Math.ceil(value / 2) * FAT;
  }

  private _high(top: Catcher) {
    const { h, value } = this._tower(top);
    return this._long ? this._heap(value) : h;
  }

  /** 바구니 위의 탑과 숫자 */
  private _drawTower(ctx: Ctx, top: Catcher, ui: number, squeeze: number, lead: { from: number; to: number }) {
    const mouth = this._mouths.get(top);
    if (!mouth) return;
    const { sl } = this._now;
    const tower = this._tower(top);
    const u = sl * squeeze;
    const base = mouth.y - 3 * sl;
    let newest = -9;
    let under = 0; // 이 구슬 밑에 쌓인 개수
    const pair = (n: number) => ({
      x: mouth.x + ((n % 2) - 0.5) * FAT * u,
      y: base - (Math.floor(n / 2) + 0.5) * FAT * u,
    });
    for (const { gold, col, y, born } of tower.pieces) {
      const age = this._clock - born;
      const n = under;
      under += gold ? GOLD_WORTH : 1;
      const time = gold ? THUD_TIME : POP_TIME;
      if (this._long && gold && age >= time) {
        // 큰 금구슬은 폭이 모자라 열 개 높이로 그릴 수 없다. 얹히면 금빛 구슬 열 개가 된다.
        newest = Math.max(newest, born + THUD_TIME);
        const f = FAT * u;
        for (let i = n; i < under; i++) ctx.drawImage(this._bead, pair(i).x - f / 2, pair(i).y - f / 2, f, f);
        continue;
      }
      const d = (gold ? BIG : this._long ? FAT : BEAD) * u;
      const x = this._long ? (gold ? mouth.x : pair(n).x) : mouth.x + (col - 1) * BEAD * u;
      let cy = this._long ? (gold ? pair(n + GOLD_WORTH / 2).y : pair(n).y) : base - y * u - d / 2;
      if (age < time) {
        const k = age / time;
        cy = lerp(mouth.y + 6 * sl, cy, k) - Math.sin(k * Math.PI) * (gold ? 30 : 5) * sl;
      }
      newest = Math.max(newest, gold ? born + THUD_TIME : born);
      ctx.drawImage(gold ? this._bead : this._silver, x - d / 2, cy - d / 2, d, d);
    }

    const value = this._value(top);
    if (!value && !tower.stopped && !tower.pieces.length) return;
    const rank = this._ranks.get(top);
    const ranked = rank !== undefined && !top.dummy && this._everyone();
    const first = !top.dummy && value > 0 && value >= lead.from && value <= lead.to;
    const age = this._clock - newest;
    const bounce = age >= 0 && age < 0.16 ? 1 + (1 - age / 0.16) * 0.35 : 1;
    const size = clamp(sl * 14, 14 * ui, 28 * ui) * (first ? 1.25 : 1) * bounce;
    const y = Math.max(this._ceiling(ui) + size / 2, base - this._high(top) * u - size * 0.65);
    if (tower.stopped && !first && rank === undefined) ctx.globalAlpha = 0.6;
    const color = first ? GOLD : '#ffffff';
    this._text(ctx, ranked ? `${rank}위` : String(value), mouth.x, y, size, color, this._sim.pitch * sl * 0.82); // 옆 숫자와 붙어 읽히지 않게 틈을 둔다
    ctx.globalAlpha = 1;
  }

  /** 동점을 가르는 구슬. 동점자 사이에서 망설이다 한 사람에게 간다 */
  private _drawExtra(ctx: Ctx, squeeze: number) {
    const extra = this._sim.extra;
    if (!extra) return;
    const mouth = this._mouths.get(extra.top);
    if (!mouth) return;
    const { sl, wt, wave } = this._now;
    const k = clamp(extra.t);
    const tied = this._tie.length ? this._tie : [extra.top];
    const middle = tied.reduce((sum, top) => sum + (this._mouths.get(top)?.x ?? mouth.x), 0) / tied.length;
    const end = mouth.y - 3 * sl - (this._high(extra.top) + BEAD / 2) * sl * squeeze;
    const from = Math.min(wt + wave, end - 60 * sl);
    const size = Math.max(9, BEAD * 1.6 * sl);
    ctx.drawImage(this._silver, lerp(middle, mouth.x, k * k) - size / 2, lerp(from, end, k * k) - size / 2, size, size);
  }

  /** 금구슬을 받은 바구니 위로 +10 이 잠깐 떠오른다 */
  private _drawPlus(ctx: Ctx, ui: number) {
    const { sl } = this._now;
    for (const { top, at } of this._plus) {
      const mouth = this._mouths.get(top);
      if (!mouth) continue;
      const k = (this._clock - at) / FLOAT_UP;
      ctx.globalAlpha = clamp((1 - k) * 3);
      this._text(ctx, `+${GOLD_WORTH}`, mouth.x, mouth.y - (14 + k * 26) * sl, Math.max(16 * ui, sl * 11), GOLD);
      ctx.globalAlpha = 1;
    }
  }

  /** 이름은 발 아래. 칸이 좁으면 두 줄로 엇갈린다 */
  private _drawName(ctx: Ctx, top: Catcher, foot: Point, ui: number) {
    const { sl } = this._now;
    const col = this._sim.pitch * sl;
    const narrow = col < 46 * ui;
    const size = clamp(sl * 7, 10 * ui, 15 * ui);
    const y = foot.y + size * 0.75 + (narrow && top.slot % 2 ? size * 1.1 : 0);
    const room = (narrow ? col * 1.9 : col) - 2;
    this._text(ctx, top.name, foot.x, y, size, top.dummy ? '#c3c7d2' : '#ffffff', room);
  }

  // ---------------------------------------------------------------- 사다리

  private _drawLadder(ctx: Ctx, ui: number) {
    const sim = this._sim;
    const { ladder, tops, pitch, slots } = sim;
    const fade = sim.phase === 'ladder' ? 1 : this._seated < 0 ? 0 : 1 - (this._clock - this._seated) / 0.6;
    if (fade <= 0 || tops.length < 2 || ladder.layers === 0) return;
    const { sl, lx, ly, ty } = this._now;
    const col = pitch * sl;
    const top = ty + 10 * sl;
    const tall = ly + (LOW - 14) * sl - top;
    const x = (k: number) => lx + (k + 0.5) * col;
    const level = (layer: number) => top + ((layer + 0.5) / ladder.layers) * tall;
    const wide = Math.ceil(slots * col);
    const high = Math.ceil(tall);
    const [art, pen] = this._ladderArt;
    const key = this._ladderKey;
    if (key.ladder !== ladder || key.w !== wide || key.h !== high) {
      this._ladderKey = { ladder, w: wide, h: high };
      art.width = wide;
      art.height = high;
      pen.setTransform(1, 0, 0, 1, -lx, -top);
      const thick = Math.max(1.5, sl * 1.6);
      for (let k = 0; k < slots; k++) line(pen, [x(k), top, x(k), top + tall], thick, '#6f64a8');
      for (const { layer, at } of ladder.rungs)
        line(pen, [x(at), level(layer), x(at + 1), level(layer)], thick, '#8a7fc0');
    }
    ctx.globalAlpha = fade;
    ctx.drawImage(art, lx, top);
    if (sim.phase !== 'ladder') {
      ctx.globalAlpha = 1;
      return;
    }
    const at = clamp(ladder.progress) * ladder.layers;
    const layer = Math.min(ladder.layers - 1, Math.floor(at));
    const f = at - layer;
    // 층의 가운데에서 잠깐 멈추고 옆으로 건넌다.
    const sink = f < 0.35 ? (f / 0.35) * 0.5 : f < 0.65 ? 0.5 : 0.5 + ((f - 0.65) / 0.35) * 0.5;
    const y = top + ((layer + sink) / ladder.layers) * tall;
    const cross = clamp((f - 0.35) / 0.3);
    const r = clamp(col * 0.46, 5, 17 * ui);
    const size = clamp(sl * 7, 9 * ui, 15 * ui);
    const where = tops.map((_, i) => {
      const path = ladder.paths[i];
      return x(lerp(path[layer], path[layer + 1], cross));
    });
    tops.forEach((it, i) => {
      const path = ladder.paths[i];
      ctx.strokeStyle = tint(it);
      ctx.lineWidth = Math.max(2, sl * 2.4);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x(path[0]), top);
      for (let l = 0; l <= layer; l++) {
        if (path[l + 1] === path[l] || (l === layer && f < 0.35)) continue;
        ctx.lineTo(x(path[l]), level(l));
        ctx.lineTo(l === layer ? where[i] : x(path[l + 1]), level(l));
      }
      ctx.lineTo(where[i], y);
      ctx.stroke();
    });
    tops.forEach((it, i) => {
      const bob = Math.abs(Math.sin(this._clock * 14 + i)) * 2 * sl;
      const image = it.dummy ? undefined : this._image(it.name);
      drawFace(ctx, where[i], y - bob, r, image, it.dummy, tint(it), f > 0.35 && f < 0.65 ? 'scared' : 'smile');
      const low = col < 46 * ui && i % 2 ? size : 0;
      this._text(ctx, it.name, where[i], y + r + size * 0.6 + low - bob, size, '#ffffff', Math.max(col * 1.6, 24));
    });
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 금구슬과 글자

  private _drawGolds(ctx: Ctx) {
    const { sl } = this._now;
    const size = Math.max(20, GOLD_BALL * 6.5 * sl); // 빛무리까지
    for (const gold of this._sim.golds) {
      if (gold.state !== 'fall' && gold.state !== 'rim') continue;
      const trail = this._trails.get(gold) ?? [];
      trail.forEach(({ x, y }, i) => {
        const k = (i + 1) / (trail.length + 1);
        const at = this._low(x, y);
        const s = size * (0.25 + k * 0.45);
        ctx.globalAlpha = k * 0.6;
        ctx.drawImage(this._golden, at.x - s / 2, at.y - s / 2, s, s);
      });
      ctx.globalAlpha = 1;
      const at = this._low(gold.x, gold.y);
      ctx.drawImage(this._golden, at.x - size / 2, at.y - size / 2, size, size);
    }
  }

  private _drawRings(ctx: Ctx) {
    const { sl } = this._now;
    for (const { top, at } of this._rings) {
      const k = (this._clock - at) / RING_TIME;
      const mouth = this._mouths.get(top);
      if (!mouth) continue;
      ctx.strokeStyle = GOLD;
      ctx.globalAlpha = clamp(1 - k);
      ctx.lineWidth = 6 * sl * (1 - k * 0.7);
      ctx.beginPath();
      ctx.arc(mouth.x, mouth.y, (8 + (1 - (1 - k) ** 3) * 34) * sl, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private _text(ctx: Ctx, text: string, x: number, y: number, size: number, color: string, room?: number) {
    // 글자는 크기가 바뀔 때마다 새로 만드느라 화면이 튄다. 작은 글자는 한 번 그려 두고 늘이고 줄여 쓴다.
    if (size < LABEL) {
      const key = `${color}${text}`;
      let label = this._labels.get(key);
      if (!label) {
        ctx.font = `bold ${LABEL}px ${fontFamily}`;
        const wide = ctx.measureText(text).width;
        const [image, pen] = canvasOf(wide + LABEL, LABEL * 1.8);
        this._text(pen, text, image.width / 2, image.height / 2, LABEL, color);
        label = { image, wide };
        this._labels.set(key, label);
      }
      const { image, wide } = label;
      const k = size / LABEL;
      const w = image.width * k * Math.min(1, (room ?? Number.POSITIVE_INFINITY) / (wide * k));
      ctx.drawImage(image, x - w / 2, y - (image.height * k) / 2, w, image.height * k);
      return;
    }
    ctx.font = `bold ${size}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size * 0.22);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillStyle = color;
    ctx.strokeText(text, x, y, room);
    ctx.fillText(text, x, y, room);
  }

  private _drawStamps(ctx: Ctx, ui: number) {
    const { sl } = this._now;
    for (const { top, text, color, age } of this._stamps) {
      const mouth = this._mouths.get(top);
      if (!mouth) continue;
      const size = Math.max(17 * ui, sl * 9);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (STAMP_TIME - age) * 5);
      // 얼굴과 탑과 숫자를 가리지 않게 숫자 위에
      const above = mouth.y - (3 * sl + this._high(top) * sl * this._squeeze(ui)) - 44 * ui;
      ctx.translate(mouth.x, Math.max(this._ceiling(ui), above));
      ctx.rotate(-0.12);
      // 크게 내려와 쾅 찍힌다.
      const slam = 1 + Math.max(0, 1 - age / 0.12) * 1.2;
      ctx.scale(slam, slam);
      ctx.font = `900 ${size}px ${fontFamily}`;
      const w = ctx.measureText(text).width + size * 0.7;
      const h = size * 1.35;
      ctx.fillStyle = color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = 'white';
      ctx.lineWidth = size * 0.08;
      ctx.strokeRect(-w / 2 + size * 0.09, -h / 2 + size * 0.09, w - size * 0.18, h - size * 0.18);
      ctx.fillStyle = 'white';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 0, size * 0.04);
      ctx.restore();
    }
  }

  private _drawCount(ctx: Ctx, width: number, height: number) {
    const { n, life } = this._count;
    if (life <= 0) return;
    const age = COUNT_LIFE - life;
    const slam = 1 + Math.max(0, 1 - age / 0.12) * 1.4;
    const size = Math.min(width, height) * (n > 0 ? 0.3 : 0.2) * slam;
    ctx.globalAlpha = clamp(life * 6);
    this._text(ctx, n > 0 ? String(n) : '시작', width / 2, height / 2, size, n > 0 ? '#ffffff' : GOLD);
    ctx.globalAlpha = 1;
  }

  private _drawWinners(ctx: Ctx, width: number, height: number, winners: BattleWinner[]) {
    if (winners.length === 0) return;
    const dot = Math.max(1, Math.round(Math.min(width, height * 1.2) / 420));
    const show = Math.min(1, (this._doneFor - SAVOR) * 4);
    ctx.globalAlpha = show * 0.78;
    ctx.fillStyle = '#120c26';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = show;
    const area = { w: width * 0.9, h: height * 0.56 };
    let cols = 1;
    let cell = 0;
    for (let c = 1; c <= winners.length; c++) {
      const fit = Math.min(area.w / c, area.h / Math.ceil(winners.length / c) / 1.3);
      if (fit > cell) {
        cell = fit;
        cols = c;
      }
    }
    cell = Math.min(cell, height * 0.42);
    const rows = Math.ceil(winners.length / cols);
    const top = height * 0.47 - (rows * cell * 1.3) / 2;
    const title = winners.length > 1 ? `당첨 ${winners.length}명` : '당첨!';
    const big = Math.min(height * 0.13, width * 0.15);
    this._text(ctx, title, width / 2, Math.max(height * 0.15, top - height * 0.03), big, GOLD);
    winners.forEach((winner, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, winners.length - row * cols);
      const x = width / 2 + ((i % cols) - (inRow - 1) / 2) * cell;
      const hop = Math.round(Math.abs(Math.sin(this._clock * 5 + i)) * dot * 5);
      const y = top + row * cell * 1.3 + cell * 0.5 - hop;
      const size = Math.round(cell * 0.72);
      ctx.drawImage(this._portrait(winner).image, x - size / 2, y - size / 2, size, size);
      const who = this._sim.tops.find((it) => !it.dummy && this._ranks.get(it) === winner.rank);
      const total = who ? ` ${scoreOf(who)}개` : '';
      this._text(
        ctx,
        `${winner.rank}위 ${winner.name}${total}`,
        x,
        y + hop + cell * 0.46,
        cell * 0.14,
        'white',
        cell * 0.96
      );
    });
    ctx.globalAlpha = 1;
  }

  /** 게시판 명단에 붙일 얼굴 */
  faces() {
    return this._sim.tops
      .filter((top) => !top.dummy)
      .map((top) => {
        const [canvas, ctx] = canvasOf(72, 72);
        drawFace(ctx, 36, 36, 35, this._image(top.name), false, colorOf(top.hue, 82, 56));
        return { name: top.name, canvas };
      });
  }

  private _portrait(winner: BattleWinner) {
    const image = this._image(winner.name);
    const key = `${winner.name}|${winner.hue}|${image ? 1 : 0}`;
    let face = this._portraits.get(key);
    if (!face) {
      const [art, ctx] = artOf(64, 64);
      // 사진 얼굴에 붙는 반짝이가 잘리지 않게 둘레를 남긴다.
      drawFace(ctx, 32, 32, 27, image, false, colorOf(winner.hue, 82, 56), 'joy');
      face = art;
      this._portraits.set(key, face);
    }
    return face;
  }
}
