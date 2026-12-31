import { colorOf, inkOf } from '../colors';
import { fontFamily } from '../data/constants';
import type { ColorTheme } from '../types/ColorTheme';
import { canvasOf } from './raceArt';
import type { BattleSfx } from './sfx';
import { type BattleEvent, type BattleSim, BLAST_RADIUS, CAST_TIME, LIP_TIP, type Skill, type Top } from './sim';

// 비스듬히 내려다보는 각도. 세로를 이만큼 눌러 그린다.
const TILT = 0.7;
const TILT_TALL = 0.9; // 폰처럼 길쭉한 화면에서는 판을 덜 눕혀 위아래를 채운다

type Spark = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  hue: number;
  size: number;
};
type Line = { from: Top; x: number; y: number; angle: number; length: number; life: number };
// 판정 도장. 산 것과 떨어진 것은 글자·색·얼굴이 모두 달라야 한눈에 갈린다.
type Stamp = { top: Top; text: string; color: string; age: number; big: boolean };
// 화면 흔들림. 작은 충돌까지 흔들면 큰 사건이 묻히므로 셋만 두고, 나머지는 팽이만 반응한다.
// size 는 화면 짧은 변에 대한 비율, level 이 높은 것이 낮은 것을 덮는다.
const JOLTS = {
  tap: { level: 1, size: 0.013, length: 0.32, speed: 20 }, // 참가자 탈락, 젓가락: 밀린 쪽으로 툭
  burst: { level: 2, size: 0.026, length: 0.38, speed: 70 }, // 첫 격돌, 폭발, 딱밤: 짧고 세게 쾅
  final: { level: 3, size: 0.05, length: 1.2, speed: 15 }, // 승부를 끝내는 탈락: 밀린 쪽으로 크게 쿵, 긴 여운
};
const RUMBLE = 0.009; // 지진: 낮고 길게 우르르

type Ring = { x: number; y: number; life: number; size: number };

export const RED = '#e0202e';
const GREEN = '#12a150';
export const GOLD = '#d99400';

const SKILL_NAMES: Record<Skill, string> = { dash: '돌격', blast: '폭발', wall: '철벽' };
const THINGS = { stick: '나무젓가락', flick: '딱밤', quake: '지진' } as const;

/** 받침이 있으면 앞 조사, 없으면 뒤 조사를 붙인다. */
export function josa(word: string, withFinal: string, without: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 > 0 ? withFinal : without);
}

export const hueOf = (top: Top) => (top.dummy ? '#8b8f9a' : colorOf(top.hue, 85, 58));

// turn 은 화살표가 향하는 쪽. 옆으로 밀려나면 0, 위로 날아가면 -90도, 아래로 빠지면 90도.
type Kill = { top: Top; by: Top | null; thing: string; turn: number; won: boolean; age: number };
const KILL_TIME = 6;

export type BattleWinner = { name: string; hue: number; rank: number };

export class BattleView {
  protected _noun = '팽이';
  protected _credit = '밀어냄';
  private _kills: Kill[] = [];
  protected _sparks: Spark[] = [];
  protected _rings: Ring[] = [];
  protected _jolt: { kind: keyof typeof JOLTS; age: number; dx: number; dy: number } | null = null;
  protected _rumble = 0;
  protected _banner = { text: '', life: 0, color: RED };
  protected _stamps: Stamp[] = [];
  protected _dead = new Map<Top, string>();
  protected _tint = { color: RED, life: 0 };
  protected _count = { n: 0, life: 0 };
  protected _camX = 0;
  protected _camY = 0;
  protected _view = 11.5;
  private _lean = TILT; // 지금 화면에서 판을 눕힌 정도
  protected _shownRadius = 10;
  protected _fallen: { radius: number; life: number } | null = null;
  protected _doneFor = 0;
  protected _clock = 0;
  protected _lines: Line[] = [];
  protected _trails = new Map<Top, { x: number; y: number }[]>();
  protected _trailLeft = 0;
  protected _heartLeft = 0;
  protected _dim = 0;
  protected _quiet = false;
  protected _combo: { by: Top | null; count: number; left: number } = { by: null, count: 0, left: 0 };
  protected _prizeFirst = 1;
  protected _prizeLast = 1;

  constructor(
    protected _sim: BattleSim,
    protected _sfx: BattleSfx,
    protected _image: (name: string) => CanvasImageSource | undefined
  ) {}

  /** 당첨 구간(1부터 센 순위). '몇 명 더 떨어지면'을 보여 주는 데 쓴다. */
  setPrize(first: number, last: number) {
    this._prizeFirst = first;
    this._prizeLast = last;
  }

