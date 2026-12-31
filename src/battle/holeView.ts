import { fontFamily } from '../data/constants';
import type { ColorTheme } from '../types/ColorTheme';
import { CALM_TIME, CAP_Y, HALF_H, HALF_W, type HoleSim, PAD, WARN_TIME } from './hole';
import type { BattleSfx } from './sfx';
import type { BattleEvent, Top } from './sim';
import { BattleView, type BattleWinner, GOLD, hueOf, josa, RED } from './view';

const NAMES_MAX = 20; // 이보다 많으면 구멍 근처 이름만 띄운다
const DOWN = Math.PI / 2;
const OPENING_TIME = 1.7;
const GOLD_TEXT = '#ffd166';
const INK = '#1b1b28';
const FLY_TIME = 1.6; // 위로 나간 구슬이 화면 앞으로 떨어져 사라질 때까지

/** 구슬치기 화면. 도장·확대 카드·결과·흔들림은 팽이 배틀 것을 쓰고, 판과 구슬만 새로 그린다. */
export class HoleView extends BattleView {
  protected _noun = '구슬';
  protected _credit = '빠뜨림';
  protected _view = HALF_H * 1.16;
  private _glows: { x: number; y: number; life: number }[] = [];
  private _rattleLeft = 0;
  private _tick = 0;
  private _opening = 0; // 아래 구멍이 열리는 모습을 비추는 남은 시간
  private _blink = 0; // 문이 열리기 전 불빛이 오간 횟수
  private _flown: { top: Top; age: number; stamp: boolean; rim?: number }[] = [];
  private _savedAt = new Map<Top, number>();

  constructor(
    private _hole: HoleSim,
    sfx: BattleSfx,
    image: (name: string) => CanvasImageSource | undefined
  ) {
    super(_hole, sfx, image);
  }

  handle(event: BattleEvent) {
    if (event.type === 'wall' || event.type === 'launch') {
      if (event.type === 'launch') this._sfx.launch();
      else this._sfx.spring(event.power);
      if (event.type === 'launch' || event.power > 4)
        this._glows.push({ x: event.x, y: event.y, life: Math.min(1, event.power / 13) });
      return;
    }
    if (event.type === 'hit') {
      this._sfx.hit(event.power * 0.7);
      this._spray(event.x, event.y, Math.min(6, event.power * 0.5), 1 + event.power * 0.3, 45);
      return;
    }
    if (event.type === 'chime') {
      this._sfx.chime();
      return;
    }
    // 숫자는 줄지어 선 얼굴을 가리지 않게 판 바탕에 깔고, '시작!'은 위쪽에 작게 띄운다.
    if (event.type === 'count') {
      this._tick = event.n;
      if (event.n > 0) {
        this._sfx.count(event.n);
        this._sfx.heart();
      }
      return;
    }
    if (event.type === 'lift') return this._sfx.lift();
    if (event.type === 'open') {
      if (!this._hole.wave) this._opening = OPENING_TIME;
      this._sfx.rumble();
      return;
    }
    if (event.type === 'shut') return this._sfx.shut();
    if (event.type === 'first') {
      this._sfx.bang();
      this._sfx.boom();
      this._view = HALF_H * 0.98; // 내리치는 순간 화면이 확 다가왔다가 물러난다
      this._shake('burst');
      this._spray(0, event.y, 40, 12, 40);
      return;
    }
    if (event.type === 'save') this._savedAt.set(event.top, this._clock);
    const up = event.type === 'out' && event.top.y < 0;
    const flown = up ? { top: event.top, age: 0, stamp: false } : null;
    if (flown) {
      this._sfx.fly();
      this._flown.push(flown);
    }
    // 우르르 빠지는 동안은 숫자만 줄어든다. 도장과 흔들림은 막판과 당첨에만.
    if (event.type === 'out' && !event.top.dummy && this._sim.left >= 5 && this._fate(event.rank) !== '당첨') {
      if (!up) this._sfx.plop();
      const fate = this._fate(event.rank);
      this._dead.set(event.top, fate);
      this._logKill(event.top, event.by, event.kind, fate);
      return;
    }
    super.handle(event);
    // 도장은 자리에 찍지 않고 떨어지는 얼굴에 붙인다. 승부를 끝낸 큰 도장만 그대로 둔다.
    if (flown && this._sim.verdict !== flown.top) {
      flown.stamp = true;
      this._stamps = this._stamps.filter((stamp) => stamp.top !== flown.top);
    }
  }

