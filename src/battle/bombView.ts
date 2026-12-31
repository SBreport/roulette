import { colorOf } from '../colors';
import { fontFamily } from '../data/constants';
import type { ColorTheme } from '../types/ColorTheme';
import { type Bomb, type BombEvent, type BombSim, HUSH, type Player, PULL, SNAP, tug } from './bomb';
import { artOf, canvasOf, drawBody, drawFace, drawLegs, type Face, type Look, line, oval } from './raceArt';
import type { BattleSfx } from './sfx';
import type { BattleWinner } from './view';

// 폭탄 돌리기 화면. 늘 밤이고 카메라는 판 크기만 따라간다. 사람은 raceArt 의 칸 단위로 그리고 배율(s)만 곱한다.

type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
/** 판의 자리잡기. w 는 판, s 는 사람을 그리는 칸 하나의 화면 크기, cx·cy 는 판 가운데 */
type Layout = { w: number; s: number; cx: number; cy: number; squash: number };
/** 몸이 그 순간 기울고 눌리고 뛰어오른 정도 */
type Motion = { lean: number; sx: number; sy: number; hop: number; dx: number; stick: Stick };
/** 붙은 상대 쪽(ux·uy, 화면 방향)으로 늘어난(along>1) 또는 눌린 정도와 윗몸이 쏠린 정도 */
type Stick = { ux: number; uy: number; along: number; across: number; shear: number; shake: number };
/** 뽁 떨어진 뒤의 출렁임. amp 는 크기 */
type Boing = { age: number; ux: number; uy: number; amp: number };

const GOLD = '#ffd23f';
const RED = '#e5383b';
const FIGURE = 0.62; // 판에 견준 사람 크기. 크면 겹쳐서 정신없다
const WIDE = 52; // 몇 명 안 남아도 이보다 가까이 당기지 않는다
const LABEL = 36; // 미리 그려 두는 글자의 크기
const HANDS = 36; // 발끝에서 머리 위 폭탄 가운데까지
const BOMB_R = 7.5;
const FLY_TIME = 0.6;
const SAVOR = 0.6; // 끝나고 결과를 띄우기까지
const CLEAR = 0.45; // 마지막 연기가 걷히는 시간
/** 그을린 얼룩의 자리와 크기 */
const SOOT = [
  [-6, -20, 3.4],
  [5, -14, 2.8],
  [3, -23, 2.2],
];
const STAMP_TIME = 1;
const COUNT_LIFE = 0.68;
const SQUASH = 0.62; // 바닥을 눕히는 정도
const SQUASH_TALL = 0.88; // 폰처럼 길쭉한 화면에서 덜 눕히는 한계
const BOING_TIME = 0.7;
const SHARD_TIME = 0.7;
const NO_STICK: Stick = { ux: 1, uy: 0, along: 1, across: 1, shear: 0, shake: 0 };

