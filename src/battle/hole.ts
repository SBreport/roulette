import { BattleSim, type Top } from './sim';

// 구슬치기의 규칙과 물리. 순위·확대·판정은 팽이 배틀과 같고, 판만 다르다.
// 세로로 긴 판의 아래에는 좁은 구멍, 위에는 넓은 입구가 있고, 벽은 부딪힌 구슬을 안쪽으로 세게 돌려보낸다.
// 아래 구멍 양옆의 발사대는 세게 떨어진 구슬일수록 높이 쏘아 올려, 위로 튀어나가 버리기도 한다.
// 구멍 너비는 남은 인원과 시간으로만 정해지므로 누가 빠질지는 부딪힘이 가른다.

// 판은 양끝이 반원인 캡슐 모양이다.
export const HALF_W = 8;
export const HALF_H = 11.4;
export const CAP_Y = HALF_H - HALF_W; // 반원의 중심 높이
const LID = HALF_W * 0.72; // 위 입구 너비의 절반
export const PAD = { from: 0.42, to: 0.95 }; // 발사대가 놓인 각도(맨 아래에서부터)
// 아래 두 값이 위로 나가는 비율을 정한다. 지금은 10명 판에서 넷 중 하나쯤. 더 잦으면 놀랍지 않다.
const PAD_BASE = 14;
const PAD_BOOST = 0.4;
const PAD_UP = 19; // 위가 열리는 차례에는 위까지 닿게 쏜다

const GRAVITY = 7;
const WALL_BOUNCE = 0.92;
const WALL_KICK = 9; // 벽에 살살 닿아도 이 속도로는 튕겨 낸다
const POST_KICK = 3.2; // 구멍 양끝 기둥
const MAX_SPEED = 21;
const CHIME_TIME = 1; // 띠링 하고 한 박자 쉰 뒤
const COUNT_TIME = 3; // 3 2 1 을 세는 동안은 제자리에서 꿈틀거리기만 해 찾기 쉽게 한다
// 시---작! 판을 컵처럼 흔들고, 들어 올려 멈칫했다가, 바닥에 내리친다.
const SHAKE_TIME = 1;
const LIFT_TIME = 0.65;
const SLAM_TIME = 0.11;
const LIFT = 2;
const DIP = 0.8; // 내리친 뒤 바닥이 눌리는 깊이
const SHOT = 17; // 내리친 순간 다 같이 위로 솟는다
const SHUT_TIME = 2.6; // 솟았다가 뒤엉킬 때까지는 위아래를 닫아 두어, 해 보지도 못하고 빠지는 사람이 없게 한다
const OPEN_TIME = 3; // 그 뒤 아래가 이만큼에 걸쳐 벌어지고
const LID_DELAY = 3; // 위는 이만큼 늦게
const LID_TIME = 8; // 찔끔찔끔 벌어진다
const SHAKE_REACH = 0.8;
const CROWD = 8; // 이보다 많이 빠져야 하면 한꺼번에 쏟아지지 않게 문을 여러 번 여닫는다
export const WARN_TIME = 1.3; // 위아래 불빛이 번갈아 깜빡이며 어느 쪽이 열릴지 애태우는 시간
export const CALM_TIME = 1.1; // 닫힌 뒤 숨 돌리는 시간
const UP_CHANCE = 0.3; // 첫 문은 늘 아래, 그다음부터는 가끔 위가 열린다
const UP_TIME = 4.5; // 위는 잘 안 빠지므로 이만큼만 열어 둔다

type Body = { x: number; y: number; vx: number; vy: number };

const onPad = (p: { x: number; y: number }) => {
  if (p.y <= CAP_Y) return false;
  const angle = Math.atan2(Math.abs(p.x), p.y - CAP_Y);
  return angle > PAD.from && angle < PAD.to;
};

export class HoleSim extends BattleSim {
  /** 구멍 너비의 절반. 0 이면 닫힘 */
  hole = 0;
  /** 위 입구 너비의 절반. 0 이면 닫힘 */
  lid = 0;
  /** 흔드는 동안 판이 제자리에서 벗어난 거리 */
  sway = { x: 0, y: 0 };
  /** 많이 남았을 때 여닫는 문. 막판이면 null */
  wave: { step: 'warn' | 'open' | 'calm'; t: number; up: boolean; goal: number } | null = null;
  private _openFor = 0;
  private _endFrom = 0; // 막판이 시작된 때
  private _lastCount = -1;
  private _calm = false;
  private _lifted = false;
  private _homes = new Map<Top, { x: number; y: number; a: number; b: number; speed: number }>();
  private _swayV = { x: 0, y: 0 };
  // 줄 세운 자리가 늘 같으므로, 흔드는 박자와 구슬마다 처음 튀는 방향을 매 판 새로 뽑아야 공평하다.
  private _shakeBy = {
    fx: 19 + Math.random() * 5,
    fy: 14 + Math.random() * 5,
    px: Math.random() * Math.PI * 2,
    py: Math.random() * Math.PI * 2,
  };