  protected _logKill(top: Top, by: Top | null, kind: Top['hitKind'], fate: string) {
    super._logKill(top, by, kind, fate, top.y < 0 ? -Math.PI / 2 : Math.PI / 2);
  }

  protected _blame(top: Top, by: Top | null) {
    if (top.y < 0) {
      if (this._clock - (this._savedAt.get(top) ?? -9) < 4) return `${top.name} 살았다 싶더니 위로 발사!`;
      return by
        ? `${josa(by.name, '이', '가')} ${josa(top.name, '을', '를')} 하늘로 날렸다!`
        : `${top.name} 하늘로 발사!`;
    }
    return by ? `${josa(by.name, '이', '가')} ${josa(top.name, '을', '를')} 빠뜨렸다!` : `${top.name} 쏙!`;
  }

  protected _stakes() {
    return this._sim.phase === 'clash' ? super._stakes() : '';
  }

  protected _ambient(dt: number) {
    const sim = this._hole;
    if (sim.running && sim.phase === 'rush') {
      const k = Math.min(1, sim.phaseTime / sim.findTime);
      if (sim.finding) {
        if (Math.random() < dt * 22 * k * k) this._sfx.tick(k);
      } else {
        this._rattleLeft -= dt;
        if (this._rattleLeft <= 0 && !sim.lifted) {
          this._sfx.rattle();
          this._rattleLeft = 0.05;
        }
      }
    }
    const wave = sim.wave;
    if (wave?.step === 'warn' && !sim.done) {
      const blink = this._blinks(wave.t);
      if (blink !== this._blink) this._sfx.blink(wave.t / WARN_TIME);
      this._blink = blink;
      this._heartLeft -= dt;
      if (this._heartLeft <= 0) {
        this._sfx.heart();
        this._heartLeft = 0.45;
      }
    }
    if (wave?.step === 'open' && wave.t < 0.5) this._rumble = 0.4;
    this._opening = Math.max(0, this._opening - dt);
    if (this._opening > 0) this._rumble = 0.55;
    this._flown.forEach((flown) => (flown.age += dt));
    this._flown = this._flown.filter((flown) => flown.age < FLY_TIME);
    this._glows.forEach((glow) => (glow.life -= dt * 3.5));
    this._glows = this._glows.filter((glow) => glow.life > 0);
  }

  /** 불빛이 몇 번 오갔나. 갈수록 빨라진다. */
  private _blinks(t: number) {
    return Math.floor(9 * Math.min(1, t / WARN_TIME) ** 1.6);
  }