  handle(event: BattleEvent) {
    switch (event.type) {
      case 'count':
        this._count = { n: event.n, life: 0.75 };
        this._sfx.count(event.n);
        break;
      case 'hit':
        this._sfx.hit(event.power);
        // 화면은 젓가락에 맞았을 때만 흔든다. 팽이끼리의 충돌은 찌그러짐·불꽃·소리로 충분하다.
        if (!event.from) {
          const stick = this._sim.hazards.find((hazard) => hazard.type === 'stick');
          if (stick?.type === 'stick') this._shake('tap', stick.dx, stick.dy);
        }
        this._spray(event.x, event.y, Math.min(16, 2 + event.power), 2 + event.power * 0.5, 45);
        // 친 쪽 색으로 맞은 쪽이 날아가는 방향을 긋는다.
        if (event.from && event.to && event.power > 6) {
          const { from, to } = event;
          this._lines.push({
            from,
            x: to.x,
            y: to.y,
            angle: Math.atan2(to.vy, to.vx),
            length: Math.min(4.5, event.power * 0.32),
            life: 1,
          });
        }
        break;
      case 'skill':
        this._sfx.banner();
        break;
      case 'first':
        this._sfx.boom();
        this._shake('burst');
        this._rings.push({ x: event.x, y: event.y, life: 1, size: 6 });
        this._spray(event.x, event.y, 40, 10, 40);
        break;
      case 'danger':
        this._heartLeft = 0;
        // 변수 예고는 지우지 않는다. 확대가 끝나자마자 날아오기 때문이다.
        if (!this._sim.hazards.some((hazard) => hazard.warn > 0)) this._banner.life = 0;
        break;
      case 'boom':
        this._sfx.boom();
        this._shake('burst');
        this._rings.push({ x: event.x, y: event.y, life: 1, size: 5 });
        this._spray(event.x, event.y, 26, 9, 25);
        break;
      case 'save':
        this._sfx.save();
        if (event.zoom || this._sim.left <= 3) this._say(`${event.top.name} 구사일생!`, GREEN);
        this._stamp(event.top, '생존', GREEN, event.zoom);
        break;
      case 'out':
        this._sfx.fall();
        if (!event.top.dummy) this._shake(this._sim.left <= 0 ? 'final' : 'tap', event.top.x, event.top.y);
        this._spray(event.top.x, event.top.y, 20, 6, event.top.hue);
        if (!event.top.dummy) {
          const fate = this._fate(event.rank);
          this._dead.set(event.top, fate);
          // 한 번에 여럿을 날리면 그걸 크게 알린다.
          const chain = event.by !== null && event.by === this._combo.by && this._combo.left > 0;
          this._combo = { by: event.by, count: chain ? this._combo.count + 1 : 1, left: 1.3 };
          this._logKill(event.top, event.by, event.kind, fate);
          // 초반 탈락은 킬로그에만 남긴다. 가운데 큰 글씨는 한 번에 여럿, 당첨, 막판에만 쓴다.
          if (chain && event.by) {
            this._say(`${josa(event.by.name, '이', '가')} 한 번에 ${this._combo.count}명을 날렸다!`, RED);
          } else if (fate === '당첨' || this._sim.left <= 3) {
            this._say(this._blame(event.top, event.by, event.kind), RED);
          }
          this._stamp(event.top, fate, fate === '당첨' ? GOLD : RED, this._sim.verdict === event.top);
        }
        break;
      case 'crumble':
        this._sfx.crumble();
        this._fallen = { radius: this._shownRadius, life: 1 };
        this._shownRadius = this._sim.radius;
        break;
      case 'banner':
        this._sfx.banner();
        this._say(event.text, '#3a3f9e');
        break;
      case 'final':
        this._sfx.boom();
        this._say(`결승! ${event.tops.map((top) => top.name).join(' VS ')}`, GOLD);
        break;
      case 'done':
        this._sfx.win();
        break;
    }
  }

  /** 이미 같거나 큰 흔들림이 있으면 무시한다. 확대 중에는 판정이 날 때까지 흔들지 않는다. */
  protected _shake(kind: keyof typeof JOLTS, dx = 0, dy = 0) {
    if (this._sim.focus && !this._sim.verdict) return;
    if (this._jolt && JOLTS[this._jolt.kind].level >= JOLTS[kind].level) return;
    if (kind === 'tap' && this._rumble > 0.1) return;
    const dist = Math.hypot(dx, dy) || 1;
    this._jolt = { kind, age: 0, dx: dx / dist, dy: (dy / dist) * this._lean };
  }

  protected _shakeOffset(): { x: number; y: number } {
    if (this._sim.focus && !this._sim.verdict) return { x: 0, y: 0 };
    if (!this._jolt) {
      const sway = RUMBLE * this._rumble;
      return { x: Math.sin(this._clock * 31) * sway, y: Math.sin(this._clock * 43) * sway };
    }
    const { kind, age, dx, dy } = this._jolt;
    const { size, length, speed } = JOLTS[kind];
    const power = size * (1 - age / length) ** 2;
    if (kind === 'burst') return { x: Math.cos(age * speed) * power, y: Math.sin(age * speed * 1.3 + 1) * power };
    const swing = Math.cos(age * speed) * power;
    return { x: dx * swing, y: dy * swing };
  }

  protected _say(text: string, color: string) {
    this._banner = { text, life: 1.9, color };
  }

  protected _stamp(top: Top, text: string, color: string, big: boolean) {
    this._stamps = this._stamps.filter((stamp) => stamp.top !== top);
    this._stamps.push({ top, text, color, age: 0, big });
    if (big) this._tint = { color, life: 1 };
  }

  /** 이 순위로 떨어진 것이 무슨 뜻인가. 뒤에서 뽑을 때는 떨어진 사람이 당첨이다. */
  protected _fate(rank: number) {
    const people = this._sim.tops.filter((top) => !top.dummy).length;
    if (this._prizeLast - this._prizeFirst + 1 >= people) return `탈락 ${rank}위`;
    return rank >= this._prizeFirst && rank <= this._prizeLast ? '당첨' : '탈락';
  }

  protected _logKill(top: Top, by: Top | null, kind: Top['hitKind'], fate: string, turn = 0) {
    const thing = kind === 'none' || kind === 'top' ? '' : THINGS[kind];
    this._kills.unshift({ top, by, thing, turn, won: fate === '당첨', age: 0 });
    this._kills.length = Math.min(this._kills.length, 5);
  }

  protected _blame(top: Top, by: Top | null, kind: Top['hitKind']) {
    const victim = josa(top.name, '을', '를');
    if (by) return `${josa(by.name, '이', '가')} ${victim} 밀어냈다!`;
    if (kind === 'none' || kind === 'top') return `${top.name} 탈락!`;
    return `${josa(THINGS[kind], '이', '가')} ${victim} 날렸다!`;
  }