  /** 구멍 양끝이 놓인 높이 */
  get mouthY() {
    return CAP_Y + Math.sqrt(HALF_W ** 2 - this.hole ** 2);
  }

  /** 구슬 하나가 빠질 수 있을 만큼 열렸나 */
  get open() {
    return this.hole > this._baseRadius;
  }

  /** 자기 구슬을 찾을 시간 */
  get findTime() {
    return CHIME_TIME + COUNT_TIME;
  }

  /** 컵을 들어 올렸나 */
  get lifted() {
    return this._lifted;
  }

  /** 내 구슬을 찾는 중인가. 시작 전에도 같은 줄로 세워 둔다. */
  get finding() {
    return !this.running || (this.phase === 'rush' && this.phaseTime < this.findTime);
  }

  start(endAlive: number) {
    super.start(endAlive);
    this._countLeft = 0;
    this.phase = 'rush';
  }

  // 이름순으로 줄을 세워 찾기 쉽게 한다. 섞어도 아래쪽이 조금 더 잘 빠지므로, 줄을 시작하는 사람을
  // 매 판 무작위로 돌려 누구나 모든 자리에 같은 확률로 서게 한다.
  protected _lineUp(list: Top[]) {
    const order = list.slice().sort((a, b) => Number(a.dummy) - Number(b.dummy) || a.name.localeCompare(b.name, 'ko'));
    order.push(...order.splice(0, Math.floor(Math.random() * order.length)));
    const inside = HALF_W - this._baseRadius * 1.6;
    const tall = inside + CAP_Y;
    // 다 들어갈 때까지 간격을 좁힌다.
    for (let gap = HALF_W; ; gap *= 0.97) {
      const rows = Math.floor((tall * 2) / gap) + 1;
      const spots: { x: number; y: number }[] = [];
      for (let row = 0; row < rows; row++) {
        const y = (row - (rows - 1) / 2) * gap;
        const bend = Math.max(0, Math.abs(y) - CAP_Y);
        const cols = Math.floor((Math.sqrt(Math.max(0, inside ** 2 - bend ** 2)) * 2) / gap) + 1;
        for (let col = 0; col < cols; col++) spots.push({ x: (col - (cols - 1) / 2) * gap, y });
      }
      if (spots.length < order.length) continue;
      const skip = Math.floor((spots.length - order.length) / 2);
      order.forEach((top, i) => Object.assign(top, spots[i + skip]));
      return;
    }
  }

  protected _orbit() {}

  // 말로 설명하지 않는다. 띠링, 꿈틀거리며 3 2 1, 그리고 컵처럼 흔들어 내리친다.
  protected _stepRush(dt: number) {
    if (this._lastCount < 0) {
      this._lastCount = COUNT_TIME + 1;
      this.events.push({ type: 'chime' });
    }
    const n = Math.max(0, Math.ceil(this.findTime - this.phaseTime));
    if (n < this._lastCount && n <= COUNT_TIME) {
      this._lastCount = n;
      this.events.push({ type: 'count', n });
      // 흔들리는 순간 줄이 흐트러지게 저마다 다른 쪽으로 튄다.
      if (n === 0) {
        this._live().forEach((top) => {
          top.vx = (Math.random() - 0.5) * 22;
          top.vy = (Math.random() - 0.5) * 14;
        });
      }
    }
    if (n > 0) return this._fidget();
    const shaking = this.phaseTime - this.findTime;
    const lifting = shaking - SHAKE_TIME;
    const slamming = lifting - LIFT_TIME;
    if (slamming < 0) {
      this._calm = lifting > -0.3;
      if (lifting < 0) this._shakeBowl(shaking, dt);
      else {
        if (!this._lifted) this.events.push({ type: 'lift' });
        this._lifted = true;
        // 처음엔 쑥, 끝에선 거의 멈춰 숨을 참는다.
        const up = 1 - (1 - lifting / LIFT_TIME) ** 3;
        this.sway = { x: Math.sin(lifting * 70) * 0.05, y: -LIFT * up };
      }
      this._live().forEach((top) => (top.vy += 45 * dt));
      this._bounce(dt);
      return;
    }
    if (slamming < SLAM_TIME) {
      // 컵만 먼저 내려가고 안에 든 것은 제자리에 남으므로, 컵에서 보면 붕 뜬다.
      const y = -LIFT + (LIFT + DIP) * (slamming / SLAM_TIME) ** 2;
      this._live().forEach((top) => (top.y -= Math.max(0, y - this.sway.y)));
      this.sway = { x: 0, y };
      return;
    }
    this._calm = false;
    this._live().forEach((top) => {
      top.vx = (Math.random() - 0.5) * 5;
      top.vy = -SHOT * (0.85 + Math.random() * 0.3);
      top.squash = 1;
      top.squashAngle = 0;
    });
    this.phase = 'clash';
    this.phaseTime = 0;
    this.events.push({ type: 'first', x: 0, y: HALF_H });
  }

