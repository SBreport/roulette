// 폭탄 돌리기의 규칙. 원판 위를 뛰어다니다 부딪혀야 폭탄이 넘어가고, 터질 때 들고 있던 사람이 빠진다.
// 터질 시각은 불붙을 때 정해지고 누가 들었는지는 보지 않는다. 화면은 bombView.ts 가 맡는다.

export type BombEntry = { name: string; hue: number };

export type Player = {
  id: number; // 참가자는 명단의 번호, 꽝은 음수
  name: string;
  hue: number;
  dummy: boolean;
  state: 'in' | 'out';
  /** 바닥 위의 자리. 가운데가 (0,0), y 는 화면 아래쪽 */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 달아나는 정도 0~1. 폭탄 든 사람이 가까울수록 크다 */
  fear: number;
  /** 사람끼리 눌린 정도와 방향(-1~1). 폭탄과 무관한 부딪힘에도 생긴다. 부드럽게 돌아온다 */
  press: { x: number; y: number };
  /** 폭탄을 든 채 능글맞게 버티는 중인가 */
  smug: boolean;
  /** 터져 날아간 뒤 흐른 시간 */
  fall: number;
};

/** calm 은 여유, hot 은 달아오름, danger 는 언제 터질지 모르는 때 */
export type Heat = 'calm' | 'hot' | 'danger';

export type Bomb = {
  id: number;
  /** drop 은 하늘에서 자리를 고르는 중, hold 는 들고 있음, pass 는 넘기는 중 */
  state: 'drop' | 'hold' | 'pass';
  /** drop 이면 떨어질 사람, 나머지는 들고 있거나 넘기는 사람 */
  holder: Player;
  /** 넘겨받을 사람. pass 일 때만 있다 */
  to: Player | null;
  /** 지금 state 가 얼마나 흘렀나. 0~1 */
  progress: number;
  /** 지금 state 의 길이(초) */
  length: number;
  /** 넘기는 데 실패하고 손에 도로 들러붙는 중이면 true. progress 1 에서 다시 hold 로 돌아간다 */
  stuck: boolean;
  heat: Heat;
  /** 달아오른 정도 0~1. danger 부터는 1 이라 언제 터질지 화면으로 알 수 없다 */
  glow: number;
  /** 이 폭탄이 손을 바꾼 횟수 */
  passes: number;
};

export type BombEvent =
  | { type: 'count'; n: number }
  | { type: 'drop'; bomb: Bomb }
  | { type: 'land'; bomb: Bomb; top: Player }
  | { type: 'smug'; bomb: Bomb; top: Player }
  /** back 은 방금 준 사람에게 되돌려 주는 것 */
  | { type: 'pass'; bomb: Bomb; from: Player; to: Player; back: boolean }
  | { type: 'catch'; bomb: Bomb; top: Player }
  | { type: 'stuck'; bomb: Bomb; top: Player }
  /** oops 는 버티다가 위험해진 것 */
  | { type: 'heat'; bomb: Bomb; heat: Heat; oops: boolean }
  /** 터지기 직전의 정적. 모든 것이 멈춘다 */
  | { type: 'hush'; bomb: Bomb; top: Player }
  | { type: 'boom'; bomb: Bomb; top: Player; smoke: boolean }
  /** 순위가 정해졌다. 마지막 대결에서는 연기가 걷힐 때 나온다 */
  | { type: 'out'; top: Player; by: Player | null; rank: number }
  | { type: 'duel'; tops: Player[] }
  /** 테두리가 무너지기 시작한다 */
  | { type: 'shrink'; from: number; to: number }
  | { type: 'bump'; a: Player; b: Player; power: number }
  | { type: 'done' };