  protected _aim(focus: Top | null) {
    if (!focus && this._opening > 0) return { view: HALF_H * 0.5, x: 0, y: HALF_H * 0.72, speed: 5 };
    if (this._sim.running && this._sim.phase === 'rush') {
      // 세는 동안 아주 천천히 다가가고, 흔들 때는 물러나 컵 전체를 담는다.
      if (this._hole.finding) return { view: HALF_H * 1.07, x: 0, y: 0, speed: 0.5 };
      return { view: HALF_H * 1.24, x: 0, y: 0, speed: 5 };
    }
    // 문이 열린 쪽으로 슬쩍 다가간다. 전체가 어떻게 되는지는 계속 보이게 조금만.
    const wave = this._hole.wave;
    if (!focus && wave?.step === 'open')
      return { view: HALF_H * 0.86, x: 0, y: HALF_H * (wave.up ? -0.32 : 0.32), speed: 4 };
    if (!focus) return { view: HALF_H * 1.16, x: 0, y: 0 };
    if (focus.y < 0) return { view: HALF_H * 0.75, x: 0, y: -HALF_H * 0.55 };
    return { view: Math.max(4, focus.r * 4.2), x: focus.x * 0.4, y: HALF_H * 0.97 };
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
    const sim = this._hole;
    const short = Math.min(width, height);
    const scale = Math.min((width * HALF_H) / HALF_W, height) / 2 / this._view;
    const shake = this._shakeOffset();
    const cx = width / 2 + shake.x * short + (sim.sway.x - this._camX) * scale;
    const cy = height * 0.5 + shake.y * short + (sim.sway.y - this._camY) * scale;
    const px = (x: number) => cx + x * scale;
    const py = (y: number, z = 0) => cy + (y - z) * scale;

    ctx.save();
    ctx.fillStyle = dark ? '#0b0a18' : '#dfe4f0';
    ctx.fillRect(0, 0, width, height);
    // 컵은 흔들리는 쪽으로 기울어진다.
    const shaking = sim.running && sim.phase === 'rush' && !sim.finding;
    ctx.save();
    if (shaking) {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(sim.sway.x * 0.11);
      ctx.translate(-width / 2, -height / 2);
    }
    this._drawBowl(ctx, cx, cy, scale, dark);

    // 멀리서도 읽히게 남은 수를 판 바탕에 크게 깐다. 시작 전에는 그 자리에서 3 2 1 을 센다.
    const counting = sim.phase === 'rush' && this._tick > 0;
    if (counting) {
      ctx.fillStyle = 'rgba(255, 200, 60, 0.6)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${scale * 15}px ${fontFamily}`;
      ctx.fillText(String(this._tick), px(0), py(0.5));
    } else if (!sim.done && (!sim.running || sim.phase === 'clash')) {
      // 문이 닫힌 동안에는 몇이 남았는지 또렷이 보여 준다.
      const rest = sim.wave?.step === 'calm' ? Math.sin((Math.PI * sim.wave.t) / CALM_TIME) : 0;
      const pop = 1 + rest * 0.25;
      this._drawTally(ctx, px(0), py(-0.6), scale * 8 * pop, 1, dark, sim.running ? 0.1 + rest * 0.35 : 0.22);
    }

    if (this._dim > 0.02) this._drawSpotlight(ctx, width, height, px(this._camX), py(this._camY), scale);

    const shown = sim.tops.filter((top) => top.state !== 'out' || (top.fall < 1 && top.y > 0));
    // 땅 하고 솟을 때 꼬리를 끈다. 남의 얼굴을 가리지 않게 구슬보다 먼저 그린다.
    if (sim.phase === 'clash' && sim.phaseTime < 1.6) {
      shown.forEach((top) => {
        const length = -top.vy * 0.28;
        if (top.state === 'out' || length < 1.1) return;
        const tail = ctx.createLinearGradient(0, py(top.y), 0, py(top.y + length));
        tail.addColorStop(0, hueOf(top));
        tail.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = tail;
        ctx.fillRect(px(top.x - top.r * 0.6), py(top.y), top.r * 1.2 * scale, length * scale);
      });
    }
    shown.forEach((top) => this._drawMarble(ctx, top, px, py, scale));
    const crowded = sim.alive > NAMES_MAX && !sim.finding;
    shown.forEach((top) => {
      if (top.state === 'out' || (crowded && Math.hypot(top.x, top.y - (sim.wave?.up ? -HALF_H : HALF_H)) > 4)) return;
      this._drawName(ctx, top, px(top.x), py(top.y) + top.r * scale * 0.55, scale, ui, dark);
    });

    this._sparks.forEach((spark) => {
      ctx.globalAlpha = Math.min(1, spark.life * 4);
      ctx.fillStyle = `hsl(${spark.hue} 100% 65%)`;
      const size = spark.size * scale;
      ctx.fillRect(px(spark.x) - size / 2, py(spark.y) - size / 2, size, size);
    });
    ctx.globalAlpha = 1;

    ctx.restore();
    this._drawHud(ctx, width, height, ui, dark);
    this._drawCall(ctx, width, height, shaking);
    if (sim.focus && this._dim > 0.2) this._drawFocusCard(ctx, width, height, ui, sim.focus);
    this._drawFlown(ctx, width, height, ui, py(-HALF_H - 1));
    // 위로 나간 구슬의 도장은 화면 밖에 찍히지 않게 끌어내린다.
    if (!sim.done) this._drawStamps(ctx, width, height, ui, px, (y) => Math.max(height * 0.36, py(y)), scale);
    if (!sim.done || this._doneFor <= 0.6) this._drawKills(ctx, width, height, ui);
    if (sim.done && this._doneFor > 0.6) this._drawWinners(ctx, width, height, dark, winners);
    ctx.restore();
  }