  // 제 자리 둘레를 슬금슬금 맴돌며 떤다. 시작이 가까울수록 크게.
  private _fidget() {
    const t = this.phaseTime;
    const k = Math.min(1, t / this.findTime);
    this._live().forEach((top) => {
      let home = this._homes.get(top);
      if (!home) {
        const r = () => Math.random() * Math.PI * 2;
        home = { x: top.x, y: top.y, a: r(), b: r(), speed: 1.6 + Math.random() * 1.8 };
        this._homes.set(top, home);
      }
      const roam = top.r * (0.1 + 0.28 * k) * Math.min(1, t * 2);
      const tremble = top.r * 0.07 * k * k;
      top.x = home.x + Math.sin(t * home.speed + home.a) * roam + Math.sin(t * 47 + home.b) * tremble;
      top.y = home.y + Math.sin(t * home.speed * 1.3 + home.b) * roam + Math.sin(t * 53 + home.a) * tremble;
    });
  }

  // 판을 통째로 흔든다. 안에 든 구슬은 관성 때문에 판이 가는 반대쪽으로 쏠린다.
  private _shakeBowl(t: number, dt: number) {
    const swell = Math.sin((Math.PI * t) / SHAKE_TIME) ** 0.5 * SHAKE_REACH;
    const { fx, fy, px, py } = this._shakeBy;
    const next = { x: Math.sin(t * fx + px) * swell, y: Math.sin(t * fy + py) * swell * 0.7 };
    const vx = (next.x - this.sway.x) / dt;
    const vy = (next.y - this.sway.y) / dt;
    this._live().forEach((top) => {
      top.vx -= vx - this._swayV.x;
      top.vy -= vy - this._swayV.y;
    });
    this._swayV = { x: vx, y: vy };
    this.sway = next;
  }

  protected _stepClash(dt: number, realDt: number) {
    // 내리친 판이 출렁이다 제자리로 돌아온다.
    const t = this.phaseTime;
    this.sway = { x: 0, y: t < 0.7 ? DIP * Math.exp(-6 * t) * Math.cos(18 * t) : 0 };
    this._stepHole(dt);
    this._bounce(dt);
    if (this.done) return;
    this._checkMouth();
    this._stepFocus(realDt);
  }

  // 막판에는 한 명이 빠질 때마다 닫혔다가 천천히 벌어진다. 끝없이 벌어지므로 반드시 끝난다.
  private _stepHole(dt: number) {
    if (this.left > CROWD) return this._stepWave(dt);
    const r = this._baseRadius;
    const since = this.phaseTime - SHUT_TIME;
    this.wave = null;
    if (since < 0) return;
    this._endFrom ||= this.phaseTime;
    if (this._openFor === 0 && this.hole === 0) this.events.push({ type: 'open' });
    this._openFor += dt;
    const width = this.left > 0 ? r * (0.95 + this._openFor * (this.left > 3 ? 0.7 : 0.2)) : 0;
    this._slide(Math.min(HALF_W * 0.6, width) * Math.min(1, since / OPEN_TIME), this._creep(), dt);
  }

  // 위는 뒤늦게 슬금슬금: 조금 벌어지고 멈칫하기를 되풀이한다.
  private _creep() {
    const creep = Math.max(0, Math.min(1, (this.phaseTime - this._endFrom - LID_DELAY) / LID_TIME));
    return LID * (creep - Math.sin(creep * Math.PI * 12) / (Math.PI * 12));
  }

