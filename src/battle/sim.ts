// 팽이 배틀의 규칙과 물리. 화면·소리를 모르므로 node 에서 그대로 수백 판 돌려 검사할 수 있다
// (scripts/check-battle.mjs). 거리 단위는 처음 판 반지름이 10 인 좌표계, 시간은 초.
//
// 끊김 없는 한 판이다. 돌면서 가운데로 돌진해 부딪힌 뒤로는, 판이 쉬지 않고 조금씩 무너지는 동안
// 끝까지 밀고 밀린다. 누가 떨어질지 추첨하는 곳은 없다. 가장자리에 걸린 팽이는 얼마나 세게 밀렸는지,
// 그 사이 누가 와서 부딪히는지에 따라 떨어지거나 기어오른다. 확대할 때도 시간만 느려질 뿐 물리는 같다.

export type BattleEntry = { name: string; hue: number; weight: number };

export type HitKind = 'none' | 'top' | 'stick' | 'flick' | 'quake';

export type Skill = 'dash' | 'blast' | 'wall';

export type Top = {
  id: number; // 참가자는 명단 순번, 방해 팽이는 음수
  name: string;
  hue: number;
  dummy: boolean;
  mass: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number; // 거대화 배율
  giantLeft: number;
  // 시작할 때 무작위로 뽑아 끝까지 간다. 토크가 세면 상대를 더 멀리 튕기고, 속도가 빠르면 더 크게 돈다.
  torque: number;
  rush: number;
  dir: 1 | -1;
  skill: Skill;
  castLeft: number; // 기술을 모으는 중이면 남은 시간
  target: Top | null;
  dashLeft: number;
  wallLeft: number;
  state: 'in' | 'edge' | 'out';
  /** 가장자리 밖으로 얼마나 나갔나. 0 이면 판 위, 1 이면 떨어진다. */
  over: number;
  overPeak: number;
  lungeLeft: number;
  kickLeft: number;
  // 마지막으로 나를 민 것. 떨어지면 이쪽 공으로 돌아간다.
  hitBy: Top | null;
  hitKind: HitKind;
  hitAt: number;
  kos: number;
  // 돌진 때 따라가는 궤도
  angle: number;
  dist: number;
  // 아래는 화면 연출용 값
  spin: number;
  flash: number;
  squash: number;
  squashAngle: number;
  wobble: number;
  fall: number;
};

export type Hazard =
  | {
      type: 'stick';
      warn: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
      half: number;
      angle: number;
      hit: number[];
    }
  | { type: 'flick'; warn: number; x: number; y: number; radius: number }
  | { type: 'quake'; warn: number; left: number; tick: number };

export type BattleEvent =
  | { type: 'count'; n: number }
  | { type: 'first'; x: number; y: number }
  | { type: 'hit'; x: number; y: number; power: number; from?: Top; to?: Top }
  | { type: 'chime' | 'lift' | 'open' | 'shut' } // 구슬치기에서만
  | { type: 'wall' | 'launch'; x: number; y: number; power: number } // 구슬치기에서만
  | { type: 'skill'; top: Top }
  | { type: 'danger'; top: Top }
  | { type: 'save'; top: Top; zoom: boolean }
  | { type: 'out'; top: Top; rank: number; by: Top | null; kind: HitKind }
  | { type: 'banner'; text: string }
  | { type: 'crumble' }
  | { type: 'final'; tops: Top[] }
  | { type: 'boom'; x: number; y: number }
  | { type: 'done' };

type Phase = 'ready' | 'rush' | 'clash';

export const START_RADIUS = 10;
const COUNTDOWN = 2.4;
const LINE_UP = 0.8; // 출발선: 판 반지름의 이만큼
const SKILLS: Skill[] = ['dash', 'blast', 'wall'];
export const CAST_TIME = 0.75;
const WALL_MASS = 2.2;
export const BLAST_RADIUS = 5.5;
const BLAST_POWER = 22;