/** 몸 반지름 */
export const BODY = 6.8;
/** pass 의 토막. 0~PULL 찰싹 붙어 눌림, PULL~SNAP 떨어지려 하지만 늘어남, SNAP 에서 뽁 */
export const PULL = 0.3;
export const SNAP = 0.78;
/** 붙어 있을 때와 가장 늘어났을 때의 거리 */
const CLING = 8;
const STRETCH = 30;
/** PULL~SNAP 동안 늘어난 정도. 버티듯 늘어나다 끝에서 확 벌어진다 */
export const tug = (q: number) => 0.4 * q + 0.6 * q ** 3;
/** 서 있는 인원에 맞는 판 반지름 */
const sizeOf = (n: number) => 4 + 17 * Math.sqrt(Math.max(2, n));
/** 전체 길이를 늘리고 줄이는 값. 심지의 안전 구간에만 곱한다 */
const PACE = 1;
/** 심지의 안전 구간(초). 한 판에 터질 횟수 n 이 적을수록 길다 */
const safeTime = (n: number) => PACE * (n < 5 ? 20.5 / Math.max(1, n) : 1.2);
/** 폭탄이 여럿이면 함께 타므로 길게 두어도 판이 늘어지지 않는다. 초반에 능글맞게 버틸 틈이 된다 */
const SAFE_MANY = 2.8 * PACE;
/** 여럿이 타도 다섯 번이 안 터지는 판은 길게 태운다 */
const SAFE_FEW = 11 * PACE;
/** danger 구간. 범위 안에서 짧은 쪽이 잘 나온다. 고르게 뽑으면 여럿이 하는 판이 늘어진다 */
const dangerTime = (lo: number, hi: number) => lo + (hi - lo) * Math.random() ** 3;
/** 서 있는 인원이 이만큼이면 폭탄이 셋, 둘 */
const THREE = 14;
const TWO = 7;
/** 몇 번 안 터지는 판은 처음부터 하나로 길게 쪼인다 */
const FEW = 3;
/** 마지막 둘의 안전 구간. 길면 막판이 늘어진다 */
const DUEL = 3.5 * PACE;
/** 안전 구간 중 여유(calm)의 비율 */
const CALM = 0.55;
const COUNT_GAP = 0.7;
const DROP = 0.9;
/** 폭탄이 하나만 남은 뒤. 앞보다 늘어지지 않게 서두른다 */
const DROP_LAST = 0.65;
/** 처음에 여럿이 떨어질 때의 간격 */
const RAIN = 0.35;
export const HUSH = 0.15;
const REST = 0.5;
const SMOKE = 0.75;
/** 마지막 폭발 뒤 승부를 숨겨 두는 시간 */
const HIDE = 0.45;
const END = 0.8;
/** 테두리 경고 시간과 줄어드는 시간 */
const WARN = 0.5;
const SHRINK = 0.7;
/** 이 거리 안의 폭탄을 피해 달아난다 */
const SCARE = 50;
/** 사람 사이에 두려는 거리 */
const ROOM = 36;
/** 폭발에 날아가는 범위 */
const BLAST = 45;
/** 황금각 */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** 움직임에만 쓰는 값. 화면은 볼 필요가 없다 */
type Mind = {
  pace: number; // 빠르기 배수
  paceT: number; // 다음에 다시 뽑을 때까지
  way: number; // 어슬렁거리는 방향
  walk: number; // 어슬렁거리는 빠르기
  side: 1 | -1; // 벽을 따라 돌 때의 쪽
  flung: number; // 날아가는 중이라 발이 말을 안 듣는 시간
  last: { x: number; y: number }; // 지난번 자리
  stall: number; // 벽에서 가려는데 못 간 시간
  turned: number; // 막혀서 반대로 돌아 나가는 남은 시간
};