  protected _spray(x: number, y: number, count: number, speed: number, hue: number) {
    for (let i = 0; i < count && this._sparks.length < 300; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random());
      this._sparks.push({
        x,
        y,
        z: 0.6,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        vz: 2 + Math.random() * 5,
        life: 0.35 + Math.random() * 0.3,
        hue: hue + Math.random() * 20 - 10,
        size: 0.05 + Math.random() * 0.09,
      });
    }
  }

  update(dt: number) {
    this._clock += dt;
    const sim = this._sim;
    if (this._jolt) {
      this._jolt.age += dt;
      if (this._jolt.age >= JOLTS[this._jolt.kind].length) this._jolt = null;
    }
    const quaking = sim.hazards.some((hazard) => hazard.type === 'quake' && hazard.warn <= 0);
    this._rumble += ((quaking ? 1 : 0) - this._rumble) * Math.min(1, dt * 6);
    this._banner.life -= dt;
    this._count.life -= dt;
    this._combo.left -= dt;
    this._tint.life = Math.max(0, this._tint.life - dt * 1.3);
    this._stamps.forEach((stamp) => (stamp.age += dt));
    this._kills.forEach((kill) => (kill.age += dt));
    this._kills = this._kills.filter((kill) => kill.age < KILL_TIME);
    this._stamps = this._stamps.filter((stamp) => stamp.age < 1.25);
    if (sim.done) this._doneFor += dt;
    if (this._fallen) {
      this._fallen.life -= dt * 1.6;
      if (this._fallen.life <= 0) this._fallen = null;
    }
    this._rings.forEach((ring) => (ring.life -= dt * 2.4));
    this._rings = this._rings.filter((ring) => ring.life > 0);
    this._sparks.forEach((spark) => {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.z = Math.max(0, spark.z + spark.vz * dt);
      spark.vz -= 18 * dt;
      spark.life -= dt;
    });
    this._sparks = this._sparks.filter((spark) => spark.life > 0);

    this._lines.forEach((line) => (line.life -= dt * (sim.focus ? 0.5 : 2.2)));
    this._lines = this._lines.filter((line) => line.life > 0);
    this._ambient(dt);

    // 떨어질지 말지 갈리는 동안: 다가가고, 주위를 어둡게 하고, 심장이 점점 빨리 뛴다.
    const focus = sim.focus;
    const quiet = focus !== null && !sim.verdict;
    if (quiet !== this._quiet) this._sfx.hush(quiet);
    this._quiet = quiet;
    this._dim += ((focus ? 1 : 0) - this._dim) * Math.min(1, dt * (focus ? 7 : 5));
    // 막판에는 확대하지 않을 때도, 누군가 끝에 걸리면 심장이 뛴다. 고비에 가까울수록 빨라진다.
    const edge = Math.max(0, ...sim.tops.map((top) => (top.state === 'edge' && !top.dummy ? top.over : 0)));
    if (!sim.done && !sim.verdict && (focus || (sim.phase === 'clash' && sim.left <= 3 && edge > 0))) {
      this._heartLeft -= dt;
      if (this._heartLeft <= 0) {
        this._sfx.heart();
        this._heartLeft = 0.68 - 0.34 * Math.min(1, edge / LIP_TIP);
      }
    }

    const aim = this._aim(focus);
    const ease = Math.min(1, dt * (aim.speed ?? (focus ? 6.5 : 2.2)));
    this._view += (aim.view - this._view) * ease;
    this._camX += (aim.x - this._camX) * ease;
    this._camY += (aim.y - this._camY) * ease;
  }

  /** 판에서 늘 일어나는 자잘한 효과: 꼬리, 바닥 불꽃, 부스러기 */
  protected _ambient(dt: number) {
    const sim = this._sim;
    this._trailLeft -= dt * (sim.focus ? 0.3 : 1);
    if (this._trailLeft <= 0) {
      this._trailLeft = 0.025;
      sim.tops.forEach((top) => {
        const trail = this._trails.get(top) ?? [];
        const flying = sim.phase === 'clash' && top.state === 'in' && Math.hypot(top.vx, top.vy) > 5;
        if (flying) trail.push({ x: top.x, y: top.y });
        if (trail.length > (flying ? 12 : 0)) trail.shift();
        this._trails.set(top, trail);
        // 토크가 센 팽이일수록 바닥에서 불꽃이 많이 튄다.
        if (sim.running && !sim.focus && top.state === 'in' && Math.random() < (top.torque - 0.6) * 0.5)
          this._spray(top.x, top.y, 1, 2 + top.torque, 48);
      });
    }

    // 무너지는 가장자리에서 부스러기가 계속 떨어진다.
    if (sim.phase === 'clash' && !sim.done && !sim.focus && Math.random() < dt * 25) {
      const angle = Math.random() * Math.PI * 2;
      this._spray(Math.cos(angle) * sim.radius, Math.sin(angle) * sim.radius, 2, 1.5, 28);
    }
  }

  /** 판 바탕에 지금 판 위에 있는 수를 크게 깐다. 꽝을 섞었으면 내역도 붙인다. */
  protected _drawTally(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    squash: number,
    dark: boolean,
    alpha: number
  ) {
    const sim = this._sim;
    const total = sim.tops.filter((top) => top.state !== 'out').length;
    if (total === 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, squash);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = dark ? 'white' : '#141e46';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${size}px ${fontFamily}`;
    ctx.fillText(String(total), 0, 0);
    if (sim.tops.some((top) => top.dummy)) {
      ctx.font = `bold ${size * 0.2}px ${fontFamily}`;
      ctx.fillText(`사람 ${sim.alive} · 꽝 ${total - sim.alive}`, 0, size * 0.62);
    }
    ctx.restore();
  }

  /** 카메라가 볼 곳과 담을 넓이 */
  protected _aim(focus: Top | null): { view: number; x: number; y: number; speed?: number } {
    const sim = this._sim;
    // 판이 좁아지는 만큼 카메라도 다가간다. 확대할 때도 누가 와서 부딪히는지는 보이게 판 쪽을 함께 담는다.
    const wide = Math.max(sim.radius * (this._lean > TILT ? 1.12 : 1.22) + 0.6, 3.6);
    const close = Math.min(wide, Math.max(3.4, (focus?.r ?? 1) * 3.8));
    return focus ? { view: close, x: focus.x * 0.85, y: focus.y * 0.85 } : { view: wide, x: 0, y: 0 };
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    ui: number,
    theme: ColorTheme,
    winners: BattleWinner[]
  ) {
    const dark = theme.background === 'black';
    const sim = this._sim;
    this._lean = height > width * 1.3 ? TILT_TALL : TILT;
    const scale = Math.min(width / 2, height / 2 / this._lean / 1.12) / this._view;
    const shake = this._shakeOffset();
    const short = Math.min(width, height);
    const cx = width / 2 + shake.x * short - this._camX * scale;
    const cy = height * 0.55 + shake.y * short - this._camY * scale * this._lean;
    const px = (x: number) => cx + x * scale;
    const py = (y: number, z = 0) => cy + (y * this._lean - z) * scale;

    ctx.save();
    const glow = ctx.createRadialGradient(
      width / 2,
      height * 0.55,
      0,
      width / 2,
      height * 0.55,
      Math.max(width, height) * 0.7
    );
    glow.addColorStop(0, dark ? '#26204a' : '#ffffff');
    glow.addColorStop(1, dark ? '#07060f' : '#cfd6e6');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // 떨어지는 팽이 중 판 뒤쪽 것은 판보다 먼저 그려야 뒤로 사라진다.
    const order = sim.tops.filter((top) => top.state !== 'out' || top.fall < 1.2).sort((a, b) => a.y - b.y);
    const behind = (top: Top) => top.state === 'out' && top.fall > 0 && top.y < 0;
    order.filter(behind).forEach((top) => this._drawTop(ctx, top, px, py, scale));

    if (this._fallen) {
      ctx.globalAlpha = Math.max(0, this._fallen.life);
      this._disc(
        ctx,
        cx,
        cy + (1 - this._fallen.life) ** 2 * 6 * scale,
        this._fallen.radius * scale,
        0.5 * scale,
        '#5b3140',
        '#3a1d28'
      );
      ctx.globalAlpha = 1;
    }
    this._disc(
      ctx,
      cx,
      cy,
      sim.radius * scale,
      0.7 * scale,
      dark ? '#3d5a80' : '#e8c48f',
      dark ? '#22354f' : '#a97b45'
    );
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.14)' : 'rgba(120,70,20,0.25)';
    ctx.lineWidth = Math.max(1, scale * 0.05);
    [0.33, 0.66].forEach((part) => this._ellipse(ctx, cx, cy, sim.radius * part * scale, true));

    ctx.strokeStyle = sim.safe ? '#7CFFB2' : '#ff6b6b';
    ctx.lineWidth = scale * (sim.safe ? 0.18 : 0.1);
    this._ellipse(ctx, cx, cy, sim.radius * scale, true);

    // 3 2 1 을 세는 동안에는 숫자끼리 겹치지 않게 비운다.
    if (!sim.done && this._count.life <= 0) {
      this._drawTally(ctx, cx, cy, sim.radius * 0.62 * scale, this._lean, dark, sim.running ? 0.16 : 0.6);
    }

    this._drawHazardsBelow(ctx, px, py, scale);
    this._rings.forEach((ring) => {
      ctx.globalAlpha = ring.life;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = scale * 0.35 * ring.life;
      this._ellipse(ctx, px(ring.x), py(ring.y), ring.size * (1 - ring.life * ring.life) * scale, true);
      ctx.globalAlpha = 1;
    });

    this._drawPushes(ctx, px, py, scale);
    this._drawSkills(ctx, px, py, scale);
    if (this._dim > 0.02) this._drawSpotlight(ctx, width, height, px(this._camX), py(this._camY, 0.6), scale);

    order.filter((top) => !behind(top)).forEach((top) => this._drawTop(ctx, top, px, py, scale));
    order
      .filter((top) => top.state !== 'out' || top.fall === 0)
      .forEach((top) => this._drawName(ctx, top, px(top.x), py(top.y), scale, ui, dark));

    this._sparks.forEach((spark) => {
      ctx.globalAlpha = Math.min(1, spark.life * 4);
      ctx.fillStyle = `hsl(${spark.hue} 100% 65%)`;
      const size = spark.size * scale;
      ctx.fillRect(px(spark.x) - size / 2, py(spark.y, spark.z) - size / 2, size, size);
    });
    ctx.globalAlpha = 1;
    this._drawSticks(ctx, px, py, scale);
    this._drawGauges(ctx, px, py, scale, ui);

    this._drawHud(ctx, width, height, ui, dark);
    if (sim.focus && this._dim > 0.2) this._drawFocusCard(ctx, width, height, ui, sim.focus);
    if (!sim.done) this._drawStamps(ctx, width, height, ui, px, py, scale);
    if (!sim.done || this._doneFor <= 0.6) this._drawKills(ctx, width, height, ui);
    if (sim.done && this._doneFor > 0.6) this._drawWinners(ctx, width, height, dark, winners);
    ctx.restore();
  }

  protected _ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, stroke: boolean) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * this._lean, 0, 0, Math.PI * 2);
    if (stroke) ctx.stroke();
    else ctx.fill();
  }

  protected _disc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    thick: number,
    face: string,
    side: string
  ) {
    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.ellipse(x, y + thick, r, r * this._lean, 0, 0, Math.PI);
    ctx.ellipse(x, y, r, r * this._lean, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = face;
    this._ellipse(ctx, x, y, r, false);
  }

  protected _drawTop(
    ctx: CanvasRenderingContext2D,
    top: Top,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    const sim = this._sim;
    const r = top.r * top.grow * scale;
    const drop = top.state === 'out' ? top.fall : 0;
    // 떨어질 때는 판 바깥쪽으로 밀리며 가라앉는다.
    const push = 1 + drop * 0.35;
    const x = px(top.x * push);
    const y = py(top.y * push, -drop * drop * 9);
    const color = hueOf(top);

    ctx.save();
    ctx.globalAlpha =
      Math.max(0, 1 - drop * 0.8) *
      (sim.focus && sim.focus !== top && sim.focus.hitBy !== top ? 1 - 0.65 * this._dim : 1);
    if (!drop) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      this._ellipse(ctx, x, y + r * 0.12, r * 0.95, false);
    }
    ctx.translate(x, y);
    // 센 충돌 뒤에는 휘청이고, 가장자리에 걸리면 바깥으로 기울어 버틴다.
    // 기운 만큼이 실제로 밖으로 나간 거리다. 돌아오면 서고, 더 나가면 넘어간다.
    const side = Math.sign(top.x || 1);
    const lean = top.state === 'edge' ? side * (0.15 + top.over * 1.05) : top.state === 'out' ? side * 0.75 : 0;
    const tremble = Math.sin(this._clock * 22 + top.id) * (top.state === 'edge' ? 0.05 : 0.32 * top.wobble);
    ctx.rotate(lean + tremble + drop * 5 * side);
    ctx.rotate(top.squashAngle);
    ctx.scale(1 - top.squash * 0.38, 1 + top.squash * 0.3);
    ctx.rotate(-top.squashAngle);

    // 몸통: 아래가 뾰족한 팽이
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-r, -r * 0.5);
    ctx.quadraticCurveTo(-r * 0.45, r * 0.05, 0, r * 0.32);
    ctx.quadraticCurveTo(r * 0.45, r * 0.05, r, -r * 0.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.5, r, r * TILT * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
    // 회전하는 줄무늬
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let i = 0; i < 3; i++) {
      const at = top.spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.5);
      ctx.ellipse(0, -r * 0.5, r * 0.97, r * TILT * 0.72, 0, at, at + 0.5);
      ctx.fill();
    }

    // 얼굴은 돌지 않는다. 누가 누구인지 늘 보여야 한다.
    const fr = r * 0.86;
    const fy = -r * 1.12;
    this._drawFace(ctx, top, 0, fy, fr, color);
    if (this._isDead(top)) this._drawDead(ctx, 0, fy, fr);
    if (top.flash > 0 && top.state !== 'out') {
      ctx.globalAlpha *= top.flash * 0.9;
      ctx.fillStyle = 'white';
      ctx.beginPath();
      ctx.arc(0, fy, fr * 1.06, 0, Math.PI * 2);
      ctx.ellipse(0, -r * 0.5, r, r * TILT * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 이름은 팽이를 다 그린 뒤에 얹는다. 같이 그리면 앞쪽 팽이가 뒤쪽 이름을 가린다.
  protected _drawName(
    ctx: CanvasRenderingContext2D,
    top: Top,
    x: number,
    y: number,
    scale: number,
    ui: number,
    dark: boolean
  ) {
    const r = top.r * top.grow * scale;
    const size = Math.max(9 * ui, Math.min(20 * ui, r * 0.5));
    ctx.font = `bold ${size}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = Math.max(2, size * 0.22);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = dark ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.9)';
    ctx.fillStyle = top.dummy ? '#a5a9b5' : dark ? 'white' : '#1b1b28';
    ctx.strokeText(top.name, x, y + r * 0.3);
    ctx.fillText(top.name, x, y + r * 0.3);
  }

  // 기술은 모으는 동안 어디로 무엇을 할지 바닥에 드러난다.
  protected _drawSkills(
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    this._sim.tops.forEach((top) => {
      if (top.state === 'out') return;
      ctx.strokeStyle = ctx.fillStyle = hueOf(top);
      if (top.wallLeft > 0) {
        ctx.globalAlpha = Math.min(1, top.wallLeft) * 0.9;
        ctx.lineWidth = scale * 0.22;
        this._ellipse(ctx, px(top.x), py(top.y), top.r * top.grow * 1.35 * scale, true);
      }
      if (top.castLeft > 0) {
        const charge = 1 - top.castLeft / CAST_TIME;
        ctx.lineWidth = scale * 0.12;
        if (top.skill === 'blast') {
          ctx.globalAlpha = 0.16 + 0.2 * charge;
          this._ellipse(ctx, px(top.x), py(top.y), BLAST_RADIUS * charge * scale, false);
          ctx.globalAlpha = 0.8;
          this._ellipse(ctx, px(top.x), py(top.y), BLAST_RADIUS * scale, true);
        } else if (top.skill === 'dash' && top.target) {
          ctx.globalAlpha = 0.35 + 0.5 * charge;
          ctx.lineWidth = scale * 0.35;
          ctx.setLineDash([scale * 0.5, scale * 0.45]);
          ctx.beginPath();
          ctx.moveTo(px(top.x), py(top.y));
          ctx.lineTo(px(top.target.x), py(top.target.y));
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    });
    ctx.globalAlpha = 1;
  }

  // 가장자리에 걸린 팽이의 남은 거리와, 쓰려는 기술의 이름
  protected _drawGauges(
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number,
    ui: number
  ) {
    this._sim.tops.forEach((top) => {
      if (top.state === 'out' || top.dummy) return;
      const r = top.r * top.grow * scale;
      const x = px(top.x);
      const y = py(top.y) - r * 1.12;
      if (top.castLeft > 0) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        this._label(
          ctx,
          `${SKILL_NAMES[top.skill]}!`,
          x,
          y - r * 1.5,
          Math.max(14 * ui, r * 0.62),
          hueOf(top),
          '#1b1b28'
        );
      }
      if (top.over <= 0.05 || this._sim.done) return;
      // 고리가 다 차면 떨어진다. 흰 눈금을 넘으면 혼자 힘으로는 돌아오지 못한다.
      const from = -Math.PI / 2;
      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(3, r * 0.2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, r * 1.14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = top.over > LIP_TIP ? RED : '#ffb020';
      ctx.beginPath();
      ctx.arc(x, y, r * 1.14, from, from + Math.PI * 2 * Math.min(1, top.over));
      ctx.stroke();
      ctx.strokeStyle = 'white';
      ctx.beginPath();
      ctx.arc(x, y, r * 1.14, from + Math.PI * 2 * LIP_TIP - 0.05, from + Math.PI * 2 * LIP_TIP + 0.05);
      ctx.stroke();
    });
  }

  protected _isDead(top: Top) {
    return this._dead.get(top)?.startsWith('탈락') ?? false;
  }

  protected _drawStamps(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    ui: number,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    if (this._tint.life > 0) {
      // 화면 테두리도 판정 색으로 번쩍인다.
      const edge = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.3,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.65
      );
      edge.addColorStop(0, 'rgba(0, 0, 0, 0)');
      edge.addColorStop(1, this._tint.color);
      ctx.globalAlpha = this._tint.life * 0.85;
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, width, height);
    }
    this._stamps.forEach((stamp) => {
      const { top, text, color, age, big } = stamp;
      const size = big ? Math.min(width * 0.13, height * 0.11) : Math.max(17 * ui, top.r * scale * 0.7);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1.25 - age) * 5);
      if (big) ctx.translate(width / 2, height * 0.7);
      else ctx.translate(px(top.x), py(top.y) - top.r * scale * 2.3);
      ctx.rotate(-0.12);
      // 도장처럼 크게 내려와 쾅 찍힌다.
      const slam = 1 + Math.max(0, 1 - age / 0.12) * 1.2;
      ctx.scale(slam, slam);
      this._drawStamp(ctx, text, color, size);
      ctx.restore();
    });
  }

  protected _drawStamp(ctx: CanvasRenderingContext2D, text: string, color: string, size: number) {
    ctx.font = `900 ${size}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size * 0.7;
    const h = size * 1.35;
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = 'white';
    ctx.lineWidth = size * 0.08;
    ctx.strokeRect(-w / 2 + size * 0.09, -h / 2 + size * 0.09, w - size * 0.18, h - size * 0.18);
    ctx.fillStyle = 'white';
    ctx.fillText(text, 0, size * 0.04);
  }

  /** 탈락한 얼굴은 잿빛에 빨간 가위표. */
  protected _drawDead(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r * 1.08, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(x - r * 1.1, y - r * 1.1, r * 2.2, r * 2.2);
    ctx.restore();
    ctx.lineCap = 'round';
    [
      { color: 'white', width: 0.34 },
      { color: RED, width: 0.22 },
    ].forEach((line) => {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = r * line.width;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.6, y - r * 0.6);
      ctx.lineTo(x + r * 0.6, y + r * 0.6);
      ctx.moveTo(x + r * 0.6, y - r * 0.6);
      ctx.lineTo(x - r * 0.6, y + r * 0.6);
      ctx.stroke();
    });
  }

  /** 옆 메뉴 명단에 붙일 얼굴 */
  faces() {
    return this._sim.tops
      .filter((top) => !top.dummy)
      .map((top) => {
        const [canvas, ctx] = canvasOf(72, 72);
        this._drawFace(ctx, { name: top.name }, 36, 36, 32, hueOf(top));
        return { name: top.name, canvas };
      });
  }

  protected _drawFace(
    ctx: CanvasRenderingContext2D,
    who: { name: string; dummy?: boolean; state?: string },
    x: number,
    y: number,
    r: number,
    color: string
  ) {
    const image = who.dummy ? undefined : this._image(who.name);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.08, 0, Math.PI * 2);
    ctx.fill();
    if (image) {
      ctx.drawImage(image, x - r, y - r, r * 2, r * 2);
      return;
    }
    ctx.fillStyle = who.dummy ? '#c9ccd4' : '#fff4e2';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b2b38';
    ctx.fillStyle = '#2b2b38';
    ctx.lineWidth = r * 0.13;
    ctx.lineCap = 'round';
    [-1, 1].forEach((side) => {
      ctx.beginPath();
      if (who.dummy) {
        ctx.moveTo(x + side * r * 0.35 - r * 0.15, y - r * 0.3);
        ctx.lineTo(x + side * r * 0.35 + r * 0.15, y);
        ctx.moveTo(x + side * r * 0.35 + r * 0.15, y - r * 0.3);
        ctx.lineTo(x + side * r * 0.35 - r * 0.15, y);
        ctx.stroke();
      } else {
        ctx.arc(x + side * r * 0.33, y - r * 0.1, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.beginPath();
    if (who.state === 'edge') ctx.arc(x, y + r * 0.42, r * 0.16, 0, Math.PI * 2);
    else ctx.arc(x, y + r * 0.2, r * 0.3, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // 튕겨 나가는 길을 친 사람 색으로 남기고, 센 충돌에는 화살표를 긋는다.
  protected _drawPushes(
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    ctx.lineCap = 'round';
    this._trails.forEach((trail, top) => {
      ctx.strokeStyle = top.hitBy ? hueOf(top.hitBy) : '#ffd166';
      for (let i = 1; i < trail.length; i++) {
        ctx.globalAlpha = (i / trail.length) * 0.6;
        ctx.lineWidth = top.r * scale * 1.1 * (i / trail.length);
        ctx.beginPath();
        ctx.moveTo(px(trail[i - 1].x), py(trail[i - 1].y));
        ctx.lineTo(px(trail[i].x), py(trail[i].y));
        ctx.stroke();
      }
    });
    this._lines.forEach((line) => {
      const reach = line.length * (1 - line.life ** 3 * 0.6);
      const tx = px(line.x + Math.cos(line.angle) * reach);
      const ty = py(line.y + Math.sin(line.angle) * reach);
      const angle = Math.atan2(ty - py(line.y), tx - px(line.x));
      const head = scale * 0.55;
      ctx.globalAlpha = Math.min(1, line.life * 1.6);
      ctx.strokeStyle = ctx.fillStyle = hueOf(line.from);
      ctx.lineWidth = scale * 0.26;
      ctx.beginPath();
      ctx.moveTo(px(line.x), py(line.y));
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(angle) * head, ty + Math.sin(angle) * head);
      ctx.lineTo(tx + Math.cos(angle + 2.2) * head, ty + Math.sin(angle + 2.2) * head);
      ctx.lineTo(tx + Math.cos(angle - 2.2) * head, ty + Math.sin(angle - 2.2) * head);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  protected _drawSpotlight(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    x: number,
    y: number,
    scale: number
  ) {
    const shade = ctx.createRadialGradient(x, y, scale * 1.2, x, y, scale * 4.5);
    shade.addColorStop(0, 'rgba(5, 3, 15, 0)');
    shade.addColorStop(1, `rgba(5, 3, 15, ${0.78 * this._dim})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
  }

  // 확대 화면 아래: 누가(무엇이) 누구를 밀었나
  protected _drawFocusCard(ctx: CanvasRenderingContext2D, width: number, height: number, ui: number, top: Top) {
    const r = Math.min(height * 0.07, width * 0.08);
    const y = height * 0.84;
    const size = Math.max(12 * ui, r * 0.5);
    const gap = Math.min(width * 0.2, r * 3.4);
    ctx.save();
    ctx.globalAlpha = this._dim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const kind = this._sim.phaseTime - top.hitAt < 4 ? top.hitKind : 'none';
    const by = kind === 'top' ? top.hitBy : null;
    const thing = kind !== 'top' && kind !== 'none' ? THINGS[kind] : '';
    const left = width / 2 - gap;
    const right = by || thing ? width / 2 + gap : width / 2;
    if (by) {
      this._drawFace(ctx, by, left, y, r, hueOf(by));
      this._label(ctx, by.name, left, y + r * 1.45, size, 'white', '#1b1b28');
    } else if (thing) {
      this._label(ctx, thing, left, y, size * 1.3, '#ffd166', '#1b1b28');
    }
    if (by || thing) {
      const w = gap * 0.42;
      ctx.strokeStyle = ctx.fillStyle = '#ff5a5a';
      ctx.lineWidth = r * 0.26;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(width / 2 - w, y);
      ctx.lineTo(width / 2 + w * 0.5, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(width / 2 + w, y);
      ctx.lineTo(width / 2 + w * 0.3, y - r * 0.42);
      ctx.lineTo(width / 2 + w * 0.3, y + r * 0.42);
      ctx.fill();
    }
    this._drawFace(ctx, top, right, y, r, hueOf(top));
    if (this._isDead(top)) this._drawDead(ctx, right, y, r);
    this._label(ctx, top.name, right, y + r * 1.45, size, 'white', '#1b1b28');
    ctx.restore();
  }

  /** 지금 떨어지는 것이 무슨 뜻인지. 전원 순위를 매기는 판에는 할 말이 없다. */
  protected _stakes() {
    const alive = this._sim.alive;
    const people = this._sim.tops.filter((top) => !top.dummy).length;
    const first = this._prizeFirst;
    const last = this._prizeLast;
    if (last - first + 1 >= people) return '';
    if (first === 1)
      return alive > last
        ? `${last > 1 ? '당첨 확정' : '우승'}까지 ${alive - last}명 탈락`
        : last > 1
          ? '당첨 확정 · 순위 결정전'
          : '';
    return alive > last ? `당첨까지 ${alive - last}명` : `지금 떨어지면 당첨! 남은 자리 ${alive - first + 1}`;
  }

  protected _drawHazardsBelow(
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    const blink = 0.4 + 0.35 * Math.sin(this._clock * 20);
    this._sim.hazards.forEach((hazard) => {
      if (hazard.type === 'flick') {
        ctx.fillStyle = `rgba(255, 90, 60, ${blink * 0.6})`;
        this._ellipse(ctx, px(hazard.x), py(hazard.y), hazard.radius * scale, false);
        // 손가락 그림자 대신 과녁이 조여 든다.
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = scale * 0.14;
        this._ellipse(ctx, px(hazard.x), py(hazard.y), hazard.radius * Math.max(0.05, hazard.warn / 1.1) * scale, true);
      } else if (hazard.type === 'stick' && hazard.warn > 0) {
        const nx = -hazard.dy * hazard.half;
        const ny = hazard.dx * hazard.half;
        const ex = hazard.x + hazard.dx * 32;
        const ey = hazard.y + hazard.dy * 32;
        ctx.fillStyle = `rgba(255, 209, 102, ${blink * 0.4})`;
        ctx.beginPath();
        ctx.moveTo(px(hazard.x + nx), py(hazard.y + ny));
        ctx.lineTo(px(ex + nx), py(ey + ny));
        ctx.lineTo(px(ex - nx), py(ey - ny));
        ctx.lineTo(px(hazard.x - nx), py(hazard.y - ny));
        ctx.fill();
      }
    });
  }

  protected _drawSticks(
    ctx: CanvasRenderingContext2D,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    this._sim.hazards.forEach((hazard) => {
      if (hazard.type !== 'stick' || hazard.warn > 0) return;
      const ax = Math.cos(hazard.angle) * hazard.half;
      const ay = Math.sin(hazard.angle) * hazard.half;
      [0, 0.45].forEach((gap) => {
        const ox = -hazard.dx * gap;
        const oy = -hazard.dy * gap;
        ctx.lineCap = 'round';
        [
          { z: 0, color: 'rgba(0, 0, 0, 0.3)', width: 0.34 },
          { z: 0.6, color: '#8a5a2b', width: 0.4 },
          { z: 0.68, color: '#f0cf9a', width: 0.24 },
        ].forEach((line) => {
          ctx.strokeStyle = line.color;
          ctx.lineWidth = line.width * scale;
          ctx.beginPath();
          ctx.moveTo(px(hazard.x + ox - ax), py(hazard.y + oy - ay, line.z));
          ctx.lineTo(px(hazard.x + ox + ax), py(hazard.y + oy + ay, line.z));
          ctx.stroke();
        });
      });
    });
  }

  protected _label(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    size: number,
    fill: string,
    outline: string
  ) {
    ctx.font = `900 ${size}px ${fontFamily}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = outline;
    ctx.fillStyle = fill;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }

  protected _drawHud(ctx: CanvasRenderingContext2D, width: number, height: number, ui: number, dark: boolean) {
    const sim = this._sim;
    const people = sim.tops.filter((top) => !top.dummy);

    // 왼쪽 위 생존 명단. 자리가 모자라면 인원수만 보여 준다.
    const row = 15 * ui;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `bold ${13 * ui}px ${fontFamily}`;
    ctx.fillStyle = dark ? 'white' : '#1b1b28';
    // 폰에서는 위 가운데 배속 버튼이 넓어 그 아래로 내린다.
    ctx.fillText(`남은 ${this._noun} ${sim.alive} / ${people.length}`, 10 * ui, (width / ui > 420 ? 22 : 66) * ui);
    if (sim.running && people.length * row < height * 0.6 && width / ui > 420) {
      people.forEach((top, i) => {
        const out = top.state === 'out';
        const y = 22 * ui + row * (i + 1.2);
        ctx.font = `${out ? '' : 'bold '}${11 * ui}px ${fontFamily}`;
        const fate = this._dead.get(top);
        ctx.globalAlpha = out && fate !== '당첨' ? 0.6 : 1;
        ctx.fillStyle =
          fate === '당첨'
            ? GOLD
            : out
              ? '#8b8f9a'
              : top.state === 'edge'
                ? '#ff6b6b'
                : inkOf(top.hue, 85, dark ? 68 : 38);
        ctx.fillText(
          top.name + (fate ? `  ${fate}` : '') + (top.kos > 0 ? `  ${this._credit} ${top.kos}` : ''),
          10 * ui,
          y
        );
        if (out && fate !== '당첨')
          ctx.fillRect(9 * ui, y - 4 * ui, ctx.measureText(top.name).width + 2 * ui, 1.5 * ui);
      });
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this._count.life > 0) {
      const size = height * (0.22 + this._count.life * 0.16);
      ctx.globalAlpha = Math.min(1, this._count.life * 3);
      this._label(
        ctx,
        this._count.n > 0 ? String(this._count.n) : '시작!',
        width / 2,
        height * 0.45,
        size,
        '#ffd166',
        '#1b1b28'
      );
      ctx.globalAlpha = 1;
    }
    const stakes = sim.running && !sim.done ? this._stakes() : '';
    if (stakes) {
      const hot = stakes.startsWith('지금') || sim.focus !== null;
      this._label(
        ctx,
        stakes,
        width / 2,
        width / ui > 420 ? height * 0.1 : 92 * ui,
        15 * ui * (hot ? 1.25 : 1),
        hot ? '#ffd166' : 'white',
        '#1b1b28'
      );
    }
    if (this._banner.life > 0 && !sim.done) {
      const pop = Math.max(0, this._banner.life - 1.7) * 2.5;
      ctx.globalAlpha = Math.min(1, this._banner.life * 3);
      this._label(
        ctx,
        this._banner.text,
        width / 2,
        height * 0.17,
        Math.min(width * 0.06, 34 * ui) * (1 + pop),
        '#ffffff',
        this._banner.color
      );
      ctx.globalAlpha = 1;
    }
  }

  // 오른쪽 위 킬로그: 밀친 사람 » 떨어진 사람. 새 줄이 맨 위로 들어오고 오래된 줄은 흐려진다.
  protected _drawKills(ctx: CanvasRenderingContext2D, width: number, height: number, ui: number) {
    const row = 27 * ui;
    const r = 9 * ui;
    const gap = 6 * ui;
    // 창이 좁으면 위 가운데 버튼 막대와 겹치지 않게 내린다. 폰에서는 판을 가리지 않게 맨 아래에 두 줄만.
    const narrow = width / ui <= 420;
    const first = narrow ? height - 92 * ui : (width / ui > 1000 ? 12 : 50) * ui;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${13 * ui}px ${fontFamily}`;
    (narrow ? this._kills.slice(0, 2) : this._kills).forEach((kill, i) => {
      const killer = kill.by?.name ?? kill.thing;
      const killerFace = kill.by ? r * 2 + gap : 0;
      const killerWidth = killer ? killerFace + ctx.measureText(killer).width + gap : 0;
      const w = gap * 2 + killerWidth + 14 * ui + gap + r * 2 + gap + ctx.measureText(kill.top.name).width;
      const enter = (1 - Math.min(1, kill.age / 0.18)) ** 2;
      let x = width - 10 * ui - w + enter * w;
      const y = first + row * i;
      const mid = y + row * 0.45;
      ctx.globalAlpha = Math.min(1, (KILL_TIME - kill.age) * 2);
      ctx.fillStyle = 'rgba(10, 11, 22, 0.78)';
      ctx.fillRect(x, y, w, row * 0.9);
      // 방금 들어온 줄은 테두리가 번쩍인다. 당첨은 계속 금색이다.
      if (kill.won || kill.age < 1) {
        ctx.strokeStyle = kill.won ? GOLD : `rgba(255, 90, 90, ${1 - kill.age})`;
        ctx.lineWidth = 2 * ui;
        ctx.strokeRect(x, y, w, row * 0.9);
      }
      x += gap;
      if (kill.by) {
        this._drawFace(ctx, { name: kill.by.name, dummy: kill.by.dummy }, x + r, mid, r, hueOf(kill.by));
        x += killerFace;
      }
      if (killer) {
        ctx.fillStyle = kill.by && !kill.by.dummy ? inkOf(kill.by.hue, 90, 72) : '#c9ccd4';
        ctx.fillText(killer, x, mid);
        x += killerWidth - killerFace;
      }
      ctx.strokeStyle = '#ff5a5a';
      ctx.lineWidth = 2.5 * ui;
      ctx.lineCap = 'round';
      ctx.save();
      ctx.translate(x + 7 * ui, mid);
      ctx.rotate(kill.turn);
      ctx.beginPath();
      [-5, 1].forEach((left) => {
        ctx.moveTo(left * ui, -4 * ui);
        ctx.lineTo((left + 4) * ui, 0);
        ctx.lineTo(left * ui, 4 * ui);
      });
      ctx.stroke();
      ctx.restore();
      x += 14 * ui + gap;
      this._drawFace(ctx, { name: kill.top.name, state: 'edge' }, x + r, mid, r, hueOf(kill.top));
      if (!kill.won) this._drawDead(ctx, x + r, mid, r);
      ctx.fillStyle = 'white';
      ctx.fillText(kill.top.name, x + r * 2 + gap, mid);
    });
    ctx.restore();
  }

  // 당첨자 카드. 뒤에서 3명처럼 여럿이면 순위대로 나란히 놓는다.
  protected _drawWinners(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dark: boolean,
    winners: BattleWinner[]
  ) {
    if (winners.length === 0) return;
    const show = Math.min(1, (this._doneFor - 0.6) * 3);
    ctx.globalAlpha = show * 0.72;
    ctx.fillStyle = dark ? '#07060f' : '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = show;

    const area = { w: width * 0.9, h: height * 0.62 };
    let cols = 1;
    let cell = 0;
    for (let c = 1; c <= winners.length; c++) {
      const fit = Math.min(area.w / c, area.h / Math.ceil(winners.length / c) / 1.35);
      if (fit > cell) {
        cell = fit;
        cols = c;
      }
    }
    cell = Math.min(cell, height * 0.42);
    const rows = Math.ceil(winners.length / cols);
    const ink = dark ? 'white' : '#1b1b28';
    const outline = dark ? '#1b1b28' : 'white';
    const top = height * 0.5 - (rows * cell * 1.35) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    this._label(
      ctx,
      winners.length > 1 ? `당첨 ${winners.length}명` : '당첨',
      width / 2,
      Math.max(height * 0.1, top - height * 0.06),
      height * 0.07,
      '#ffd166',
      '#1b1b28'
    );
    winners.forEach((winner, i) => {
      const line = Math.floor(i / cols);
      const inLine = Math.min(cols, winners.length - line * cols);
      const x = width / 2 + ((i % cols) - (inLine - 1) / 2) * cell;
      const y = top + line * cell * 1.35 + cell * 0.5;
      const r = cell * 0.36 * (0.7 + 0.3 * show);
      this._drawFace(ctx, winner, x, y, r, colorOf(winner.hue, 85, 58));
      ctx.textAlign = 'center';
      this._label(ctx, `${winner.rank}위 ${winner.name}`, x, y + cell * 0.54, cell * 0.14, ink, outline);
    });
    ctx.globalAlpha = 1;
  }
}