// 판은 이때부터 쉬지 않고 무너진다.
const CRUMBLE_FROM = 3;
const CRUMBLE_SPEED = 0.1;
const CRUMBLE_RUSH = 0.1;

// 가장자리 턱. 걸친 팽이는 기어오르려 하지만, 나간 만큼 바깥으로 끌린다. 절반쯤이 오르느냐 떨어지느냐의 고비다.
const LIP_WIDTH = 1.3; // 팽이 크기의 이만큼 나가면 떨어진다
const LIP_CLIMB = 28;
export const LIP_TIP = 0.65;
const LIP_DRAG = 7;

const FOCUS_MAX = 2;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function shuffled<T>(list: T[]): T[] {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class BattleSim {
  tops: Top[] = [];
  hazards: Hazard[] = [];
  events: BattleEvent[] = [];
  radius = START_RADIUS;
  running = false;
  done = false;
  phase: Phase = 'ready';
  phaseTime = 0;
  /** 승부가 갈리는 순간에 확대해서 보여 주는 팽이 */
  focus: Top | null = null;
  /** 확대한 채 떨어진 팽이. 이 동안은 모두 멈추고 결과만 보여 준다. */
  verdict: Top | null = null;

  protected _baseRadius: number;
  private _endAlive = 1;
  protected _countLeft = COUNTDOWN;
  private _isFinal = false;
  protected _hitStop = 0;
  private _stopCool = 0;
  private _slow = 1;
  private _focusTime = 0;
  private _focusUsed = 0;
  private _focusCool = 0;
  private _verdictTime = 0;
  private _verdictLeft = 0;
  private _hazardLeft = 11;
  private _hazardBag: string[] = [];
  private _skillLeft = 3;
  private _skillBag: Top[] = [];
  private _turn: 1 | -1 = Math.random() < 0.5 ? 1 : -1;

  constructor(entries: BattleEntry[], dummies: number) {
    const total = entries.length + dummies;
    // 인원이 늘면 팽이를 줄여 판이 차는 정도를 비슷하게 유지한다.
    this._baseRadius = Math.max(0.3, Math.min(1.15, START_RADIUS * Math.sqrt(0.13 / Math.max(total, 1))));
    const skills = shuffled(entries.map((_, i) => SKILLS[i % SKILLS.length]));
    const make = (id: number, name: string, hue: number, mass: number, dummy: boolean): Top => ({
      id,
      name,
      hue,
      dummy,
      mass,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: this._baseRadius,
      grow: 1,
      giantLeft: 0,
      torque: rand(0.8, 1.25),
      rush: rand(0.8, 1.25),
      dir: Math.random() < 0.5 ? 1 : -1,
      skill: skills[id] ?? 'dash',
      castLeft: 0,
      target: null,
      dashLeft: 0,
      wallLeft: 0,
      state: 'in',
      over: 0,
      overPeak: 0,
      lungeLeft: rand(0.8, 2.2),
      kickLeft: 0,
      hitBy: null,
      hitKind: 'none',
      hitAt: -9,
      kos: 0,
      angle: 0,
      dist: 0,
      spin: Math.random() * 6,
      flash: 0,
      squash: 0,
      squashAngle: 0,
      wobble: 0,
      fall: 0,
    });
    entries.forEach((entry, i) =>
      this.tops.push(make(i, entry.name, entry.hue, 1 + (entry.weight || 0) * 0.25, false))
    );
    for (let i = 0; i < dummies; i++) this.tops.push(make(-1 - i, '꽝', 0, 1, true));
    this._lineUp(shuffled(this.tops), Math.random() * Math.PI * 2);
    this._orbit(0, 0, 0);
  }

  get alive() {
    return this.tops.filter((top) => !top.dummy && top.state !== 'out').length;
  }

  /** 몇 명이 더 떨어지면 끝나나 */
  get left() {
    return this.alive - this._endAlive;
  }

  /** 아직 아무도 떨어질 수 없는 때인가 */
  get safe() {
    return this.phase !== 'clash' || this.done;
  }

  /** endAlive 명이 남으면 끝난다. 1등 뽑기는 1, 뒤에서 3명은 (전체 - 3). */
  start(endAlive: number) {
    this.running = true;
    this._endAlive = Math.max(1, endAlive);
  }

  step(realDt: number) {
    if (!this.running) {
      this._orbit(realDt, 0.35, 0);
      this._animate(realDt);
      return;
    }
    if (this._hitStop > 0) {
      this._hitStop -= realDt;
      return;
    }
    this._stopCool -= realDt;

    if (this.verdict) {
      this._verdictTime += realDt;
      this._verdictLeft -= realDt;
      // 바로 떨어뜨리지 않고 잠깐 멈춰 얼굴을 보여 준 다음 떨어뜨린다.
      if (this._verdictTime > 0.35) this.verdict.fall += realDt;
      if (this._verdictLeft > 0) return;
      this.verdict = null;
      this._endFocus();
      if (this.left <= 0) this._finish();
      return;
    }

    if (this._countLeft > 0) {
      const mark = (left: number) => Math.ceil((left / COUNTDOWN) * 3);
      if (this._countLeft === COUNTDOWN) this.events.push({ type: 'count', n: 3 });
      const before = mark(this._countLeft);
      this._countLeft -= realDt;
      const after = Math.max(0, mark(this._countLeft));
      if (after !== before) this.events.push({ type: 'count', n: after });
      this._orbit(realDt, 0.35 + (COUNTDOWN - this._countLeft) * 0.3, 0);
      this._animate(realDt);
      if (this._countLeft <= 0) this.phase = 'rush';
      return;
    }

    if (!this.done && this.left <= 0) this._finish();

    this._slow += ((this.focus ? 0.26 : 1) - this._slow) * Math.min(1, realDt * (this.focus ? 14 : 5));
    const dt = realDt * this._slow;
    this.phaseTime += dt;
    this._animate(dt);

    if (this.phase === 'rush') this._stepRush(dt);
    else this._stepClash(dt, realDt);
  }

  private _animate(dt: number) {
    this.tops.forEach((top) => {
      top.spin += dt * (6 + top.torque * 12) * top.dir;
      top.flash = Math.max(0, top.flash - dt * 7);
      top.squash = Math.max(0, top.squash - dt * 5);
      top.wobble = Math.max(0, top.wobble - dt * 0.9);
      top.giantLeft -= dt;
      top.grow += ((top.giantLeft > 0 ? 1.7 : 1) - top.grow) * Math.min(1, dt * 6);
      top.kickLeft -= dt;
      top.dashLeft -= dt;
      top.wallLeft -= dt;
      if (top.state === 'out') top.fall += dt;
    });
  }

  // ---------------------------------------------------------------- 돌진

  /** 출발선에 고르게 벌려 세운다. 한 줄에 다 못 서면 안쪽에 한 줄 더. */
  protected _lineUp(list: Top[], base: number) {
    let index = 0;
    for (let lane = 0; index < list.length; lane++) {
      const dist = Math.max(this._baseRadius, this.radius * LINE_UP - lane * this._baseRadius * 2.2);
      const room = Math.max(1, Math.floor((Math.PI * 2 * dist) / (this._baseRadius * 2.3)));
      const row = list.slice(index, index + room);
      row.forEach((top, i) => {
        top.angle = base + (i / row.length) * Math.PI * 2;
        top.dist = dist;
      });
      index += row.length;
    }
  }

  protected _orbit(dt: number, turn: number, inward: number) {
    this.tops.forEach((top) => {
      top.angle += turn * this._turn * dt;
      top.dist = Math.max(0, top.dist - inward * top.rush * dt);
      const x = Math.cos(top.angle) * top.dist;
      const y = Math.sin(top.angle) * top.dist;
      if (dt > 0) {
        top.vx = (x - top.x) / dt;
        top.vy = (y - top.y) / dt;
      }
      top.x = x;
      top.y = y;
    });
  }

  // 모두 같은 각속도로 돌고 안으로 드는 속도만 다르다. 그래야 옆 팽이가 아니라 가운데에서 처음 만난다.
  protected _stepRush(dt: number) {
    const t = this.phaseTime;
    this._orbit(dt, 1.1 + t * 0.9, this.radius * 0.5 * Math.min(1, t / 0.9));
    for (let i = 0; i < this.tops.length; i++) {
      for (let j = i + 1; j < this.tops.length; j++) {
        const a = this.tops[i];
        const b = this.tops[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) >= this._size(a) + this._size(b)) continue;
        this.phase = 'clash';
        this.phaseTime = 0;
        this.events.push({ type: 'first', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        this._hitStop = 0.16;
        this._stopCool = 0.5;
        return;
      }
    }
  }

  // ---------------------------------------------------------------- 격돌

  protected _stepClash(dt: number, realDt: number) {
    if (!this.done) {
      this._crumble(dt);
      this._stepSkills(dt);
      this._hazardLeft -= dt;
      if (this._hazardLeft <= 0 && !this.focus && this.hazards.length === 0) {
        this._hazardLeft = rand(8, 12);
        this._spawnHazard();
      }
    }
    this.hazards = this.hazards.filter((hazard) => this._runHazard(hazard, dt));
    this._move(dt);
    this._collide();
    if (this.done) return;
    this._checkEdge();
    this._stepFocus(realDt);
  }

  // 판은 한 번도 멈추지 않고 줄어든다. 둘이 설 자리가 없어질 때까지 줄어들므로 반드시 끝난다.
  private _crumble(dt: number) {
    if (this.phaseTime < CRUMBLE_FROM) return;
    const before = Math.ceil(this.radius);
    // 넓을 때는 빨리, 좁아질수록 천천히. 막판을 오래 끌어 준다.
    const speed = CRUMBLE_SPEED + Math.max(0, this.radius - 5.5) * CRUMBLE_RUSH;
    this.radius = Math.max(this._baseRadius * 0.4, this.radius - speed * dt);
    if (Math.ceil(this.radius) < before) this.events.push({ type: 'crumble' });
  }

  protected _live() {
    return this.tops.filter((top) => top.state !== 'out');
  }

  protected _size(top: Top) {
    return top.r * top.grow;
  }

  protected _mass(top: Top) {
    return (
      top.mass *
      top.grow *
      top.grow *
      (top.wallLeft > 0 ? WALL_MASS : top.castLeft > 0 ? 2 : 1) *
      (top.dashLeft > 0 ? 1.5 : 1)
    );
  }

  // 시간이 갈수록 모두 똑같이 거세진다.
  private get _force() {
    return 0.75 + 0.25 * Math.min(1, this.phaseTime / 35);
  }

  /** 한 팽이가 혼자 움직이는 물리. 미래를 내다볼 때도 이 함수를 그대로 쓴다. */
  private _drift(p: { x: number; y: number; vx: number; vy: number }, top: Top, dt: number) {
    const dist = Math.hypot(p.x, p.y) || 0.001;
    const nx = p.x / dist;
    const ny = p.y / dist;
    const over = dist - this.radius;
    if (over <= 0 || this.done) {
      const pull = this.done ? 2 : this.phaseTime < 1 ? 3.2 : 1.15;
      const keep = Math.exp(-(this.done ? 1.5 : 0.6) * dt);
      // 팽이는 가만히 있지 않고 저마다의 방향으로 판을 돈다.
      const around = p.vy * nx - p.vx * ny;
      const push = (top.castLeft > 0 ? 0 : top.rush * 3 * top.dir - around) * 1.1 * dt;
      p.vx = (p.vx - p.x * pull * dt - ny * push) * keep;
      p.vy = (p.vy - p.y * pull * dt + nx * push) * keep;
    } else {
      const lip = this._size(top) * LIP_WIDTH;
      const climb = LIP_CLIMB * (top.wallLeft > 0 ? 1.4 : 1);
      const pull = climb * (1 - over / (lip * LIP_TIP));
      const outward = p.vx * nx + p.vy * ny;
      const around = p.vy * nx - p.vx * ny;
      const nextOut = (outward - pull * dt) * Math.exp(-LIP_DRAG * dt);
      const nextAround = around * Math.exp(-6 * dt);
      p.vx = nx * nextOut - ny * nextAround;
      p.vy = ny * nextOut + nx * nextAround;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  private _move(dt: number) {
    const live = this._live();
    live.forEach((top) => {
      // 부딪힘이 잦아들지 않게 가까운 상대에게 수시로 달려든다.
      top.lungeLeft -= dt;
      if (!this.done && top.lungeLeft <= 0 && live.length > 1 && top.state === 'in' && top.castLeft <= 0) {
        top.lungeLeft = rand(1.1, 2.4);
        const target = this._pick(top, live);
        const angle = Math.atan2(target.y - top.y, target.x - top.x);
        const power = rand(3.5, 5.5) * this._force;
        top.vx += Math.cos(angle) * power;
        top.vy += Math.sin(angle) * power;
      }
      this._drift(top, top, dt);
      if (!this.done) return;
      const dist = Math.hypot(top.x, top.y);
      const limit = Math.max(0, this.radius - this._size(top) * 0.8);
      if (dist <= limit || dist === 0) return;
      top.x *= limit / dist;
      top.y *= limit / dist;
      top.vx *= -0.5;
      top.vy *= -0.5;
    });
  }

  /** 가까운 셋 중 하나 */
  private _pick(top: Top, live: Top[]) {
    const near = live
      .filter((other) => other !== top)
      .sort((a, b) => Math.hypot(a.x - top.x, a.y - top.y) - Math.hypot(b.x - top.x, b.y - top.y));
    return near[Math.floor(Math.random() * Math.min(3, near.length))];
  }

  protected _hitBy(top: Top, by: Top | null, kind: HitKind) {
    top.hitBy = by;
    top.hitKind = kind;
    top.hitAt = this.phaseTime;
  }

  private _collide() {
    const live = this._live();
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        const reach = this._size(a) + this._size(b);
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= reach) continue;
        if (dist < 0.001) {
          const angle = Math.random() * Math.PI * 2;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          dist = 1;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const ma = this._mass(a);
        const mb = this._mass(b);
        const overlap = reach - dist;
        a.x -= (nx * overlap * mb) / (ma + mb);
        a.y -= (ny * overlap * mb) / (ma + mb);
        b.x += (nx * overlap * ma) / (ma + mb);
        b.y += (ny * overlap * ma) / (ma + mb);

        const closing = a.vx * nx + a.vy * ny - (b.vx * nx + b.vy * ny);
        if (closing <= 0) continue;
        const impulse = (1.85 * closing) / (1 / ma + 1 / mb);
        // 토크가 센 팽이가 상대를 더 멀리 보낸다. 붙어 있는 동안 계속 터지지 않게 간격을 둔다.
        const kicking = !this.done && closing > 1 && a.kickLeft <= 0 && b.kickLeft <= 0;
        const kick = kicking ? 4.2 * Math.min(1, closing / 4) * this._force : 0;
        const onA = kick * (b.torque / a.torque) ** 0.7;
        const onB = kick * (a.torque / b.torque) ** 0.7;
        a.vx -= nx * ((impulse + onA) / ma);
        a.vy -= ny * ((impulse + onA) / ma);
        b.vx += nx * ((impulse + onB) / mb);
        b.vy += ny * ((impulse + onB) / mb);
        if (!kicking) continue;
        a.kickLeft = b.kickLeft = 0.14;
        // 살짝 스친 것으로 공을 가로채지 않게 한다.
        if (closing > 2.5 || a.hitKind === 'none') this._hitBy(a, b, 'top');
        if (closing > 2.5 || b.hitKind === 'none') this._hitBy(b, a, 'top');
        // 더 세게 밀린 쪽이 맞은 쪽이다.
        const [from, to] = onB / mb > onA / ma ? [a, b] : [b, a];
        this._impact(
          a.x + nx * this._size(a),
          a.y + ny * this._size(a),
          closing + kick * 0.6,
          [a, b],
          Math.atan2(ny, nx),
          from,
          to
        );
      }
    }
  }

  private _impact(x: number, y: number, power: number, tops: Top[], angle: number, from?: Top, to?: Top) {
    const strong = Math.min(1, power / 12);
    tops.forEach((top) => {
      top.squash = Math.max(top.squash, strong);
      top.squashAngle = angle;
      if (power > 5) {
        top.flash = 1;
        top.wobble = Math.max(top.wobble, strong);
      }
    });
    this.events.push({ type: 'hit', x, y, power, from, to });
    // 부딪힐 때마다 멈추면 끊겨 보인다. 센 충돌만, 간격을 두고 멈춘다.
    if (power > 9 && this._stopCool <= 0 && !this.done && !this.focus) {
      this._hitStop = 0.03 + strong * 0.05;
      this._stopCool = 0.7;
    }
  }

  // ---------------------------------------------------------------- 기술. 돌아가며 한 명씩, 모으는 동작을 보이고 쓴다.

  private _stepSkills(dt: number) {
    this._skillLeft -= dt;
    if (this._skillLeft <= 0) {
      this._skillLeft = this.left <= 3 ? 2.2 : 2.8;
      this._skillBag = this._skillBag.filter((top) => top.state !== 'out');
      if (this._skillBag.length === 0) this._skillBag = shuffled(this._live().filter((top) => !top.dummy));
      const top = this._skillBag.pop();
      if (top) {
        top.castLeft = CAST_TIME;
        top.target = null;
        if (top.skill === 'dash' && this._live().length > 1) top.target = this._pick(top, this._live());
        this.events.push({ type: 'skill', top });
      }
    }
    this._live().forEach((top) => {
      if (top.castLeft <= 0) return;
      top.castLeft -= dt;
      if (top.castLeft > 0) return;
      if (top.skill === 'wall') {
        top.wallLeft = 3;
      } else if (top.skill === 'dash') {
        const target = top.target && top.target.state !== 'out' ? top.target : null;
        const angle = target ? Math.atan2(target.y - top.y, target.x - top.x) : Math.random() * Math.PI * 2;
        top.dashLeft = 0.7;
        top.vx = Math.cos(angle) * 13 * this._force;
        top.vy = Math.sin(angle) * 13 * this._force;
      } else {
        this._push(top.x, top.y, BLAST_RADIUS, BLAST_POWER * this._force, 'top', top);
        this.events.push({ type: 'boom', x: top.x, y: top.y });
        this._hitStop = 0.08;
      }
    });
  }

  /** 한 점에서 둘레로 밀어낸다. 멀수록 약하다. */
  private _push(x: number, y: number, radius: number, power: number, kind: HitKind, by: Top | null) {
    this._live().forEach((top) => {
      if (top === by) return;
      const dx = top.x - x;
      const dy = top.y - y;
      const dist = Math.hypot(dx, dy) || 0.01;
      if (dist > radius) return;
      const v = (power * (1 - (dist / radius) * 0.6)) / this._mass(top);
      top.vx += (dx / dist) * v;
      top.vy += (dy / dist) * v;
      top.flash = 1;
      top.wobble = 1;
      this._hitBy(top, by, kind);
    });
  }

  // ---------------------------------------------------------------- 가장자리

  private _checkEdge() {
    const falling: Top[] = [];
    this._live().forEach((top) => {
      const over = (Math.hypot(top.x, top.y) - this.radius) / (this._size(top) * LIP_WIDTH);
      top.over = Math.max(0, over);
      if (over > 0) {
        top.state = 'edge';
        top.overPeak = Math.max(top.overPeak, over);
        if (over >= 1) falling.push(top);
      } else if (top.state === 'edge' && over < -0.15) {
        // 고비 가까이 갔다가 돌아온 것만 살아났다고 알린다.
        if (top.overPeak > LIP_TIP * 0.6 && !top.dummy && this.focus !== top)
          this.events.push({ type: 'save', top, zoom: false });
        top.state = 'in';
        top.overPeak = 0;
      }
    });
    // 같은 순간에 여럿이 떨어지면 더 멀리 나간 쪽이 먼저다.
    falling.sort((a, b) => b.over - a.over).forEach((top) => this._drop(top));
  }

  protected _drop(top: Top) {
    if (this.left <= 0) return;
    const rank = this.alive;
    if (this.phaseTime - top.hitAt > 4) this._hitBy(top, null, 'none');
    const by = top.hitKind === 'top' ? top.hitBy : null;
    top.state = 'out';
    top.castLeft = 0;
    if (by && !top.dummy) by.kos++;
    this.events.push({ type: 'out', top, rank: top.dummy ? 0 : rank, by, kind: top.hitKind });
    if (top.dummy) return;
    // 판을 멈추는 것은 확대한 탈락과 마지막 한 명뿐이다. 나머지는 흐름을 끊지 않는다.
    if (this.focus === top || this.left <= 0) {
      this.focus = top;
      this.verdict = top;
      this._verdictTime = 0;
      this._verdictLeft = this.left <= 0 ? 1.3 : 0.75;
    } else if (this.alive <= 16) {
      this._hitStop = 0.07;
    }
    if (this.alive === 2 && !this._isFinal && this._endAlive === 1) {
      this._isFinal = true;
      this.events.push({ type: 'final', tops: this._live().filter((other) => !other.dummy) });
    }
  }

  // ---------------------------------------------------------------- 확대. 물리는 그대로 두고 시간만 늦춘다.

  /** 이대로 두면 가장자리 밖으로 어디까지 나가나 (떨어지는 거리가 1) */
  protected _reach(top: Top) {
    const p = { x: top.x, y: top.y, vx: top.vx, vy: top.vy };
    let far = 0;
    for (let i = 0; i < 40 && far < 1; i++) {
      this._drift(p, top, 0.03);
      far = Math.max(far, (Math.hypot(p.x, p.y) - this.radius) / (this._size(top) * LIP_WIDTH));
    }
    return far;
  }

  private _endFocus() {
    this.focus = null;
    this._focusCool = 3.5;
  }

  protected _nearsEdge(top: Top) {
    return Math.hypot(top.x, top.y) > this.radius * 0.72 && top.x * top.vx + top.y * top.vy > 0;
  }

  /** 확대한 팽이가 고비를 넘기고 돌아왔나 */
  protected _isBack(top: Top) {
    return top.state === 'in' && top.x * top.vx + top.y * top.vy <= 0;
  }

  protected _stepFocus(realDt: number) {
    const focus = this.focus;
    if (focus) {
      if (this.verdict) return;
      this._focusTime += realDt;
      const back = this._isBack(focus);
      if (back) this.events.push({ type: 'save', top: focus, zoom: true });
      if (back || this._focusTime > 5) this._endFocus();
      return;
    }
    this._focusCool -= realDt;
    // 셋 안쪽으로 남았을 때만, 한 판에 몇 번만 비춘다.
    if (this.left > 3 || this._focusCool > 0) return;
    // 이 한 명으로 끝나는 순간은 횟수와 상관없이 비춘다.
    if (this.left > 1 && this._focusUsed >= FOCUS_MAX) return;
    const risky = this._live()
      .filter((top) => !top.dummy && this._nearsEdge(top))
      .map((top) => ({ top, far: this._reach(top) }))
      .filter((item) => item.far > 0.3)
      .sort((a, b) => b.far - a.far)[0];
    if (!risky) return;
    this.focus = risky.top;
    this._focusTime = 0;
    this._focusUsed++;
    this.events.push({ type: 'danger', top: risky.top });
  }

  protected _finish() {
    this.done = true;
    this.focus = null;
    this.hazards = [];
    this._live().forEach((top) => {
      top.state = 'in';
      top.over = 0;
      top.castLeft = 0;
      top.giantLeft = 0;
    });
    this.radius = Math.max(this.radius, this._baseRadius * 3);
    this.events.push({ type: 'done' });
  }

  // ---------------------------------------------------------------- 바깥에서 끼어드는 변수. 예고하고, 크게.

  private _spawnHazard() {
    const live = this._live();
    if (live.length === 0) return;
    if (this._hazardBag.length === 0) this._hazardBag = shuffled(['stick', 'stick', 'quake', 'flick', 'giant']);
    const kind = this._hazardBag.pop();
    const target = live[Math.floor(Math.random() * live.length)];
    const angle = Math.random() * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    if (kind === 'stick') {
      const far = START_RADIUS * 1.6;
      this.hazards.push({
        type: 'stick',
        warn: 1,
        x: target.x - dx * far,
        y: target.y - dy * far,
        dx,
        dy,
        half: Math.max(2.4, this.radius * 0.5),
        angle: angle + Math.PI / 2 + rand(-0.3, 0.3),
        hit: [],
      });
      this.events.push({ type: 'banner', text: '나무젓가락이 날아온다!' });
    } else if (kind === 'quake') {
      this.hazards.push({ type: 'quake', warn: 0.6, left: 1.3, tick: 0 });
      this.events.push({ type: 'banner', text: '지진이다!' });
    } else if (kind === 'flick') {
      const off = this._baseRadius * 1.2;
      this.hazards.push({
        type: 'flick',
        warn: 1.1,
        x: target.x + dx * off,
        y: target.y + dy * off,
        radius: Math.max(3, this.radius * 0.6),
      });
      this.events.push({ type: 'banner', text: '딱밤 조심!' });
    } else {
      target.giantLeft = 6;
      this.events.push({ type: 'banner', text: `${target.name} 거대화!` });
    }
  }

  private _runHazard(hazard: Hazard, dt: number): boolean {
    if (hazard.warn > 0) {
      hazard.warn -= dt;
      return true;
    }
    if (hazard.type === 'stick') {
      hazard.x += hazard.dx * 24 * dt;
      hazard.y += hazard.dy * 24 * dt;
      const ax = Math.cos(hazard.angle);
      const ay = Math.sin(hazard.angle);
      this._live().forEach((top) => {
        if (hazard.hit.includes(top.id)) return;
        const along = Math.max(-hazard.half, Math.min(hazard.half, (top.x - hazard.x) * ax + (top.y - hazard.y) * ay));
        const dist = Math.hypot(top.x - hazard.x - ax * along, top.y - hazard.y - ay * along);
        if (dist > this._size(top) + 0.2) return;
        hazard.hit.push(top.id);
        const power = (12 * this._force) / this._mass(top);
        top.vx = top.vx * 0.3 + hazard.dx * power;
        top.vy = top.vy * 0.3 + hazard.dy * power;
        this._hitBy(top, null, 'stick');
        this._impact(top.x, top.y, 10, [top], Math.atan2(hazard.dy, hazard.dx));
      });
      return hazard.x * hazard.dx + hazard.y * hazard.dy < START_RADIUS * 2;
    }
    if (hazard.type === 'flick') {
      this._push(hazard.x, hazard.y, hazard.radius, 15 * this._force, 'flick', null);
      this.events.push({ type: 'boom', x: hazard.x, y: hazard.y });
      this._hitStop = 0.12;
      return false;
    }
    hazard.left -= dt;
    hazard.tick -= dt;
    if (hazard.tick <= 0) {
      hazard.tick = 0.14;
      const power = 4.2 * this._force;
      this._live().forEach((top) => {
        top.vx += rand(-power, power);
        top.vy += rand(-power, power);
        top.wobble = Math.max(top.wobble, 0.6);
        this._hitBy(top, null, 'quake');
      });
    }
    return hazard.left > 0;
  }
}