/** 심지와 쫓기. 화면은 볼 필요가 없다 */
export type Fuse = {
  burn: number; // 불붙은 뒤 흐른 시간
  safe: number; // 이때까지는 절대 안 터진다
  fuse: number; // 터지는 시각
  from: Player | null; // 마지막으로 넘겨준 사람
  since: number; // 받은 뒤 흐른 시간
  aim: Player | null; // 쫓는 사람
  aimT: number; // 이때까지는 대상을 바꾸지 않는다
  /** pass 동안 두 사람의 가운데점, 그 속도, 준 사람에서 받는 사람 쪽, 시작 거리 */
  mid: { x: number; y: number; vx: number; vy: number; ux: number; uy: number; d: number };
  snapped: boolean;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (a: Player, b: Player) => Math.hypot(a.x - b.x, a.y - b.y);

export class BombSim {
  tops: (Player & Mind)[];
  bombs: (Bomb & Fuse)[] = [];
  events: BombEvent[] = [];
  running = false;
  done = false;
  phase: 'ready' | 'count' | 'play' | 'duel' = 'ready';
  frozen = 0;
  smoke = 0;
  /** 지금 판 반지름 */
  radius = 0;
  /** 곧 무너질 테두리. wait 초 동안 경고한 뒤 radius 가 to 로 줄어든다. 다 줄면 null */
  rim: { to: number; wait: number } | null = null;

  private _target = 1;
  private _blasts = 1; // 한 판에 터질 횟수
  private _count = 3;
  private _wait = 0; // 다음 숫자나 다음 낙하까지
  private _end = 0;
  private _ids = 0;
  private _shrinking = 0; // 테두리가 다 줄 때까지 남은 시간
  private _time = 0;
  private _bumped = new Map<string, number>(); // 쌍마다 마지막으로 부딪힌 때
  private _doomed: (Bomb & Fuse) | null = null;
  private _loser: { top: Player; by: Player | null; rank: number } | null = null;

  constructor(entries: BombEntry[], dummies: number) {
    const all = [
      ...entries.map((entry, id) => ({ id, name: entry.name, hue: entry.hue, dummy: false })),
      ...Array.from({ length: dummies }, (_, i) => ({ id: -1 - i, name: '꽝', hue: 0, dummy: true })),
    ];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    this.radius = sizeOf(all.length);
    // 황금각 나선으로 판 전체에 고르게 세운다.
    const spin = Math.random() * Math.PI * 2;
    this.tops = all.map((who, i) => {
      const r = (this.radius - BODY) * Math.sqrt((i + 0.5) / all.length);
      const x = Math.cos(spin + i * GOLDEN) * r;
      const y = Math.sin(spin + i * GOLDEN) * r;
      return {
        ...who,
        state: 'in' as const,
        x,
        y,
        vx: 0,
        vy: 0,
        fear: 0,
        press: { x: 0, y: 0 },
        smug: false,
        fall: 0,
        pace: 1,
        paceT: 0,
        way: Math.random() * Math.PI * 2,
        walk: 10,
        side: Math.random() < 0.5 ? (1 as const) : (-1 as const),
        flung: 0,
        last: { x, y },
        stall: 0,
        turned: 0,
      };
    });
  }

  /** 남은 사람(꽝 제외) */
  get alive() {
    return this.tops.filter((top) => !top.dummy && top.state === 'in').length;
  }

  /** 앞으로 빠져야 할 사람 수 */
  get left() {
    return Math.max(0, this.alive - this._target);
  }

  start(above: number, last: number) {
    if (this.running) return;
    this.running = true;
    // 빠지는 순서가 곧 순위라 above 만 있으면 된다. last 는 화면의 당첨 구간용.
    void last;
    this._target = Math.max(1, above);
    // 꽝이 섞이면 사람이 left 명 빠질 때까지 터지는 횟수의 기댓값
    this._blasts = (this.left * (this.tops.length + 1)) / (this.alive + 1);
    if (this.left === 0) this._finish();
    else {
      this.phase = 'count';
      this.events.push({ type: 'count', n: this._count });
      this._wait = COUNT_GAP;
    }
  }

  step(realDt: number) {
    if (!this.running) return;
    // 긴 프레임에도 순서가 어긋나지 않게 잘게 나눈다.
    for (let rest = realDt; rest > 1e-9; rest -= 0.02) this._tick(Math.min(rest, 0.02));
  }

  private _tick(dt: number) {
    if (this.frozen > 0) {
      this.frozen = Math.max(0, this.frozen - dt);
      if (this.frozen === 0) this._boom();
      return;
    }
    this._time += dt;
    this._crumble(dt);
    this._move(dt);
    this._play(dt);
    if (!this._doomed) this._pose(dt);
    this._collide(dt);
  }

  private _play(dt: number) {
    for (const top of this.tops) if (top.state === 'out') top.fall += dt;
    if (this.smoke > 0) {
      this.smoke = Math.max(0, this.smoke - dt);
      if (this.smoke <= SMOKE - HIDE) this._out();
    }
    if (this.done) return;
    if (this._end > 0) {
      this._end -= dt;
      if (this._end <= 0) this._finish();
      return;
    }
    if (this._loser) return;
    this._wait -= dt;
    if (this.phase === 'count') {
      if (this._wait > 0) return;
      this.events.push({ type: 'count', n: --this._count });
      this._wait = COUNT_GAP;
      if (this._count > 0) return;
      this.phase = 'play';
      this._wait = 0;
    }
    this._refill();
    for (const bomb of this.bombs) {
      this._advance(bomb, dt);
      if (this._doomed) break; // 정적이 시작되면 다른 폭탄도 멈춘다
    }
  }

  private _ring() {
    return this.tops.filter((top) => top.state === 'in');
  }

  /** 경고가 끝난 테두리를 줄인다 */
  private _crumble(dt: number) {
    const rim = this.rim;
    if (!rim) return;
    if (rim.wait > 0) {
      rim.wait = Math.max(0, rim.wait - dt);
      return;
    }
    if (this._shrinking > dt) {
      this.radius += ((rim.to - this.radius) * dt) / this._shrinking;
      this._shrinking -= dt;
    } else {
      this.radius = rim.to;
      this.rim = null;
    }
  }

  /** 판 밖으로 나가지 않게 하고 바깥으로 향하는 속도를 지운다 */
  private _inside(top: Player) {
    const lim = this.radius - BODY;
    const d = Math.hypot(top.x, top.y);
    if (d <= lim) return;
    const nx = top.x / d;
    const ny = top.y / d;
    top.x = nx * lim;
    top.y = ny * lim;
    const out = top.vx * nx + top.vy * ny;
    if (out > 0) {
      top.vx -= nx * out;
      top.vy -= ny * out;
    }
  }

  /** 원하는 방향을 벽 근처에서는 벽을 따라 미끄러지며 가운데로 꺾는다 */
  private _steer(top: Player & Mind, dx: number, dy: number) {
    const lim = this.radius - BODY;
    const band = Math.min(18, lim * 0.6);
    const d = Math.hypot(top.x, top.y);
    const near = Math.min(1, Math.max(0, (d - (lim - band)) / band));
    if (near > 0) {
      const nx = top.x / d;
      const ny = top.y / d;
      // 사람에게 막혔으면 잠시 벽을 따라 반대쪽으로 빠진다.
      if (top.turned > 0) {
        dx = -ny * top.side - nx * 0.5;
        dy = nx * top.side - ny * 0.5;
      }
      const out = dx * nx + dy * ny;
      if (out > 0) {
        // 쪽이 뚜렷할 때만 바꿔 좌우로 떨지 않게 한다.
        const cross = nx * dy - ny * dx;
        if (Math.abs(cross) > 0.35) top.side = cross > 0 ? 1 : -1;
        dx += (-nx * out - ny * top.side * out) * near;
        dy += (-ny * out + nx * top.side * out) * near;
      }
      dx -= nx * near * 0.5;
      dy -= ny * near * 0.5;
    }
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  private _move(dt: number) {
    const ring = this._ring();
    const threats = this.bombs.map((bomb) => bomb.holder);
    // 마지막 연기 동안은 모두 멈춘다.
    const still = this.smoke > 0;
    const early = (ring.length - 1) / Math.max(1, this.tops.length - 1);
    for (const top of ring) {
      top.paceT -= dt;
      if (top.paceT <= 0) {
        top.paceT = rand(1, 2);
        top.pace = rand(0.88, 1.08);
        top.way += rand(-2, 2);
        top.walk = rand(18, 28);
      }
      const bomb = this.bombs.find((b) => b.holder === top || b.to === top);
      let near = 0;
      let wx = 0;
      let wy = 0;
      let grip = 9;
      if (still) {
        top.vx = top.vy = 0;
      } else if (bomb?.state === 'pass' || top.flung > 0) {
        // 붙어 있는 자리는 _pose 가 정한다. 튕겨 나가는 동안은 미끄러지기만 한다.
        top.flung = Math.max(0, top.flung - dt);
        grip = 2.5;
      } else if (bomb && bomb.state === 'hold') {
        grip = 7;
        if (bomb.holder.smug) ({ x: wx, y: wy } = this._stroll(top, 8));
        else if (bomb.progress >= 1) {
          const aim = this._aim(bomb, dt);
          if (aim) {
            const speed =
              this.phase === 'duel'
                ? 56 + 26 * Math.min(1, bomb.burn / DUEL)
                : bomb.heat === 'calm'
                  ? 42
                  : bomb.heat === 'hot'
                    ? 56
                    : 70;
            const d = dist(top, aim) || 1;
            const v = speed * (1 + 0.12 * (1 - early));
            wx = ((aim.x - top.x) / d) * v;
            wy = ((aim.y - top.y) / d) * v;
          } else ({ x: wx, y: wy } = this._stroll(top, top.walk));
        }
      } else {
        let fx = 0;
        let fy = 0;
        let closest: Player | null = null;
        for (const threat of threats) {
          if (threat === top) continue;
          const d = dist(top, threat) || 1;
          const w = 1 - d / SCARE;
          if (w <= 0) continue;
          fx += ((top.x - threat.x) / d) * w * w;
          fy += ((top.y - threat.y) / d) * w * w;
          if (w > near) {
            near = w;
            closest = threat;
          }
        }
        if (this.phase === 'count') ({ x: wx, y: wy } = this._stroll(top, 4));
        else if (closest) {
          let len = Math.hypot(fx, fy);
          // 양쪽에서 조여 오면 옆으로 빠진다.
          if (len < 0.3 * near * near) {
            fx = -(closest.y - top.y) * top.side;
            fy = (closest.x - top.x) * top.side;
            len = Math.hypot(fx, fy) || 1;
          }
          const dir = this._steer(top, fx / len, fy / len);
          const v = (34 + 6 * near) * top.pace;
          wx = dir.x * v;
          wy = dir.y * v;
        } else ({ x: wx, y: wy } = this._stroll(top, top.walk));
        // 얼굴과 이름이 겹치지 않게 서로 조금씩 벌린다.
        for (const other of ring) {
          const d = dist(top, other) || 1;
          if (other === top || d >= ROOM) continue;
          wx += ((top.x - other.x) / d) * (1 - d / ROOM) * 40;
          wy += ((top.y - other.y) / d) * (1 - d / ROOM) * 40;
        }
        // 벽에도 붙어 서지 않는다. 겁먹었을 때는 도망이 먼저라 _steer 에 맡긴다.
        const far = Math.hypot(top.x, top.y);
        const edge = (1 - (this.radius - BODY - far) / 16) * Math.max(0, 1 - near * 3);
        if (edge > 0) {
          wx -= (top.x / far) * edge * 40;
          wy -= (top.y / far) * edge * 40;
        }
      }
      top.fear += (near - top.fear) * (1 - Math.exp(-dt * 8));
      // 벽에 몰려 가려는 만큼 못 가면 쪽을 바꾼다.
      const moved = Math.hypot(top.x - top.last.x, top.y - top.last.y) / dt;
      top.last = { x: top.x, y: top.y };
      top.turned = Math.max(0, top.turned - dt);
      const stuck = !bomb && Math.hypot(top.x, top.y) > this.radius - BODY - 4 && moved < 7 && Math.hypot(wx, wy) > 7;
      top.stall = stuck ? top.stall + dt : 0;
      if (top.stall > 0.2) {
        top.side = top.side > 0 ? -1 : 1;
        top.way += Math.PI;
        top.turned = 0.6;
        top.stall = 0;
      }
      const ease = 1 - Math.exp(-dt * grip);
      if (bomb?.state === 'pass' || top.flung > 0) {
        top.vx *= 1 - ease;
        top.vy *= 1 - ease;
      } else {
        top.vx += (wx - top.vx) * ease;
        top.vy += (wy - top.vy) * ease;
      }
      top.x += top.vx * dt;
      top.y += top.vy * dt;
      this._inside(top);
    }
  }

  private _stroll(top: Player & Mind, speed: number) {
    const dir = this._steer(top, Math.cos(top.way), Math.sin(top.way));
    top.way = Math.atan2(dir.y, dir.x);
    return { x: dir.x * speed, y: dir.y * speed };
  }

  private _busy(top: Player) {
    return this.bombs.some((bomb) => bomb.holder === top || bomb.to === top);
  }

  /** 이 폭탄을 받을 수 있는 사람 가운데 가장 가까운 사람 */
  private _nearest(bomb: Bomb & Fuse) {
    const ring = this._ring();
    const block = ring.length < 3 ? 0.25 : bomb.heat === 'danger' ? 0.5 : 0.9;
    let best: Player | null = null;
    for (const top of ring) {
      if (this._busy(top) || (top === bomb.from && bomb.since < block)) continue;
      if (!best || dist(bomb.holder, top) < dist(bomb.holder, best)) best = top;
    }
    return best;
  }

  private _aim(bomb: Bomb & Fuse, dt: number) {
    bomb.aimT -= dt;
    const aim = bomb.aim;
    if (aim && bomb.aimT > 0 && aim.state === 'in' && !this._busy(aim)) return aim;
    bomb.aim = this._nearest(bomb);
    bomb.aimT = 0.4;
    return bomb.aim;
  }

  /** 붙어 있는 두 사람의 자리 */
  private _pose(dt: number) {
    for (const bomb of this.bombs) {
      const to = bomb.to;
      if (bomb.state !== 'pass' || !to) continue;
      const { holder, mid, progress: p } = bomb;
      if (!bomb.stuck && p >= SNAP) {
        if (!bomb.snapped) {
          // 뽁. 서로 반대쪽으로 튕긴다.
          bomb.snapped = true;
          holder.vx = mid.vx - mid.ux * 32;
          holder.vy = mid.vy - mid.uy * 32;
          to.vx = mid.vx + mid.ux * 32;
          to.vy = mid.vy + mid.uy * 32;
        }
        continue;
      }
      // 앞뒤로 붙으면 늘어나는 게 안 보인다. 붙은 채 빙글 돌아 옆으로 선다.
      mid.uy *= Math.exp(-dt * 14);
      mid.ux = (mid.ux < 0 ? -1 : 1) * Math.sqrt(1 - mid.uy ** 2);
      let d: number;
      if (p < PULL) d = mid.d + (CLING - mid.d) * (p / PULL);
      else if (p < SNAP) {
        d = CLING + (STRETCH - CLING) * tug((p - PULL) / (SNAP - PULL));
      } else d = STRETCH - ((STRETCH - CLING - 2) * (p - SNAP)) / (1 - SNAP);
      const room = Math.max(0, this.radius - BODY - d / 2);
      const m = Math.hypot(mid.x, mid.y);
      if (m > room) {
        mid.x *= room / m;
        mid.y *= room / m;
      }
      holder.x = mid.x - (mid.ux * d) / 2;
      holder.y = mid.y - (mid.uy * d) / 2;
      to.x = mid.x + (mid.ux * d) / 2;
      to.y = mid.y + (mid.uy * d) / 2;
    }
  }

  private _collide(dt: number) {
    const ring = this._ring();
    // 붙어 있는 두 사람은 밀리지 않는다.
    const glued = new Set<Player>();
    for (const bomb of this.bombs) {
      if (bomb.state === 'pass' && bomb.to && (bomb.stuck || !bomb.snapped)) glued.add(bomb.holder).add(bomb.to);
    }
    const push = ring.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      for (let j = i + 1; j < ring.length; j++) {
        const b = ring[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= BODY * 2 || (glued.has(a) && glued.has(b))) continue;
        if (d < 1e-6) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const over = BODY * 2 - d;
        const wa = glued.has(a) ? 0 : glued.has(b) ? 1 : 0.5;
        const wb = 1 - wa;
        a.x -= nx * over * wa;
        a.y -= ny * over * wa;
        b.x += nx * over * wb;
        b.y += ny * over * wb;
        const hit = Math.max(0, (a.vx - b.vx) * nx + (a.vy - b.vy) * ny);
        a.vx -= nx * hit * wa;
        a.vy -= ny * hit * wa;
        b.vx += nx * hit * wb;
        b.vy += ny * hit * wb;
        const squash = Math.min(1, over / 3 + hit / 60);
        push[i].x += nx * squash;
        push[i].y += ny * squash;
        push[j].x -= nx * squash;
        push[j].y -= ny * squash;
        if (hit < 25 || this.done) continue;
        const pair = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
        if (this._time - (this._bumped.get(pair) ?? -1) < 0.4) continue;
        this._bumped.set(pair, this._time);
        this.events.push({ type: 'bump', a, b, power: Math.min(1, hit / 80) });
      }
    }
    ring.forEach((top, i) => {
      this._inside(top);
      const { x, y } = push[i];
      const scale = 1 / Math.max(1, Math.hypot(x, y));
      const ease = 1 - Math.exp(-dt * (x || y ? 20 : 8));
      top.press.x += (x * scale - top.press.x) * ease;
      top.press.y += (y * scale - top.press.y) * ease;
    });
  }

  private _refill() {
    const ring = this._ring();
    const duel = ring.length === 2 && ring.every((top) => !top.dummy);
    if (duel && this.phase !== 'duel') {
      if (this._wait > 0) return;
      this.phase = 'duel';
      this.bombs.length = 0;
      this.events.push({ type: 'duel', tops: ring });
    }
    if (this._wait > 0 || this.bombs.length >= this._most()) return;
    const free = ring.filter((top) => !this._busy(top));
    if (!free.length) return;
    const bomb: Bomb & Fuse = {
      id: this._ids++,
      state: 'drop',
      holder: free[Math.floor(Math.random() * free.length)],
      to: null,
      progress: 0,
      length: this._most() > 1 ? DROP : DROP_LAST,
      stuck: false,
      heat: 'calm',
      glow: 0,
      passes: 0,
      burn: 0,
      safe: 0,
      fuse: 0,
      from: null,
      since: 0,
      aim: null,
      aimT: 0,
      mid: { x: 0, y: 0, vx: 0, vy: 0, ux: 1, uy: 0, d: 0 },
      snapped: false,
    };
    this.bombs.push(bomb);
    this._wait = RAIN;
    this.events.push({ type: 'drop', bomb });
  }

  /** 지금 함께 돌 수 있는 폭탄 수 */
  private _most() {
    const around = this._ring().length;
    return this.left < FEW || around < TWO ? 1 : around < THREE ? 2 : 3;
  }

  /** 불이 붙는 순간 길이를 정한다. 누가 들었는지는 보지 않는다 */
  private _light(bomb: Bomb & Fuse) {
    if (this.phase === 'duel') {
      bomb.safe = DUEL;
      bomb.fuse = bomb.safe + rand(0.8, 3);
      return;
    }
    const many = this._most() > 1;
    bomb.safe = many ? (this._blasts < 5 ? SAFE_FEW : SAFE_MANY) : safeTime(this._blasts);
    bomb.fuse = bomb.safe + dangerTime(0.8, 3);
  }

  private _advance(bomb: Bomb & Fuse, dt: number) {
    if (bomb.state === 'drop') {
      bomb.progress += dt / bomb.length;
      if (bomb.progress < 1) return;
      this._light(bomb);
      this.events.push({ type: 'land', bomb, top: bomb.holder });
      this._hold(bomb);
      return;
    }
    bomb.burn += dt;
    bomb.since += dt;
    const heat: Heat = bomb.burn >= bomb.safe ? 'danger' : bomb.burn >= bomb.safe * CALM ? 'hot' : 'calm';
    bomb.glow = Math.min(1, bomb.burn / bomb.safe);
    if (heat !== bomb.heat) {
      bomb.heat = heat;
      const oops = heat === 'danger' && bomb.holder.smug;
      if (oops) {
        bomb.holder.smug = false;
        bomb.progress = 0;
        bomb.length = 0.2;
      }
      this.events.push({ type: 'heat', bomb, heat, oops });
    }
    bomb.progress = Math.min(1, bomb.progress + dt / bomb.length);
    // 넘기는 중에는 손이 정해질 때까지 기다렸다가 터진다.
    if (bomb.state === 'pass') {
      if (bomb.progress >= 1) this._arrive(bomb);
    } else if (bomb.burn >= bomb.fuse) this._hush(bomb);
    else if (bomb.progress >= 1) {
      bomb.holder.smug = false;
      this._throw(bomb);
    }
  }

  private _hold(bomb: Bomb & Fuse) {
    bomb.state = 'hold';
    bomb.to = null;
    bomb.stuck = false;
    bomb.progress = 0;
    bomb.aim = null;
    const duel = this.phase === 'duel';
    // 판이 막바지로 갈수록 버티는 사람은 줄고 발은 빨라진다.
    const early = (this._ring().length - 1) / Math.max(1, this.tops.length - 1);
    const smug = bomb.heat !== 'danger' && (!duel || bomb.burn < 1) && Math.random() < 0.2 + 0.25 * early;
    bomb.holder.smug = smug;
    if (smug) {
      bomb.length = rand(1.1, 1.9);
      this.events.push({ type: 'smug', bomb, top: bomb.holder });
    } else {
      // 받고 어리둥절한 시간
      bomb.length = bomb.heat === 'calm' ? rand(0.25, 0.45) : bomb.heat === 'hot' ? rand(0.15, 0.25) : rand(0.08, 0.14);
    }
  }

  /** 받을 수 있는 사람과 부딪혔으면 달라붙는다 */
  private _throw(bomb: Bomb & Fuse) {
    const from = bomb.holder;
    const to = this._nearest(bomb);
    if (!to) return;
    const d = dist(from, to);
    if (d >= BODY * 2) return;
    bomb.state = 'pass';
    bomb.to = to;
    bomb.progress = 0;
    bomb.snapped = false;
    bomb.mid = {
      x: (from.x + to.x) / 2,
      y: (from.y + to.y) / 2,
      vx: (from.vx + to.vx) / 2,
      vy: (from.vy + to.vy) / 2,
      ux: d ? (to.x - from.x) / d : 1,
      uy: d ? (to.y - from.y) / d : 0,
      d,
    };
    bomb.stuck = bomb.heat === 'danger' && Math.random() < 0.12;
    bomb.length =
      this.phase === 'duel'
        ? 0.62 - 0.28 * Math.min(1, bomb.burn / DUEL)
        : bomb.heat === 'calm'
          ? 0.95
          : bomb.heat === 'hot'
            ? 0.65
            : 0.42;
    if (bomb.stuck) this.events.push({ type: 'stuck', bomb, top: from });
    // 둘뿐이면 늘 되돌리는 셈이라 back 으로 치지 않는다.
    else this.events.push({ type: 'pass', bomb, from, to, back: this._ring().length > 2 && to === bomb.from });
  }

  private _arrive(bomb: Bomb & Fuse) {
    // 가운데점이 흐르던 것은 _pose 에서 끝났다.
    if (!bomb.stuck && bomb.to) {
      bomb.from = bomb.holder;
      bomb.since = 0;
      bomb.holder = bomb.to;
      bomb.to = null;
      bomb.passes++;
      this.events.push({ type: 'catch', bomb, top: bomb.holder });
    }
    if (bomb.burn >= bomb.fuse) this._hush(bomb);
    else this._hold(bomb);
  }

  private _hush(bomb: Bomb & Fuse) {
    this._doomed = bomb;
    this.frozen = HUSH;
    this.events.push({ type: 'hush', bomb, top: bomb.holder });
  }

  private _boom() {
    const bomb = this._doomed;
    if (!bomb) return;
    this._doomed = null;
    const top = bomb.holder;
    const rank = top.dummy ? 0 : this.alive;
    top.state = 'out';
    top.smug = false;
    top.vx = top.vy = top.fear = top.press.x = top.press.y = 0;
    this.bombs.splice(this.bombs.indexOf(bomb), 1);
    // 가까이 있던 사람은 바깥으로 날아간다.
    for (const other of this._ring()) {
      const d = dist(top, other) || 1;
      if (d >= BLAST) continue;
      const v = 130 * (1 - d / BLAST);
      other.vx = ((other.x - top.x) / d) * v;
      other.vy = ((other.y - top.y) / d) * v;
      other.flung = 0.35;
    }
    // 연달아 터지지 않게 다른 폭탄은 조금 더 간다.
    for (const other of this.bombs) if (other.state !== 'drop') other.fuse = Math.max(other.fuse, other.burn + 1.2);
    const duel = this.phase === 'duel';
    this.events.push({ type: 'boom', bomb, top, smoke: duel });
    this._loser = { top, by: bomb.from, rank };
    this._wait = Math.max(this._wait, REST);
    if (duel) this.smoke = SMOKE;
    else this._out();
  }

  private _out() {
    if (!this._loser) return;
    this.events.push({ type: 'out', ...this._loser });
    this._loser = null;
    if (this.left > 0) {
      this._narrow();
      return;
    }
    this.bombs.length = 0;
    for (const top of this.tops) top.smug = false;
    this._end = END;
  }

  /** 남은 인원에 맞춰 판을 좁힌다 */
  private _narrow() {
    const to = sizeOf(this._ring().length);
    if (to >= (this.rim?.to ?? this.radius)) return;
    if (this.rim) {
      this.rim.to = to;
      return;
    }
    this.rim = { to, wait: WARN };
    this._shrinking = SHRINK;
    this.events.push({ type: 'shrink', from: this.radius, to });
  }

  private _finish() {
    this._end = 0;
    this.done = true;
    this.events.push({ type: 'done' });
  }
}