  // 남은 구슬의 일부만 빠지면 문을 닫고, 숨을 돌린 뒤 다시 연다. 누가 있는지는 보지 않고 남은 수와 시간만 본다.
  private _stepWave(dt: number) {
    if (this.phaseTime < SHUT_TIME - WARN_TIME) return;
    this.wave ??= { step: 'warn', t: 0, up: false, goal: 0 };
    const wave = this.wave;
    const count = this._live().length;
    const next = (step: typeof wave.step) => Object.assign(wave, { step, t: 0 });
    wave.t += dt;
    if (wave.step === 'warn' && wave.t >= WARN_TIME) {
      wave.goal = count - Math.max(1, Math.round(count / (count > 60 ? 3 : count > 25 ? 4 : 5)));
      next('open');
      this.events.push({ type: 'open' });
    } else if (wave.step === 'open' && (count <= wave.goal || (wave.up && wave.t > UP_TIME))) {
      next('calm');
      this.events.push({ type: 'shut' });
    } else if (wave.step === 'calm' && wave.t >= CALM_TIME) {
      next('warn');
      wave.up = Math.random() < UP_CHANCE;
    }
    const open = wave.step === 'open';
    const wide = this._baseRadius * Math.min(3.2, 1 + wave.t * 1.2);
    this._slide(open && !wave.up ? wide : 0, open && wave.up ? LID * Math.min(1, 0.4 + wave.t * 0.4) : 0, dt);
  }

  private _slide(hole: number, lid: number, dt: number) {
    const slide = (from: number, to: number) => {
      const now = from + (to - from) * Math.min(1, dt * (to < from ? 14 : 7));
      return to === 0 && now < 0.02 ? 0 : now;
    };
    this.hole = slide(this.hole, hole);
    this.lid = slide(this.lid, lid);
  }

  /** 구슬 하나의 움직임. 벽에 부딪히면 그 세기를 돌려준다. 앞을 내다볼 때도 이 함수를 그대로 쓴다. */
  private _roll(p: Body, r: number, dt: number) {
    p.vy += GRAVITY * dt;
    const speed = Math.hypot(p.vx, p.vy);
    const keep = Math.exp(-0.2 * dt) * Math.min(1, MAX_SPEED / (speed || 1));
    p.vx *= keep;
    p.vy *= keep;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // 캡슐의 축에서 얼마나 떨어졌나
    const axis = Math.max(-CAP_Y, Math.min(CAP_Y, p.y));
    const dist = Math.hypot(p.x, p.y - axis);
    if (dist <= HALF_W - r) return 0;
    const below = p.y > CAP_Y;
    const gap = below ? this.hole : p.y < -CAP_Y ? this.lid : 0;
    // 위로 이미 빠져나간 구슬은 벽이 도로 끌어들이지 않는다.
    if (!below && gap > 0 && dist > HALF_W) return 0;
    if (gap === 0 || Math.abs(p.x) / dist >= gap / HALF_W) {
      const nx = -p.x / dist;
      const ny = -(p.y - axis) / dist;
      p.x = -nx * (HALF_W - r);
      p.y = axis - ny * (HALF_W - r);
      const into = -(p.vx * nx + p.vy * ny);
      if (this._calm) {
        p.vx += nx * into;
        p.vy += ny * into;
        return 0;
      }
      const power = this._reflect(p, nx, ny, WALL_KICK);
      if (power > 0 && onPad(p)) {
        p.vx *= 0.5;
        p.vy = -((this.wave?.step === 'open' && this.wave.up ? PAD_UP : PAD_BASE) + into * PAD_BOOST);
      }
      return power;
    }
    // 열린 곳에서는 벽 대신 양끝 기둥에만 걸린다.
    const rim = Math.sqrt(HALF_W ** 2 - gap ** 2) + CAP_Y;
    let hit = 0;
    for (const side of [-1, 1]) {
      const dx = p.x - side * gap;
      const dy = p.y - (below ? rim : -rim);
      const near = Math.hypot(dx, dy) || 0.001;
      if (near >= r) continue;
      p.x += (dx / near) * (r - near);
      p.y += (dy / near) * (r - near);
      hit = Math.max(hit, this._reflect(p, dx / near, dy / near, POST_KICK));
    }
    return hit;
  }

  private _reflect(p: Body, nx: number, ny: number, kick: number) {
    const into = -(p.vx * nx + p.vy * ny);
    if (into <= 0) return 0;
    const out = into + Math.max(into * WALL_BOUNCE, kick);
    p.vx += nx * out;
    p.vy += ny * out;
    return Math.max(into, kick * 0.6);
  }