  // 시---작! 흔드는 동안 '시'가 길게 늘어지며 떨리고, 내리치는 순간 '작!'이 찍힌다.
  private _drawCall(ctx: CanvasRenderingContext2D, width: number, height: number, shaking: boolean) {
    const sim = this._hole;
    const size = Math.min(height * 0.13, width * 0.13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (shaking) {
      const t = sim.phaseTime - sim.findTime;
      const jitter = size * 0.03 * Math.min(1, t);
      const x = width / 2 + Math.sin(this._clock * 71) * jitter;
      const y = height * 0.2 + Math.cos(this._clock * 83) * jitter;
      this._label(ctx, `시${'-'.repeat(1 + Math.floor(t * 4))}`, x, y, size * (0.8 + t * 0.15), GOLD_TEXT, INK);
    } else if (sim.running && sim.phase === 'clash' && sim.phaseTime < 0.8) {
      const t = sim.phaseTime;
      ctx.globalAlpha = Math.min(1, (0.8 - t) * 4);
      this._label(ctx, '작!', width / 2, height * 0.2, size * (1.5 + Math.max(0, 1 - t / 0.12)), GOLD_TEXT, INK);
      ctx.globalAlpha = 1;
    }
  }

  private _drawBowl(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, dark: boolean) {
    const sim = this._hole;
    const wall = 0.5 * scale;
    const w = HALF_W * scale;
    const cap = CAP_Y * scale;
    const edge = w + wall / 2;
    const gap = Math.asin(Math.min(1, sim.hole / HALF_W));
    const lid = Math.asin(Math.min(1, sim.lid / HALF_W));

    const floor = ctx.createRadialGradient(cx, cy - cap, 0, cx, cy, HALF_H * scale);
    floor.addColorStop(0, dark ? '#2c3f6b' : '#ffffff');
    floor.addColorStop(1, dark ? '#17203d' : '#c3cfe8');
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(cx, cy + cap, w, 0, Math.PI);
    ctx.arc(cx, cy - cap, w, Math.PI, Math.PI * 2);
    ctx.fill();

    // 열린 곳에서 빛이 새어 든다. 아래는 붉게, 위는 하늘빛으로.
    const light = (y: number, reach: number, color: string) => {
      const glow = ctx.createRadialGradient(cx, y, 0, cx, y, reach);
      glow.addColorStop(0, `rgba(${color}, 0.7)`);
      glow.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, y, reach, 0, Math.PI * 2);
      ctx.fill();
    };
    if (gap > 0.01) light(cy + HALF_H * scale, (sim.hole + 1.8) * scale, sim.open ? '255, 60, 60' : '255, 176, 32');
    if (lid > 0.01) light(cy - HALF_H * scale, sim.lid * scale, '90, 200, 255');

    if (sim.wave?.step === 'warn' && !sim.done) {
      if (this._blinks(sim.wave.t) % 2) light(cy - HALF_H * scale, 4 * scale, '90, 200, 255');
      else light(cy + HALF_H * scale, 4 * scale, '255, 60, 60');
    }

    ctx.lineCap = 'butt';
    ctx.lineWidth = wall;
    ctx.strokeStyle = dark ? '#6f8fd6' : '#5c78b8';
    ctx.beginPath();
    ctx.arc(cx, cy + cap, edge, DOWN - gap, 0, true);
    ctx.arc(cx, cy - cap, edge, 0, -DOWN + lid, true);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + cap, edge, DOWN + gap, Math.PI);
    ctx.arc(cx, cy - cap, edge, Math.PI, Math.PI + DOWN - lid);
    ctx.stroke();

    // 발사대
    ctx.strokeStyle = '#ff9f1c';
    ctx.lineWidth = wall * 1.7;
    const from = Math.max(PAD.from, gap + 0.06);
    [-1, 1].forEach((side) => {
      if (from >= PAD.to) return;
      ctx.beginPath();
      ctx.arc(cx, cy + cap, w + wall * 0.85, DOWN + side * from, DOWN + side * PAD.to, side < 0);
      ctx.stroke();
    });