const clamp = (v: number, from = 0, to = 1) => Math.max(from, Math.min(to, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const between = (a: Point, b: Point, k: number): Point => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
const smooth = (q: number) => q * q * (3 - 2 * q);
/** 화면에서 a 가 b 를 보는 방향 */
const toward = (a: Player, b: Player, squash: number) => {
  const x = b.x - a.x;
  const y = (b.y - a.y) * squash;
  const d = Math.hypot(x, y) || 1;
  return { x: x / d, y: y / d };
};
const tint = (top: Player) => (top.dummy ? '#8d91a3' : colorOf(top.hue, 82, 56));
/** 늘어난 정도 0~1. 실패하면 SNAP 뒤에 도로 줄어든다 */
const pulled = (bomb: Bomb) => {
  const p = bomb.progress;
  if (p < PULL) return 0;
  return p < SNAP ? tug((p - PULL) / (SNAP - PULL)) : 1 - clamp((p - SNAP) / (1 - SNAP)) ** 2;
};
/** 감쇠 진동 */
const jiggle = (t: number, decay: number, speed: number) => Math.exp(-t * decay) * Math.cos(t * speed);
const bombColor = (glow: number) =>
  `rgb(${Math.round(lerp(38, 226, glow))}, ${Math.round(lerp(30, 40, glow))}, ${Math.round(lerp(52, 44, glow))})`;

export class BombView {
  private _clock = 0; // 정적에는 함께 멈춘다
  private _prize = { first: 1, last: 1 };
  private _count = { n: 3, life: 0 };
  private _doneFor = 0;
  private _dim = 0;
  private _heart = 0;
  private _throb = 0;
  private _fizz = 0;
  private _flash = 0;
  private _shake = 0;
  private _hush: { bomb: number; age: number } | null = null;
  /** 마지막 폭발의 옅은 연기 속 두 사람. after 는 결과가 나온 뒤 흐른 시간, 그 전에는 -1 */
  private _smoke: { after: number; tops: Player[] } | null = null;
  private _sooty: Player | null = null;
  private _passes = new Map<number, { from: Player; to: Player; back: boolean }>();
  private _seen = new Map<number, { p: number; stuck: boolean; holder: Player; to: Player | null }>();
  private _feels = new Map<Player, { face: Face; left: number }>();
  private _wobble = new Map<Player, number>(); // 받은 뒤 흐른 시간
  private _boing = new Map<Player, Boing>();
  private _jump = new Map<Player, number>();
  /** 사람마다 걸음이 흘러간 정도와 보는 쪽 */
  private _gait = new Map<Player, { beat: number; left: boolean }>();
  private _blown = new Set<Player>();
  private _fly = new Map<Player, { x: number; y: number; age: number }>();
  private _labels = new Map<string, { image: HTMLCanvasElement; wide: number }>();
  private _booms: { x: number; y: number; age: number }[] = [];
  private _stamps: { x: number; y: number; text: string; color: string; age: number }[] = [];
  private _shards: { from: number; to: number; age: number } | null = null;
  private _radius = 0; // 직전 프레임의 판 반지름
  private _first = 0; // 처음 반지름
  private _reach = 0; // 카메라가 맞추는 반지름
  /** 좌우를 바꾼 사진. 몸을 뒤집어 그려도 사진은 바로 보이게 */
  private _mirrors = new Map<CanvasImageSource, HTMLCanvasElement>();
  private _portraits = new Map<string, ReturnType<typeof artOf>[0]>();
  private _now: Layout = { w: 1, s: 1, cx: 0, cy: 0, squash: SQUASH };

  constructor(
    private _sim: BombSim,
    private _sfx: BattleSfx,
    private _image: (name: string) => CanvasImageSource | undefined
  ) {
    _sfx.cut(false);
  }

  setPrize(first: number, last: number) {
    this._prize = { first, last };
  }

  // ---------------------------------------------------------------- 사건에 반응하기

  handle(event: BombEvent) {
    switch (event.type) {
      case 'count':
        this._count = { n: event.n, life: COUNT_LIFE };
        this._sfx.count(event.n);
        break;
      case 'land':
        this._wobble.set(event.top, 0);
        this._sfx.plop();
        break;
      case 'smug':
        this._sfx.smug();
        break;
      case 'pass':
        this._passes.set(event.bomb.id, { from: event.from, to: event.to, back: event.back });
        break;
      case 'bump':
        this._sfx.bump();
        break;
      case 'shrink':
        this._sfx.shrink();
        break;
      case 'catch': {
        const pass = this._passes.get(event.bomb.id);
        if (!pass) break;
        this._feel(pass.from, 'joy', 0.8);
        // 좋아하자마자 되돌려받으면 바로 운다.
        if (pass.back) this._feel(event.top, 'cry', 0.8);
        else this._feels.delete(event.top);
        break;
      }
      case 'stuck':
        this._feel(event.top, 'scared', 0.7);
        break;
      case 'heat':
        if (!event.oops) break;
        this._feel(event.bomb.holder, 'scared', 0.7);
        this._jump.set(event.bomb.holder, 0);
        break;
      case 'hush':
        this._hush = { bomb: event.bomb.id, age: 0 };
        this._sfx.cut(true);
        break;
      case 'boom':
        this._boom(event.top, event.smoke);
        break;
      case 'out':
        if (this._smoke && this._smoke.after < 0) {
          this._smoke.after = 0;
          this._fly.set(event.top, { x: event.top.x, y: event.top.y, age: 0 });
          this._sooty = this._sim.tops.find((top) => top !== event.top && !this._blown.has(top)) ?? null;
        }
        if (!event.top.dummy) {
          const fate = this._fate(event.rank);
          const { x, y } = event.top;
          this._stamps.push({ x, y, text: fate, color: fate === '당첨' ? '#e59a00' : RED, age: 0 });
        }
        break;
      case 'done':
        this._sfx.cut(false);
        this._sfx.win();
        break;
    }
  }

  private _boom(victim: Player, smoke: boolean) {
    this._hush = null;
    this._sfx.cut(false);
    this._sfx.blast();
    this._blown.add(victim);
    this._flash = 1;
    this._shake = 0.4;
    // 마지막 대결은 결과가 나올 때까지 둘 다 똑같이 그을린 모습으로 세워 둔다.
    if (smoke) {
      this._smoke = { after: -1, tops: [...this._standing(), victim] };
      return;
    }
    this._fly.set(victim, { x: victim.x, y: victim.y, age: 0 });
    this._booms.push({ x: victim.x, y: victim.y, age: 0 });
  }

  private _feel(top: Player, face: Face, left: number) {
    this._feels.set(top, { face, left });
  }

  /** 이 순위로 빠진 것이 무슨 뜻인가. BattleView 와 같은 규칙 */
  private _fate(rank: number) {
    const people = this._sim.tops.filter((top) => !top.dummy).length;
    const { first, last } = this._prize;
    if (last - first + 1 >= people) return `탈락 ${rank}위`;
    return rank >= first && rank <= last ? '당첨' : '탈락';
  }

  update(dt: number) {
    const sim = this._sim;
    if (this._hush) this._hush.age += dt;
    this._flash = Math.max(0, this._flash - dt * 6);
    this._shake = Math.max(0, this._shake - dt * 1.8);
    if (this._smoke && this._smoke.after >= 0) this._smoke.after += dt;
    this._stamps.forEach((stamp) => (stamp.age += dt));
    this._stamps = this._stamps.filter((stamp) => stamp.age < STAMP_TIME);
    if (sim.done) this._doneFor += dt;
    if (sim.frozen > 0) return;

    this._clock += dt;
    this._count.life -= dt;
    this._throb = Math.max(0, this._throb - dt * 6);
    this._feels.forEach((feel, top) => (feel.left -= dt) <= 0 && this._feels.delete(top));
    this._wobble.forEach((age, top) => (age > 0.7 ? this._wobble.delete(top) : this._wobble.set(top, age + dt)));
    this._boing.forEach((it, top) => (it.age += dt) > BOING_TIME && this._boing.delete(top));
    this._jump.forEach((age, top) => (age > 0.3 ? this._jump.delete(top) : this._jump.set(top, age + dt)));
    this._fly.forEach((it, top) => (it.age += dt) > FLY_TIME && this._fly.delete(top));
    this._walk(dt);
    this._shrinking(dt);
    this._booms.forEach((boom) => (boom.age += dt * 1.9)); // 길게 끌면 늘어진다
    this._booms = this._booms.filter((boom) => boom.age < 1);
    const goal = this._hot().length === 0 || sim.done ? 0 : sim.bombs.length > 1 ? 0.42 : 0.66;
    this._dim += (goal - this._dim) * (1 - Math.exp(-dt * 5));
    sim.bombs.forEach((bomb) => this._watch(bomb));
    this._sounds(dt);
  }

  private _walk(dt: number) {
    for (const top of this._sim.tops) {
      let gait = this._gait.get(top);
      if (!gait) this._gait.set(top, (gait = { beat: top.id, left: top.x > 0 }));
      gait.beat += Math.hypot(top.vx, top.vy) * dt * 0.42;
      // 살살 흔들릴 때는 돌아보지 않는다.
      if (Math.abs(top.vx) > 6) gait.left = top.vx < 0;
    }
  }

  private _shrinking(dt: number) {
    const { radius, rim } = this._sim;
    this._first ||= radius;
    const goal = Math.max(WIDE, radius + 0.35 * (this._first - radius));
    this._reach = this._reach ? this._reach + (goal - this._reach) * (1 - Math.exp(-dt * 2.5)) : goal;
    if (this._shards && (this._shards.age += dt) > SHARD_TIME) this._shards = null;
    if (radius < this._radius - 0.01 && !this._shards) {
      this._shards = { from: this._radius, to: rim?.to ?? radius, age: 0 };
    }
    this._radius = radius;
  }

  // 넘기기의 소리와 출렁임은 사건이 아니라 진행 정도를 보고 낸다. 토막이 그림과 어긋나지 않는다.
  private _watch(bomb: Bomb) {
    const before = this._seen.get(bomb.id);
    const pitch = 1 + bomb.glow * 0.5 + Math.min(bomb.passes, 30) * 0.02;
    if (bomb.state !== 'pass' || !bomb.to) {
      this._seen.delete(bomb.id);
      // 안 떨어지고 도로 붙었다.
      if (before?.stuck && before.to) {
        this._sfx.pop(pitch * 0.6);
        this._release(before.holder, before.to, -0.8);
        this._wobble.set(before.holder, 0);
      }
      return;
    }
    const was = before?.p ?? -1;
    const crossed = (at: number) => was < at && bomb.progress >= at;
    this._seen.set(bomb.id, { p: bomb.progress, stuck: bomb.stuck, holder: bomb.holder, to: bomb.to });
    if (crossed(PULL)) this._sfx.stretch(pitch, bomb.length * (SNAP - PULL) + 0.04);
    if (crossed(SNAP) && !bomb.stuck) {
      this._sfx.pop(pitch);
      this._release(bomb.holder, bomb.to, 1);
      this._wobble.set(bomb.to, 0);
    }
  }

  private _release(a: Player, b: Player, amp: number) {
    const way = toward(a, b, this._now.squash);
    this._boing.set(a, { age: 0, ux: way.x, uy: way.y, amp });
    this._boing.set(b, { age: 0, ux: -way.x, uy: -way.y, amp });
  }

  private _sounds(dt: number) {
    const lit = this._sim.done || this._smoke ? [] : this._sim.bombs.filter((bomb) => bomb.state !== 'drop');
    if (lit.length === 0) {
      this._heart = 0;
      return;
    }
    const glow = Math.max(...lit.map((bomb) => bomb.glow));
    this._heart -= dt;
    if (this._heart <= 0) {
      this._heart = lerp(0.7, 0.25, glow);
      this._throb = 1;
      this._sfx.heart();
    }
    this._fizz -= dt;
    if (this._fizz <= 0) {
      this._fizz = 0.07 + Math.random() * 0.08;
      this._sfx.fizz();
    }
  }

  // ---------------------------------------------------------------- 자리와 몸짓

  /** 세계의 자리에 선 사람의 발끝(화면 좌표) */
  private _at(x: number, y: number): Point {
    const { w, cx, cy, squash } = this._now;
    return { x: cx + x * w, y: cy + y * squash * w };
  }

  private _standing() {
    return this._sim.tops.filter((top) => top.state === 'in' && !this._blown.has(top));
  }

  // 판이 화면에 꽉 차게. 위에는 남은 사람 수와 머리 위 폭탄, 아래에는 이름 자리를 남긴다.
  private _arrange(width: number, height: number, ui: number) {
    const reach = this._reach || this._sim.radius;
    const head = 52 * ui;
    const above = 47 * FIGURE;
    const tall = 2 * SQUASH * reach + above + 14;
    const w = Math.max(0.1, Math.min((width - 8 * ui) / (2 * reach + 12), (height - head) / tall));
    // 폰에서는 너비가 먼저 차므로, 남는 높이만큼 판을 세워 채운다. 아래 40 은 메뉴 단추 자리.
    const spare = (height - head - 40 * ui) / w - above - 14;
    const squash = height > width * 1.3 ? clamp(spare / (2 * reach), SQUASH, SQUASH_TALL) : SQUASH;
    const cy = head + (height - head - (tall + 2 * (squash - SQUASH) * reach) * w) / 2 + (above + squash * reach) * w;
    this._now = { w, s: w * FIGURE, cx: width / 2, cy, squash };
  }

  private _stick(top: Player): Stick {
    for (const bomb of this._sim.bombs) {
      if (bomb.state !== 'pass' || !bomb.to || (bomb.holder !== top && bomb.to !== top)) continue;
      const p = bomb.progress;
      if (p >= SNAP && !bomb.stuck) break;
      const { x: ux, y: uy } = toward(top, bomb.holder === top ? bomb.to : bomb.holder, this._now.squash);
      const buzz = Math.sin(this._clock * 95);
      if (p < PULL) {
        // 찰싹: 맞닿은 쪽이 납작해지며 부르르 떤다.
        const q = clamp((p / PULL) * 2.5);
        return { ux, uy, along: 1 - 0.26 * q, across: 1 + 0.18 * q, shear: 0.1 * ux * q, shake: buzz * 0.4 * q };
      }
      const e = pulled(bomb);
      const k = clamp((p - PULL) / 0.08); // 눌렸던 것이 풀린다
      return {
        ux,
        uy,
        along: lerp(0.74, 1, k) + 0.14 * e,
        across: lerp(1.18, 1, k) - 0.08 * e,
        shear: ux * 0.34 * e,
        shake: buzz * 0.4 * (1 - e),
      };
    }
    const boing = this._boing.get(top);
    if (!boing) return NO_STICK;
    const j = jiggle(boing.age, 6, 26) * boing.amp;
    return {
      ux: boing.ux,
      uy: boing.uy,
      along: 1 + 0.14 * j,
      across: 1 - 0.08 * j,
      shear: boing.ux * 0.34 * j,
      shake: 0,
    };
  }

  private _motion(top: Player): Motion {
    const stick = this._stick(top);
    const m: Motion = { lean: clamp(top.vx / 40, -1, 1) * 0.14, sx: 1, sy: 1, hop: 0, dx: stick.shake, stick };
    for (const bomb of this._sim.bombs) {
      if (bomb.holder === top && bomb.state === 'hold' && bomb.heat === 'danger')
        m.dx += Math.sin(this._clock * 63) * 0.6;
    }
    if (top.smug) {
      // 어깨춤
      m.lean += Math.sin(this._clock * 8) * 0.14;
      m.hop += Math.abs(Math.sin(this._clock * 8)) * 2;
    }
    // 부딪힌 만큼 말랑하게 눌린다.
    const x = Math.min(1, Math.abs(top.press.x));
    const y = Math.min(1, Math.abs(top.press.y));
    m.sx *= 1 - x * 0.32 + y * 0.16;
    m.sy *= 1 + x * 0.18 - y * 0.28;
    const got = this._wobble.get(top);
    if (got !== undefined) {
      const press = 0.26 * jiggle(got, 7, 17);
      m.sx *= 1 + press;
      m.sy /= 1 + press;
    }
    const jump = this._jump.get(top);
    if (jump !== undefined) m.hop += Math.sin(clamp(jump / 0.3) * Math.PI) * 8;
    return m;
  }

  /** 머리 위로 든 폭탄의 가운데 */
  private _hands(top: Player): Point {
    const m = this._motion(top);
    const foot = this._at(top.x, top.y);
    const { s } = this._now;
    const { shear, ux, along } = m.stick;
    return {
      x: foot.x + (m.dx + Math.sin(m.lean) * HANDS * m.sy + shear * HANDS + ux * Math.abs(along - 1) * 8) * s,
      y: foot.y - (m.hop + Math.cos(m.lean) * HANDS * m.sy) * s,
    };
  }

  private _holding(top: Player) {
    return this._sim.bombs.find((bomb) => {
      if (bomb.state === 'drop') return false;
      const gone = bomb.state === 'pass' && !bomb.stuck && bomb.progress >= SNAP;
      return (gone ? bomb.to : bomb.holder) === top;
    });
  }

  /** 두 손을 들고 있나. 붙는 순간부터 둘이 함께 폭탄을 잡는다 */
  private _reaching(top: Player) {
    return (
      this._holding(top) !== undefined ||
      this._sim.bombs.some(
        (bomb) =>
          bomb.state === 'pass' &&
          bomb.to === top &&
          bomb.progress >= PULL * 0.4 &&
          !(bomb.stuck && bomb.progress > SNAP)
      )
    );
  }

  private _face(top: Player): Face {
    if (this._sooty === top) return 'joy';
    if (top.smug) return 'smug';
    const feel = this._feels.get(top);
    const held = this._holding(top);
    // 막 넘기고 좋아하던 사람도 폭탄이 다시 오면 웃음이 가신다.
    if (feel && !(feel.face === 'joy' && (held || this._reaching(top)))) return feel.face;
    if (held) return held.heat === 'calm' ? 'smile' : held.heat === 'hot' ? 'scared' : 'cry';
    if (this._sim.bombs.some((bomb) => bomb.state === 'pass' && bomb.to === top)) return 'scared';
    return top.fear > 0.45 ? 'scared' : 'smile';
  }

  private _look(top: Player, face: Face, mirrored = false): Look {
    const image = top.dummy ? undefined : this._image(top.name);
    return {
      color: tint(top),
      dark: top.dummy ? '#5f6580' : colorOf(top.hue, 70, 38),
      image: image && mirrored ? this._mirror(image) : image,
      dummy: top.dummy,
      face,
    };
  }

  private _mirror(image: CanvasImageSource) {
    // 아직 덜 받은 사진은 만들어 두지 않는다.
    if ((image as HTMLImageElement).complete === false) return image;
    let flipped = this._mirrors.get(image);
    if (!flipped) {
      const [canvas, ctx] = canvasOf(192, 192);
      ctx.translate(192, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(image, 0, 0, 192, 192);
      flipped = canvas;
      this._mirrors.set(image, flipped);
    }
    return flipped;
  }

  // ---------------------------------------------------------------- 그리기

  render(ctx: Ctx, width: number, height: number, ui: number, _theme: ColorTheme, winners: BattleWinner[]) {
    const sim = this._sim;
    this._arrange(width, height, ui);
    const { s } = this._now;
    const over = sim.done && this._doneFor > SAVOR;
    ctx.save();
    ctx.fillStyle = '#120d24';
    ctx.fillRect(0, 0, width, height);
    if (this._shake > 0) {
      const power = (this._shake / 0.4) ** 2 * s * 4;
      ctx.translate(Math.sin(this._shake * 97) * power, Math.cos(this._shake * 71) * power);
    }
    this._drawShards(ctx, false);
    this._drawBoard(ctx);
    this._drawShards(ctx, true);

    // 아래쪽 사람이 앞에 온다.
    const waiting = this._smoke !== null && this._smoke.after < 0;
    const order = waiting ? [] : this._standing().sort((a, b) => a.y - b.y);
    this._drawPeople(ctx, width, height, order);
    if (!this._smoke) sim.bombs.forEach((bomb) => this._drawBomb(ctx, bomb));
    this._drawBooms(ctx);
    this._drawFliers(ctx);
    this._drawSmoke(ctx);
    if (!over && !waiting) this._drawNames(ctx, order, ui, width);
    this._drawStamps(ctx, ui);
    ctx.restore();

    this._drawLeft(ctx, ui, width);
    this._drawCount(ctx, width, height);
    if (over) this._drawWinners(ctx, width, height, winners);
    if (this._flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this._flash * this._flash * 0.4})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  private _drawBoard(ctx: Ctx) {
    const { w: s, cx, cy, squash } = this._now;
    const { radius, rim } = this._sim;
    const w = (radius + 2) * s;
    const h = w * squash;
    const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 1.6);
    light.addColorStop(0, '#3a2c63');
    light.addColorStop(1, 'rgba(18, 13, 36, 0)');
    ctx.fillStyle = light;
    ctx.fillRect(cx - w * 2, cy - w * 2, w * 4, w * 4);
    // 두께
    oval(ctx, cx, cy + 9 * s, w, h, '#0b0818');
    ctx.fillStyle = '#0b0818';
    ctx.fillRect(cx - w, cy, w * 2, 9 * s);
    oval(ctx, cx, cy + 3 * s, w, h, '#241a44');
    oval(ctx, cx, cy, w, h, '#5a478f');
    oval(ctx, cx, cy, w - 2.5 * s, h - 2.5 * s, '#33265a');
    oval(ctx, cx, cy, w * 0.5, h * 0.5, '#3b2c66');
    if (!rim) return;
    // 곧 무너질 테두리가 빨갛게 깜빡인다.
    const inner = Math.max(0, (rim.to + 2) * s);
    ctx.fillStyle = `rgba(229, 56, 59, ${Math.sin(this._clock * 25) > 0 ? 0.75 : 0.3})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w, h, 0, 0, Math.PI * 2);
    ctx.moveTo(cx + inner, cy);
    ctx.ellipse(cx, cy, inner, inner * squash, 0, 0, Math.PI * 2);
    ctx.fill('evenodd');
  }

  /** 떨어져 나간 조각. 뒤쪽 것은 판 뒤로, 앞쪽 것은 판 앞으로 떨어진다 */
  private _drawShards(ctx: Ctx, front: boolean) {
    if (!this._shards) return;
    const { w: s } = this._now;
    const { from, to, age } = this._shards;
    ctx.globalAlpha = clamp(1 - age / SHARD_TIME);
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2;
      if (Math.sin(a) > 0 !== front) continue;
      const far = lerp(to, from, 0.3 + ((i * 7) % 5) * 0.12) + age * 14;
      const at = this._at(Math.cos(a) * far, Math.sin(a) * far);
      const size = (3 + ((i * 5) % 4) + (from - to) * 0.3) * s;
      const y = at.y + 150 * age * age * (0.7 + ((i * 3) % 4) * 0.2) * s;
      ctx.save();
      ctx.translate(at.x, y);
      ctx.rotate(age * (i % 2 ? 7 : -7) + i);
      ctx.fillStyle = i % 3 ? '#5a478f' : '#33265a';
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.4);
      ctx.lineTo(size * 0.7, -size * 0.6);
      ctx.lineTo(size * 0.2, size * 0.8);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private _drawPlayer(ctx: Ctx, top: Player) {
    const m = this._motion(top);
    const foot = this._at(top.x, top.y);
    const { s } = this._now;
    const { ux, uy, along, across, shear } = m.stick;
    const gait = this._gait.get(top);
    const won = this._sooty === top;
    const lifting = !won && this._reaching(top);
    const clung = m.stick !== NO_STICK;
    const moving = Math.hypot(top.vx, top.vy) > 3;
    const panic = !won && !lifting && top.fear > 0.45;
    const beat = moving ? (gait?.beat ?? 0) : 0;
    // 붙어 있는 동안은 상대를 본다.
    const left = clung && Math.abs(ux) > 0.3 ? ux < 0 : (gait?.left ?? false);
    const look = this._look(top, this._face(top), left);
    oval(ctx, foot.x + m.dx * s, foot.y, 10 * s, 3 * s, 'rgba(0, 0, 0, 0.4)');
    ctx.save();
    ctx.translate(foot.x + m.dx * s, foot.y - (m.hop + (panic ? Math.abs(Math.sin(beat)) * 2 : 0)) * s);
    ctx.scale(s, s);
    // 윗몸이 상대 쪽으로 쏠린다.
    ctx.transform(1, 0, -shear, 1, 0, 0);
    ctx.rotate(m.lean);
    ctx.scale(m.sx, m.sy);
    if (clung) {
      // 상대를 향한 축으로 눌리거나 늘어난다.
      const turn = Math.atan2(uy, ux);
      ctx.translate(0, -14);
      ctx.rotate(turn);
      ctx.translate(Math.abs(along - 1) * 8, 0);
      ctx.scale(along, across);
      ctx.rotate(-turn);
      ctx.translate(0, 14);
    }
    if (left) ctx.scale(-1, 1);
    if (lifting) {
      drawLegs(ctx, moving ? beat : null, look.dark);
      drawBody(ctx, 'lift', beat, look, false);
    } else if (panic) {
      // 두 팔 들고 허둥댄다.
      drawLegs(ctx, beat, look.dark);
      ctx.rotate(Math.sin(beat) * 0.16);
      drawBody(ctx, 'cheer', 0, look, false);
    } else drawBody(ctx, won ? 'cheer' : moving ? 'run' : 'stand', beat, look);
    if (won) {
      // 그을린 얼굴
      for (const [x, y, r] of SOOT) oval(ctx, x, y, r * 1.2, r, 'rgba(24, 18, 30, 0.6)');
    }
    ctx.restore();
  }

  private _hot() {
    return this._sim.bombs.filter((bomb) => bomb.state !== 'drop' && bomb.heat === 'danger');
  }

  // 위험하면 둘레를 덮고, 폭탄을 든 사람과 가장 가까운 둘만 그 위에 다시 그려 불빛을 받게 한다.
  private _drawPeople(ctx: Ctx, width: number, height: number, order: Player[]) {
    const sim = this._sim;
    const hot = this._hot();
    const lit = new Set<Player>();
    if (this._dim > 0.01) {
      for (const { holder, to } of hot) {
        const far = (top: Player) => Math.hypot(top.x - holder.x, top.y - holder.y);
        for (const top of [...order].sort((a, b) => far(a) - far(b)).slice(0, 3)) lit.add(top);
        if (to) lit.add(to);
      }
      // 붙어 있는 짝은 함께 밝힌다.
      for (const { holder, to } of sim.bombs) if (to && (lit.has(holder) || lit.has(to))) lit.add(holder).add(to);
    }
    order.filter((top) => !lit.has(top)).forEach((top) => this._drawPlayer(ctx, top));
    if (this._dim > 0.01) {
      ctx.fillStyle = `rgba(4, 2, 12, ${this._dim})`;
      ctx.fillRect(-width * 0.1, -height * 0.1, width * 1.2, height * 1.2);
    }
    order.filter((top) => lit.has(top)).forEach((top) => this._drawPlayer(ctx, top));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bomb of sim.bombs) {
      if (bomb.state === 'drop' || this._smoke) continue;
      const at = this._hands(bomb.holder);
      const reach = (30 + bomb.glow * 30 + this._throb * 6) * this._now.s;
      const light = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, reach);
      light.addColorStop(0, `rgba(255, ${Math.round(lerp(170, 60, bomb.glow))}, 40, ${0.12 + bomb.glow * 0.2})`);
      light.addColorStop(1, 'rgba(255, 60, 40, 0)');
      ctx.fillStyle = light;
      ctx.fillRect(at.x - reach, at.y - reach, reach * 2, reach * 2);
    }
    ctx.restore();
  }

  private _drawBomb(ctx: Ctx, bomb: Bomb) {
    const { s } = this._now;
    const hush = this._hush?.bomb === bomb.id ? clamp(this._hush.age / HUSH) : 0;
    const danger = bomb.heat === 'danger';
    // 달아오를수록 부풀고, 심장 소리에 맞춰 두근거린다. 정적에는 한계까지.
    const r = BOMB_R * s * (1 + bomb.glow * 0.22 + this._throb * bomb.glow * 0.14 + hush * 0.55);
    if (bomb.state === 'drop') {
      this._drawDrop(ctx, bomb, r);
      return;
    }
    const color = bombColor(bomb.glow);
    const fuse = 1 - bomb.glow;
    const from = this._hands(bomb.holder);
    if (bomb.state === 'hold' || !bomb.to) {
      const sway = bomb.holder.smug ? Math.sin(this._clock * 16) : 0;
      const jitter = danger && !hush ? Math.sin(this._clock * 80) * s * 0.9 : 0;
      // 정적에 부푸는 만큼 위로 올려, 겁에 질린 얼굴을 가리지 않는다.
      const up = BOMB_R * s * hush * 0.6;
      const squash = hush ? 0 : this._jelly(bomb.holder);
      this._ball(ctx, from.x + sway * 2.5 * s + jitter, from.y - up, r, squash, sway * 0.3, color, fuse);
      return;
    }
    // 부딪히면 폭탄이 상대 손에도 쩍 달라붙고, 둘이 떨어질수록 쭈욱 늘어나다 끊긴다.
    const to = this._hands(bomb.to);
    const p = bomb.progress;
    if (p < PULL) {
      const q = smooth(clamp((p / PULL) * 1.4));
      this._taffy(ctx, from, between(from, to, q), r, r * lerp(1, 0.7, q), r * lerp(1, 0.8, q), color);
    } else if (p < SNAP) {
      const e = pulled(bomb);
      this._taffy(ctx, from, to, r * lerp(1, 0.6, e), r * lerp(0.7, 0.92, e), r * lerp(0.8, 0.13, e), color);
    } else {
      const q = (p - SNAP) / (1 - SNAP);
      if (bomb.stuck) {
        // 고무줄처럼 도로 당겨진다.
        const e = (1 - q) ** 2;
        this._taffy(
          ctx,
          from,
          between(from, to, e),
          r * lerp(1, 0.6, e),
          r * lerp(1, 0.8, e),
          r * lerp(1, 0.13, e),
          color
        );
        return;
      }
      // 끊긴 꼬리가 뒤따라 빨려 들어간다.
      const tail = between(from, to, 0.35 + 0.65 * smooth(clamp(q * 1.6)));
      this._taffy(ctx, tail, to, r * 0.3, r * 0.8, r * 0.3, color);
      this._ball(ctx, to.x, to.y, r, this._jelly(bomb.to), 0, color, fuse);
    }
  }

  /** 막 받은 폭탄이 출렁이는 정도 */
  private _jelly(top: Player) {
    const got = this._wobble.get(top);
    return got === undefined ? 0 : 0.42 * jiggle(got, 6, 34);
  }

  /** 두 둥근 끝과 잘록한 목 */
  private _taffy(ctx: Ctx, a: Point, b: Point, ra: number, rb: number, neck: number, color: string) {
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    const nx = -Math.sin(turn);
    const ny = Math.cos(turn);
    const bend = neck * 2 - (ra + rb) / 2;
    const mid = between(a, b, 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x + nx * ra, a.y + ny * ra);
    ctx.quadraticCurveTo(mid.x + nx * bend, mid.y + ny * bend, b.x + nx * rb, b.y + ny * rb);
    ctx.arc(b.x, b.y, rb, turn + Math.PI / 2, turn - Math.PI / 2, true);
    ctx.quadraticCurveTo(mid.x - nx * bend, mid.y - ny * bend, a.x - nx * ra, a.y - ny * ra);
    ctx.arc(a.x, a.y, ra, turn - Math.PI / 2, turn + Math.PI / 2, true);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = this._now.s * 2;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    for (const [p, r] of [
      [a, ra],
      [b, rb],
    ] as const)
      oval(ctx, p.x - r * 0.35, p.y - r * 0.35, r * 0.24, r * 0.18, 'rgba(255, 255, 255, 0.55)');
  }

  /** 폭탄 하나. squash 가 양수면 turn 방향으로 길어지고 음수면 눌린다. 넓이는 그대로다. */
  private _ball(ctx: Ctx, x: number, y: number, r: number, squash: number, turn: number, color: string, fuse: number) {
    if (r <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1 + squash, 1 / (1 + squash));
    ctx.rotate(-turn);
    oval(ctx, 0, 0, r + this._now.s, r + this._now.s, '#000000');
    oval(ctx, 0, 0, r, r, color);
    oval(ctx, -r * 0.35, -r * 0.35, r * 0.24, r * 0.18, 'rgba(255, 255, 255, 0.55)');
    if (r > BOMB_R * this._now.s * 0.7) {
      // 마개와 심지. 달아오를수록 타 들어가 짧아진다.
      const k = r / BOMB_R;
      line(ctx, [r * 0.45, -r * 0.7, r * 0.66, -r * 1.02], 5 * k, '#000000');
      line(ctx, [r * 0.45, -r * 0.7, r * 0.64, -r * 0.98], 3.2 * k, '#8d91a3');
      const long = 0.12 + 0.88 * fuse;
      const end = { x: r * (0.66 + long * 0.75), y: -r * (1.02 + long * 0.55 - long * long * 0.25) };
      line(
        ctx,
        [r * 0.66, -r * 1.02, r * (0.66 + long * 0.3), -r * (1.02 + long * 0.45), end.x, end.y],
        1.3 * k,
        '#e8d9b0'
      );
      const flick = 1 + Math.sin(this._clock * 47) * 0.3;
      for (let i = 0; i < 4; i++) {
        const a = this._clock * 9 + (i * Math.PI) / 4;
        const long = (i % 2 ? 4.2 : 3) * k * flick;
        line(
          ctx,
          [
            end.x - Math.cos(a) * long,
            end.y - Math.sin(a) * long,
            end.x + Math.cos(a) * long,
            end.y + Math.sin(a) * long,
          ],
          0.9 * k,
          '#ffb02e'
        );
      }
      oval(ctx, end.x, end.y, 1.8 * k * flick, 1.8 * k * flick, '#fff6b0');
    }
    ctx.restore();
  }

  // 그림자가 머리 위를 룰렛처럼 훑다가 느려지며 서고, 폭탄이 떨어져 안긴다.
  private _drawDrop(ctx: Ctx, bomb: Bomb, r: number) {
    const { s } = this._now;
    const p = bomb.progress;
    const q = clamp(p / 0.65);
    const far = (1 - q) ** 2 * this._sim.radius * 0.8;
    const turn = (1 - q) ** 2 * Math.PI * 3;
    const at = this._at(bomb.holder.x + Math.cos(turn) * far, bomb.holder.y + Math.sin(turn) * far);
    const fall = clamp((p - 0.65) / 0.35);
    const size = (1 - fall * 0.35) * s;
    oval(ctx, at.x, at.y - 16 * s, 15 * size, 9 * size, 'rgba(0, 0, 0, 0.6)');
    ctx.strokeStyle = 'rgba(255, 210, 63, 0.85)';
    ctx.lineWidth = s;
    ctx.beginPath();
    ctx.ellipse(at.x, at.y - 16 * s, 15 * size, 9 * size, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (fall <= 0) return;
    const y = lerp(-r * 3, at.y - HANDS * s, fall * fall);
    this._ball(ctx, at.x, y, r, 0, 0, bombColor(bomb.glow), 1);
  }

  private _drawBooms(ctx: Ctx) {
    const { s } = this._now;
    for (const boom of this._booms) {
      const { age } = boom;
      const foot = this._at(boom.x, boom.y);
      const y = foot.y - 24 * s;
      // 연기
      ctx.globalAlpha = clamp(1 - age) * 0.28;
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const far = (8 + age * 20) * s;
        const size = (6 + (i % 3) * 3 + age * 6) * s;
        oval(ctx, foot.x + Math.cos(a) * far, y + Math.sin(a) * far * 0.6 - age * 18 * s, size, size, '#6b6385');
      }
      // 불꽃 고리
      const grow = 1 - (1 - clamp(age / 0.45)) ** 3;
      ctx.globalAlpha = clamp(1 - age / 0.5) * 0.55;
      for (const [color, wide, k] of [
        ['#ff5a2a', 9, 1],
        ['#ffd23f', 5, 0.8],
        ['#ffffff', 2.5, 0.62],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = wide * s * (1 - grow * 0.7);
        ctx.beginPath();
        ctx.arc(foot.x, y, (6 + grow * 46) * s * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 파편
      ctx.globalAlpha = clamp(2 - age * 2);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.399;
        const speed = 45 + ((i * 37) % 50);
        const x = foot.x + Math.cos(a) * speed * age * s;
        const fy = y + (Math.sin(a) * speed * age + 90 * age * age) * s;
        const size = (1.2 + (i % 3) * 0.7) * s;
        oval(ctx, x, fy, size, size, i % 3 ? '#1b1626' : '#ffb02e');
      }
      ctx.globalAlpha = 1;
    }
  }

  private _drawFliers(ctx: Ctx) {
    const { s } = this._now;
    this._fly.forEach(({ x, y, age }, top) => {
      const k = clamp(age / FLY_TIME);
      const foot = this._at(x, y);
      const side = Math.sign(foot.x - this._now.cx) || 1;
      ctx.save();
      ctx.translate(foot.x + side * k * 50 * s, foot.y - 14 * s - (foot.y + 60 * s) * k ** 1.5);
      ctx.rotate(side * k * 17);
      ctx.scale(s, s);
      ctx.translate(0, 14);
      drawBody(ctx, 'shock', 0, this._look(top, 'hurt'));
      ctx.restore();
    });
  }

  private _drawNames(ctx: Ctx, order: Player[], ui: number, width: number) {
    const { s } = this._now;
    const size = clamp(s * 6, 11 * ui, 21 * ui);
    const draw = (top: Player, held: boolean) => {
      const foot = this._at(top.x, top.y);
      const big = held ? size * 1.45 : size;
      const room = (held ? 40 : 26) * s;
      const x = clamp(foot.x + this._motion(top).dx * s, room / 2 + 2, width - room / 2 - 2);
      const color = held ? GOLD : top.dummy ? '#c3c7d2' : '#ffffff';
      this._text(ctx, top.name, x, foot.y + big * 0.75, big, color, room);
    };
    // 폭탄 든 사람 이름이 위에 오게 나중에 그린다.
    order.filter((top) => !this._holding(top)).forEach((top) => draw(top, false));
    order.filter((top) => this._holding(top)).forEach((top) => draw(top, true));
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
      const w = image.width * k * Math.min(1, (room ?? Infinity) / (wide * k));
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
    const { s } = this._now;
    for (const { x, y, text, color, age } of this._stamps) {
      const foot = this._at(x, y);
      const size = Math.max(17 * ui, s * 9);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (STAMP_TIME - age) * 5);
      ctx.translate(foot.x, foot.y - 16 * s);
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

  private _drawLeft(ctx: Ctx, ui: number, width: number) {
    const people = this._sim.tops.filter((top) => !top.dummy).length;
    if (people === 0 || (this._sim.done && this._doneFor > SAVOR)) return;
    const size = 16 * ui;
    ctx.font = `bold ${size}px ${fontFamily}`;
    const text = `남은 사람 ${this._sim.alive} / ${people}`;
    const wide = ctx.measureText(text).width;
    // 폰에서는 위 가운데 버튼 막대가 넓어 그 아래로 내린다.
    const y = (width / ui > 420 ? 12 : 54) * ui;
    this._text(ctx, text, 12 * ui + wide / 2, y + size / 2, size, '#ffffff');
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

  // 마지막 연기. 둘 다 새까맣게 그을려 누가 졌는지 모르고, 연기는 그 모습이 비치게 옅다.
  private _drawSmoke(ctx: Ctx) {
    if (!this._smoke) return;
    const k = clamp(this._smoke.after / CLEAR);
    if (k >= 1) return;
    const { s } = this._now;
    ctx.save();
    if (this._smoke.after < 0) {
      for (const top of [...this._smoke.tops].sort((a, b) => a.y - b.y)) {
        const foot = this._at(top.x, top.y);
        oval(ctx, foot.x, foot.y, 10 * s, 3 * s, 'rgba(0, 0, 0, 0.4)');
        ctx.save();
        ctx.translate(foot.x + Math.sin(this._clock * 70) * 0.6 * s, foot.y);
        ctx.scale(s, s);
        drawBody(ctx, 'shock', 0, this._look(top, 'hurt'));
        for (const [x, y, r] of SOOT) oval(ctx, x, y, r * 1.2, r, 'rgba(24, 18, 30, 0.6)');
        ctx.restore();
      }
    }
    for (const spot of this._smoke.tops) {
      const foot = this._at(spot.x, spot.y);
      const cy = foot.y - 17 * s;
      ctx.globalAlpha = 0.3 * (1 - k) ** 1.5;
      for (let i = 0; i < 12; i++) {
        const turn = i * 2.4 + Math.sin(this._clock * 0.9 + i) * 0.12;
        // 걷힐 때는 바깥으로 밀려난다.
        const far = (i < 9 ? 19 : 8) * (1 + k * 0.9) * s;
        const size = (13 + ((i * 7) % 5) * 1.5) * s;
        const x = foot.x + Math.cos(turn) * far;
        const y = cy + Math.sin(turn) * far - k * 10 * s;
        const puff = ctx.createRadialGradient(x - size * 0.2, y - size * 0.35, 0, x, y, size);
        puff.addColorStop(0, ['#9a92b4', '#8a82a6', '#a69ebe'][i % 3]);
        puff.addColorStop(0.7, 'rgba(88, 80, 116, 0.6)');
        puff.addColorStop(1, 'rgba(74, 67, 96, 0)');
        ctx.fillStyle = puff;
        ctx.fillRect(x - size, y - size, size * 2, size * 2);
      }
    }
    ctx.restore();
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
      this._text(ctx, `${winner.rank}위 ${winner.name}`, x, y + hop + cell * 0.46, cell * 0.14, 'white');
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