  private _bounce(dt: number) {
    const live = this._live();
    live.forEach((top) => {
      const power = this._roll(top, this._size(top), dt);
      if (power <= 0) return;
      top.squash = Math.max(top.squash, Math.min(0.8, power / 14));
      top.squashAngle = Math.atan2(top.y, top.x);
      this.events.push({ type: onPad(top) ? 'launch' : 'wall', x: top.x, y: top.y, power });
    });
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) this._knock(live[i], live[j]);
    }
  }

  private _knock(a: Top, b: Top) {
    const reach = this._size(a) + this._size(b);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) return;
    const dist = Math.hypot(dx, dy) || 0.001;
    if (dist >= reach) return;
    const nx = dx / dist;
    const ny = dy / dist;
    const ma = this._mass(a);
    const mb = this._mass(b);
    const overlap = (reach - dist) / (ma + mb);
    a.x -= nx * overlap * mb;
    a.y -= ny * overlap * mb;
    b.x += nx * overlap * ma;
    b.y += ny * overlap * ma;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    // 살살 닿아도 조금은 튕긴다. 그래야 구멍 위에서 서로 기대어 멈추지 않는다.
    const impulse = (closing + Math.max(closing * 0.95, 1.5)) / (1 / ma + 1 / mb);
    a.vx -= (nx * impulse) / ma;
    a.vy -= (ny * impulse) / ma;
    b.vx += (nx * impulse) / mb;
    b.vy += (ny * impulse) / mb;
    if (closing < 2.5) return;
    this._hitBy(a, b, 'top');
    this._hitBy(b, a, 'top');
    const strong = Math.min(1, closing / 14);
    a.squash = Math.max(a.squash, strong);
    b.squash = Math.max(b.squash, strong);
    a.squashAngle = b.squashAngle = Math.atan2(ny, nx);
    this.events.push({ type: 'hit', x: a.x + nx * a.r, y: a.y + ny * a.r, power: closing * 0.8, from: a, to: b });
  }

  /** 아래 구멍에 얼마나 들어갔나. 구슬 중심이 양끝을 잇는 선에 닿으면 1 이고, 그때부터는 되돌아오지 못한다. */
  private _depth(p: Body, r: number) {
    if (p.y <= 0 || Math.abs(p.x) >= this.hole) return 0;
    return Math.max(0, 1 - (this.mouthY - p.y) / r);
  }

  /** 위 입구 밖으로 얼마나 나갔나. 통째로 빠져나가야 1 이라, 살짝 넘었다가 도로 떨어지면 산다. */
  private _above(p: Body, r: number) {
    const dist = Math.hypot(p.x, p.y + CAP_Y);
    if (p.y > -CAP_Y || dist <= HALF_W) return 0;
    if (Math.abs(p.x) / dist > this.lid / HALF_W) return 1; // 바깥 벽 위로 넘어갔다
    return Math.min(1, (dist - HALF_W) / r);
  }

  private _checkMouth() {
    const falling: Top[] = [];
    this._live().forEach((top) => {
      top.over = top.y < 0 ? this._above(top, this._size(top)) : this._depth(top, this._size(top));
      if (top.over >= 1) falling.push(top);
      else if (top.over > 0) {
        top.state = 'edge';
        top.overPeak = Math.max(top.overPeak, top.over);
      } else if (top.state === 'edge' && top.vy * top.y < 0) {
        if (top.overPeak > 0.35 && this.left <= 3 && !top.dummy && this.focus !== top)
          this.events.push({ type: 'save', top, zoom: false });
        top.state = 'in';
        top.overPeak = 0;
      }
    });
    falling
      .sort((a, b) => b.over - a.over)
      .forEach((top) => {
        // 한참 전에 부딪힌 것까지 남 탓으로 돌리지 않는다.
        if (this.phaseTime - top.hitAt > 1.2) this._hitBy(top, null, 'none');
        const before = this.alive;
        this._drop(top);
        if (this.alive < before && this.left <= CROWD) this._openFor = 0;
      });
  }

  protected _nearsEdge(top: Top) {
    return this.open && top.vy > 0 && top.y > HALF_H * 0.45;
  }

  protected _isBack(top: Top) {
    return top.state === 'in' && (top.vy < 0 || top.y < HALF_H * 0.4) && this._reach(top) < 0.3;
  }

  protected _reach(top: Top) {
    const p = { x: top.x, y: top.y, vx: top.vx, vy: top.vy };
    let deep = 0;
    for (let i = 0; i < 40 && deep < 1; i++) {
      this._roll(p, this._size(top), 0.02);
      deep = Math.max(deep, this._depth(p, this._size(top)));
    }
    return deep;
  }
}