    // 튕겨 낸 자리가 번쩍인다.
    ctx.strokeStyle = '#fff3b0';
    ctx.lineWidth = wall;
    this._glows.forEach((glow) => {
      ctx.globalAlpha = Math.min(1, glow.life * 1.4);
      ctx.beginPath();
      if (Math.abs(glow.y) < CAP_Y) {
        const x = cx + Math.sign(glow.x) * edge;
        ctx.moveTo(x, cy + (glow.y - 1) * scale);
        ctx.lineTo(x, cy + (glow.y + 1) * scale);
      } else {
        const axis = Math.sign(glow.y) * CAP_Y;
        const angle = Math.atan2(glow.y - axis, glow.x);
        ctx.arc(cx, cy + axis * scale, edge, angle - 0.13, angle + 0.13);
      }
      ctx.stroke();
    });
    ctx.globalAlpha = 1;

    const posts = (angle: number, down: number, color: string) => {
      if (angle <= 0.01) return;
      ctx.fillStyle = color;
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.arc(
          cx + side * Math.sin(angle) * edge,
          cy + down * (cap + Math.cos(angle) * edge),
          wall * 0.75,
          0,
          Math.PI * 2
        );
        ctx.fill();
      });
    };
    posts(gap, 1, sim.open ? RED : '#ffb020');
    posts(lid, -1, '#5ac8ff');
  }

  // 위로 튀어나간 구슬은 화면 앞으로 커지며 빙글빙글 떨어진다. 아래를 확대하고 있어도 보이게
  // 판이 아니라 화면을 기준으로 그리고, 시간이 느려져도 제 속도로 떨어뜨린다.
  private _drawFlown(ctx: CanvasRenderingContext2D, width: number, height: number, ui: number, rim: number) {
    const base = Math.min((width * HALF_H) / HALF_W, height) / 2 / (HALF_H * 1.16);
    this._flown.forEach((flown) => {
      const { top, age: t } = flown;
      const r = Math.max(top.r * base, height * 0.022) * (1 + 2.4 * Math.min(1, t));
      // 입구가 화면 밖이면 솟는 모습은 건너뛰고 화면 맨 위에서 바로 떨어진다.
      flown.rim ??= rim;
      const y = flown.rim < -height * 0.1 ? -r + (6 * t + 13 * t * t) * base : flown.rim + (22 * t * t - 13 * t) * base;
      const x = Math.max(r, Math.min(width - r, width / 2 + (top.x + top.vx * 0.5 * t) * base));
      const fate = this._dead.get(top);
      ctx.save();
      ctx.translate(x, y);
      ctx.save();
      ctx.rotate(t * 11 * (top.x < 0 ? -1 : 1));
      this._drawFace(ctx, { name: top.name, dummy: top.dummy, state: 'edge' }, 0, 0, r * 0.92, hueOf(top));
      if (fate === '당첨') {
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = r * 0.2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (this._isDead(top)) {
        this._drawDead(ctx, 0, 0, r * 0.92);
      }
      ctx.restore();
      if (!top.dummy) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        this._label(ctx, top.name, 0, r * 1.4, Math.max(12 * ui, r * 0.45), 'white', INK);
        if (flown.stamp && fate) {
          ctx.translate(0, -r * 1.55);
          ctx.rotate(-0.12);
          this._drawStamp(ctx, fate, fate === '당첨' ? GOLD : RED, Math.max(14 * ui, r * 0.6));
        }
      }
      ctx.restore();
    });
  }

  private _drawMarble(
    ctx: CanvasRenderingContext2D,
    top: Top,
    px: (x: number) => number,
    py: (y: number, z?: number) => number,
    scale: number
  ) {
    const sim = this._sim;
    const drop = top.state === 'out' ? top.fall : 0;
    const r = top.r * scale;
    ctx.save();
    ctx.globalAlpha =
      Math.max(0, 1 - drop) * (sim.focus && sim.focus !== top && sim.focus.hitBy !== top ? 1 - 0.65 * this._dim : 1);
    ctx.translate(px(top.x + top.vx * 0.3 * drop), py(top.y + (Math.max(2, top.vy) + 9 * drop) * drop));
    ctx.rotate(top.squashAngle);
    ctx.scale(1 - top.squash * 0.3, 1 + top.squash * 0.22);
    ctx.rotate(-top.squashAngle);
    this._drawFace(ctx, top, 0, 0, r * 0.92, hueOf(top));
    if (this._dead.get(top) === '당첨') {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = r * 0.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this._isDead(top)) {
      this._drawDead(ctx, 0, 0, r * 0.92);
    } else if (r > 7) {
      // 유리구슬 반짝임
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.45, -r * 0.62, r * 0.24, r * 0.12, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
