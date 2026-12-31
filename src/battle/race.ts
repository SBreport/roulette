// 경주의 규칙과 물리. 화면·소리를 모르므로 node 에서 그대로 수백 판 돌려 검사할 수 있다(scripts/check-race.mjs).
// 거리 단위는 그림 한 칸, 시간은 초. x 는 달리는 쪽, y 는 화면 안쪽에서 앞쪽, z 는 높이.
//
// 승자를 미리 뽑지 않는다. 누구에게 무슨 일이 터지는지는 매번 무작위이고, 번호·이름은 보지 않는다.
// 다만 뒤처질수록 조금 빨라지고 탈것이 잘 온다. 조건이 모두 같으므로 공평하고, 끝까지 뒤집힐 수 있다.

import { type ArtId, type ClashMove, RaceShow, type ShotKind, STUNTS, type StirId } from './raceShow';
import {
  type Act,
  drawHurl,
  drawScene,
  type Effect,
  MOODS,
  type Mood,
  pick,
  rand,
  remember,
  type Scene,
  type Way,
  type World,
} from './raceWild';

export type RaceEntry = { name: string; hue: number };
export type Mount = 'dino' | 'train' | 'prop' | 'held' | 'lifted' | 'back' | 'ball';

/** 앞에서 끌다 지치는 도망, 사이에서 노리는 선행, 뒤에서 힘을 아끼는 추입 */
export type Style = 'front' | 'stalk' | 'close';

export type Runner = {
  id: number; // 참가자는 명단 순번, 방해꾼은 음수
  number: number; // 출발선 번호
  name: string;
  hue: number;
  dummy: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 맞아서 밀려나는 속도. 달리는 속도에 얹혔다가 금세 잦아든다 */
  kx: number;
  ky: number;
  /** 날려 보낸 사람. 날아가는 동안 chain 명까지 볼링 핀처럼 쳐 낸다 */
  hitBy: Runner | null;
  chain: number;
  /** 옆사람에게 눌린 정도 0~1. x 는 앞뒤로, y 는 위아래로 납작해진다 */
  press: { x: number; y: number };
  /** out 은 결승선을 지난 것. 탈락은 없다. */
  state: 'run' | 'air' | 'roll' | 'down' | 'flat' | 'shock' | 'ride' | 'out';
  left: number; // 지금 상태가 끝날 때까지
  ride: Mount | null;
  immune: number; // 일어난 직후에는 잠깐 봐준다
  boost: number;
  /** 앞사람 바로 뒤에서 바람을 피한 정도. 0 에서 1. 빨라지는 대신 붙잡기 좋은 거리다 */
  draft: number;
  act: { kind: 'punch' | 'cock' | 'smash' | 'shove' | 'grab' | 'lift'; left: number } | null;
  pace: number;
  aimY: number;
  aimLeft: number;
  spin: number;
  /** 몸이나 정신이 이상해진 상태. 그동안은 다른 일을 겪지 않는다. */
  mood: { kind: Mood; left: number; speed: number; thing?: string; total?: number } | null;
  style: Style;
  fuel: number; // 남은 힘 0~1. 마지막 직선의 속도가 된다
  spurt: number; // 스퍼트가 남은 시간
  spurtAt: number; // 결승선까지 이만큼 남으면 스퍼트한다
  tired: number; // 다 쏟아부은 뒤 숨이 찬 시간
  spent: boolean; // 승부수는 한 번뿐이다
  aura: boolean; // 큰 승부수를 숨기고 있다
  next: Effect | null; // 지금 겪는 일이 끝나면 이어질 일
};

/** 사건에 나오는 물건 하나 */
export type Prop = {
  thing: string;
  way: Way;
  effect: Effect;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  warn: number;
  life: number;
  target: Runner | null;
  step: 'come' | 'ride' | 'stay' | 'leave';
  hit: Set<Runner>;
  reach?: number; // 큰 물건은 멀리까지 닿는다
};

/** 언덕 한두 개가 솟은 자리. seen 은 앞에 온 사람이 피해 가기로 했는지 */
type Rough = {
  x: number;
  gap: number;
  bumps: { x: number; y: number; w: number; d: number; h: number }[];
  seen: Map<Runner, boolean>;
  told: boolean;
};

export type RaceEvent =
  | { type: 'say'; text: string; level: 0 | 1 | 2 | 3; top?: Runner; by?: Runner; thing?: string }
  | { type: 'note'; text: string; top?: Runner; by?: Runner; minor?: boolean }
  /** 한꺼번에 변신한 사람들 */
  | { type: 'stunt'; tops: Runner[] }
  | { type: 'goof' | 'spurt' | 'glare' | 'draw' | 'cut'; top: Runner }
  | { type: 'title'; id: ArtId | 'blade'; top: Runner; title: string; name: string }
  | { type: 'surge'; top: Runner; kind: Mood }
  | { type: 'plow'; top: Runner; by: Runner; ahead: boolean }
  /** 몸과 몸이 부딪힘. power 1 은 툭, 2 는 퍽 */
  | { type: 'bump'; top: Runner; by: Runner; power: 1 | 2 }
  /** 스쳐서 팅 하고 튕김 */
  | { type: 'tap'; top: Runner; by: Runner | null }
  | { type: 'art'; id: ArtId; step: 'chant' | 'cast' | 'fail'; top: Runner }
  | { type: 'stir'; id: StirId; end?: string; x: number; y: number }
  /** 칼을 뽑기 직전의 정적. 어디까지 벨지 화면에 담는다 */
  | { type: 'aim'; top: Runner; from: number; to: number }
  | { type: 'slash'; top: Runner; from: number; to: number; hit: Runner[] }
  /** 때린 충격이 둘레로 번짐. far 는 0~1 */
  | { type: 'shock'; x: number; y: number; power: 1 | 2; hit: { top: Runner; far: number }[] }
  | { type: 'rough'; top: Runner }
  | { type: 'tunnel'; step: 'come' | 'dark' | 'out' }
  | { type: 'shot'; kind: ShotKind; top: Runner; by: Runner }
  | { type: 'special'; id: string; top: Runner }
  | { type: 'splash' | 'bang'; x: number; y: number }
  | { type: 'scuffle'; kind: string; top: Runner; by: Runner }
  | { type: 'count'; n: number }
  | { type: 'stomp' | 'crash' | 'bonk' | 'steal'; top: Runner; by: Runner }
  | { type: 'trip' | 'zap' | 'charged' | 'thrown'; top: Runner }
  | { type: 'cloud'; top: Runner }
  | { type: 'hill' | 'mines' | 'stretch' | 'brink' | 'goal' | 'done' }
  | { type: 'bog'; top: Runner }
  | { type: 'half'; top: Runner; by?: Runner } // by 는 바로 뒤에 붙은 사람
  | { type: 'clash'; step: 'go' | 'hit' | 'miss'; move: ClashMove; top: Runner; by: Runner }
  | { type: 'blast'; x: number; y: number; tops: Runner[] }
  | { type: 'call' | 'mount'; kind: 'dino' | 'train'; top: Runner }
  | { type: 'planet'; x: number; y: number }
  | { type: 'impact'; x: number; y: number; tops: Runner[] }
  | { type: 'scene'; scene: Scene; top?: Runner; by?: Runner }
  | { type: 'struck'; top: Runner; effect: Effect; thing?: string; cause?: Way | 'giant' | 'near' | 'slip' | 'moved' }
  | { type: 'board'; way: 'ride' | 'snatch'; thing: string; top: Runner; effect: Effect }
  | { type: 'thud'; x: number; y: number }
  | { type: 'tread'; top: Runner; by: Runner }
  | { type: 'pile'; top: Runner }
  | { type: 'lead'; top: Runner; prev: Runner; level: 1 | 2 | 3 }
  | { type: 'out'; top: Runner; rank: number };

export const LENGTH = 5000;
export const TUNNEL = 330; // 터널 길이
export const DARK = 3.1; // 터널 안에서 캄캄한 시간
export const DEPTH = 128; // 길의 앞뒤 폭
const ROUGH_LONG = 290; // 언덕 한두 개가 솟은 자리의 길이
/** 한 사람이 차지하는 자리의 반지름. 이보다 가까우면 서로 민다 */
const BODY = { x: 32, y: 22 };
const BASE = 104;
export const COUNT_TIME = 3.2;
const STRETCH = 1000; // 결승선까지 이만큼 남으면 마지막 직선(100m)
const CALM = 1180; // 여기부터는 마지막 직선을 위해 새 사건을 벌이지 않는다
const GRAVITY = 420;
export const PLANET_WARN = 1.7;
const PLANET_RADIUS = 44;
const TRAIN_LENGTH = 92;
/** 앞으로 가게 해 주는 일 */
const HELPS: Effect[] = ['rush', 'fore', 'first', 'giant', 'ghost', 'float', 'freeze', 'spin'];

type Hill = { x: number; w: number; h: number; age: number };
type Mine = { x: number; y: number; age: number };
type Cloud = { top: Runner; warn: number };
type Dino = { x: number; y: number; target: Runner; step: 'come' | 'ride' | 'leave'; left: number };
type Train = { x: number; y: number; target: Runner; warn: number; step: 'come' | 'ride' | 'leave'; left: number };
type Planet = { x: number; y: number; warn: number };

function shuffled<T>(list: T[]): T[] {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class RaceSim {
  tops: Runner[] = [];
  events: RaceEvent[] = [];
  running = false;
  done = false;
  /** 출발한 뒤 흐른 시간. 세는 동안은 음수 */
  time = -COUNT_TIME;
  hills: Hill[] = [];
  tunnel: { x: number; step: 'come' | 'shut' | 'dark' | 'out' } | null = null;
  private _tunnelAt = Math.random() < 0.4 ? rand(1300, 2300) : 0;
  /** 판마다 아무 데나 솟아 있는 언덕. 한쪽에 평평한 길(gap)이 있다 */
  rough: Rough[] = [];
  mines: Mine[] = [];
  clouds: Cloud[] = [];
  dinos: Dino[] = [];
  train: Train | null = null;
  planet: Planet | null = null;
  props: Prop[] = [];
  world: { rule: World; left: number } | null = null;
  hole: { x: number; y: number } | null = null;
  /** 결승선. 가끔 스스로 움직인다. */
  goal = LENGTH;
  craters: { x: number; y: number }[] = [];
  /** 길에 생긴 늪. 한 사람은 한 번만 빠진다 */
  bogs: { x: number; y: number; age: number; hit: Set<Runner> }[] = [];
  /** 결승선 앞에서 당첨을 가르는 두 사람. 이 동안은 느려진다. */
  duel: [Runner, Runner] | null = null;
  leader: Runner | null = null;
  slow = 1;
  /** 선수가 스스로 벌이는 일 */
  show = new RaceShow(this);

  private _first = 1;
  private _last = 1;
  private _finished = 0;
  private _order: Runner[] = [];
  private _stop = 0;
  private _stopCool = 0;
  private _bumped = new Map<Runner, number>(); // 마지막으로 치인 시각
  private _tapped = new Map<Runner, number>();
  private _tumbles: number[] = [];
  private _slowLeft = 0;
  private _chaser: { top: Runner; for: number } | null = null;
  private _bigLeads = 0;
  private _stretched = false;
  private _halved = false;
  private _brinked = false;
  private _goalTo = LENGTH;
  private _goalMoved = false;
  private _spared = new Set<Runner>();
  private _worlds = 0;
  private _restLeft = 3;
  private _bag: (() => boolean)[] = [];
  private _bagAct: Act = 1;

  constructor(entries: RaceEntry[], dummies: number) {
    const people = entries.map((entry, id) => ({ id, name: entry.name, hue: entry.hue, dummy: false }));
    const blanks = Array.from({ length: dummies }, (_, i) => ({ id: -1 - i, name: '꽝', hue: 0, dummy: true }));
    const all = shuffled([...people, ...blanks]);
    // 얼굴이 가리지 않게 두 줄로 엇갈려 선다.
    this.tops = all.map((who, i) => ({
      ...who,
      number: i + 1,
      x: i % 2 ? -20 : 0,
      y: all.length === 1 ? DEPTH / 2 : 4 + (i / (all.length - 1)) * (DEPTH - 8),
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      kx: 0,
      ky: 0,
      hitBy: null,
      chain: 0,
      press: { x: 0, y: 0 },
      state: 'run',
      left: 0,
      ride: null,
      immune: 0,
      boost: 0,
      draft: 0,
      act: null,
      pace: 0,
      aimY: DEPTH * rand(0.25, 0.75),
      aimLeft: rand(1, 3),
      spin: 0,
      mood: null,
      next: null,
      ...this._temper(),
    }));
    this._layRough();
    this._sort();
  }

  // 주법과 남은 힘은 판마다 새로 뽑는다. 앞에서 끄는 사람일수록 막판에 힘이 적다.
  private _temper() {
    const style = pick<Style>(['front', 'stalk', 'stalk', 'close', 'close']);
    const fuel = style === 'front' ? rand(0.2, 0.7) : style === 'stalk' ? rand(0.35, 0.8) : rand(0.45, 1);
    return { style, fuel, spurt: 0, spurtAt: rand(180, 850), tired: 0, spent: false, aura: false };
  }

  /** 앞선 순서. 방해꾼은 빠진다. */
  get order() {
    return this._order;
  }

  get finished() {
    return this._finished;
  }

  /** 1등이 얼마나 갔나 0~1 */
  get progress() {
    return Math.max(0, Math.min(1, (this._order[0]?.x ?? 0) / this.goal));
  }

  /** 당첨과 탈락을 가르는 자리에 있는 사람 */
  get edge(): Runner | undefined {
    const rank = this._first > 1 ? this._first - 1 : this._last;
    return this._order[Math.max(this._finished, Math.min(this._order.length, rank) - 1)];
  }

  // 이 등수가 선을 넘으면 당첨이 갈린다. 하나만 남으면 저절로 정해지므로 그 앞사람까지다.
  private get _decider() {
    return this._first > 1 ? this._first - 1 : Math.min(this._last, Math.max(1, this._order.length - 1));
  }

  /** 이 자리부터 뒤가 맨 뒤 무리. 서로 싸우지 않고 앞으로 치고 나갈 궁리만 한다. */
  get rearLine() {
    const count = this._order.length - this._finished;
    return count > 3 ? this._order[this._finished + Math.ceil((count * 2) / 3)].x : -Infinity;
  }

  /** 당첨을 가를 사람이 결승선까지 남긴 거리 */
  get left() {
    return this.goal - (this._order[Math.max(this._finished, this._decider - 1)]?.x ?? 0);
  }

  /** 몸싸움은 내내, 환경은 중반, 어이없는 일은 후반. 마지막 직선은 raceShow.ts 가 맡는다 */
  get act(): Act {
    const gone = this._order[this._finished]?.x ?? 0;
    return gone < this.goal * 0.3 ? 1 : gone < this.goal * 0.56 ? 2 : 3;
  }

  /** 잠깐 완전히 멈춘다. */
  halt(time: number) {
    this._stop = time;
  }

  /** by 가 top 을 친다. 센 것만 순간 멈추고, 잇달아 멈추면 끊겨 보이므로 사이를 둔다. */
  bump(top: Runner, by: Runner, power: 1 | 2) {
    this.events.push({ type: 'bump', top, by, power });
    if (power < 2 || this._stopCool > 0 || this.duel) return;
    this._stopCool = 0.7;
    this.halt(0.1);
    this.shock(top, by, power);
  }

  /** 때린 자리에서 충격이 번진다. 둘레가 팡팡 튕겨 나가 때린 사람과 맞은 사람만 남는다. */
  shock(top: Runner, by: Runner, power: 1 | 2) {
    const x = (top.x + by.x) / 2;
    const y = (top.y + by.y) / 2;
    const reach = power > 1 ? 100 : 58;
    const hit: { top: Runner; far: number }[] = [];
    for (const one of this.tops) {
      if (one === top || one === by || one.state !== 'run' || this._mighty(one) || this.show.tangled(one)) continue;
      const dx = one.x - x;
      const dy = one.y - y;
      const far = Math.hypot(dx / reach, dy / (reach * 0.6));
      if (far >= 1) continue;
      const long = Math.hypot(dx, dy) || 1;
      const force = (1 - far * 0.6) * (power > 1 ? 200 : 110);
      this._nudge(one, (dx / long) * force * 0.7, (dy / long) * force);
      hit.push({ top: one, far });
      if (power < 2 || this._stretched || !this.isOpen(one) || Math.random() > 0.07) continue;
      this.fall(one, 'down', rand(0.35, 0.6));
      this._tumbled(one);
    }
    this.events.push({ type: 'shock', x, y, power, hit });
  }

  /** 맞은 쪽으로 밀려난다. 날아가지는 않고 달리면서 미끄러진다. */
  knock(top: Runner, kx: number, ky: number) {
    top.kx = kx;
    top.ky = ky;
    top.aimY = Math.max(4, Math.min(DEPTH - 4, top.y + ky / 5));
    top.aimLeft = rand(0.6, 1.2);
  }

  /** 세게 맞아 낮게 날아간다. 가는 길에 있는 사람도 쳐 낸다. */
  strike(top: Runner, by: Runner, vx: number, vy: number, vz: number) {
    this.fling(top, vx, vy, vz);
    top.hitBy = by;
    top.chain = 3;
    this.shock(top, by, 2);
  }

  /** 잠깐 느려진다. */
  linger(time: number) {
    this._slowLeft = time;
  }

  get stretch() {
    return this._stretched;
  }

  /** 앞 above 명을 뺀 last 위까지가 당첨이다. last 위가 가려지면 끝난다. */
  start(above: number, last: number) {
    this.running = true;
    this._first = above + 1;
    this._last = last;
  }

  /** 땅의 높이. y 를 주면 올록볼록한 것까지 잰다. */
  ground(x: number, y?: number) {
    let height = y === undefined ? 0 : this._mound(x, y);
    for (const hill of this.hills) {
      const far = Math.abs(x - hill.x) / hill.w;
      if (far < 1) height += hill.h * Math.min(1, hill.age / 0.5) * Math.cos((far * Math.PI) / 2) ** 2;
    }
    return height;
  }

  private _mound(x: number, y: number) {
    let height = 0;
    for (const patch of this.rough) {
      if (x < patch.x || x > patch.x + ROUGH_LONG) continue;
      for (const bump of patch.bumps) {
        const far = Math.hypot((x - bump.x) / bump.w, (y - bump.y) / bump.d);
        if (far < 1) height = Math.max(height, bump.h * Math.cos((far * Math.PI) / 2) ** 2);
      }
    }
    return height;
  }

  // 앞에서 달리는 사람은 못 보고 밟고, 뒤에서는 앞사람이 걸리는 것을 보고 평평한 줄로 돌아간다.
  private _dodges(top: Runner) {
    const patch = this.rough.find((one) => top.x > one.x - 190 && top.x < one.x + ROUGH_LONG);
    if (!patch) return false;
    if (!patch.seen.has(top)) {
      const rank = this._order.indexOf(top);
      const back = rank < 0 ? 0.5 : rank / Math.max(1, this._order.length - 1);
      patch.seen.set(top, Math.random() < 0.05 + back * 0.85);
    }
    if (!patch.seen.get(top)) return false;
    top.aimY = Math.max(4, Math.min(DEPTH - 4, patch.gap + ((top.number % 5) - 2) * 6));
    top.aimLeft = Math.max(top.aimLeft, 0.2);
    return true;
  }

  // 어디에 솟아 있을지는 판마다 다르다. 한 화면에 한두 개만 보이게 띄우고, 마지막 승부 자리에는 두지 않는다.
  private _layRough() {
    const count = 3 + Math.floor(Math.random() * 2);
    const room = (LENGTH - 1700 - 650) / count;
    for (let i = 0; i < count; i++) {
      const x = 650 + room * i + rand(0, room - 560);
      const low = Math.random() < 0.5;
      const across = (from: number, to: number) => (low ? DEPTH - rand(from, to) : rand(from, to));
      const hill = (at: number, y: number) => ({ x: x + at, y, w: rand(58, 72), d: rand(27, 32), h: rand(28, 36) });
      const bumps = [hill(75, across(66, 98))];
      if (Math.random() < 0.55) bumps.push(hill(rand(195, 215), across(58, 104)));
      this.rough.push({ x, gap: across(14, 20), bumps, seen: new Map(), told: false });
    }
  }

  // 터널: 다 같이 들어가 캄캄한 데서 뒤엉키다가, 웃음소리에 놀라 한 줄로 쏟아져 나온다. 나오는 순서는 조금씩 뒤섞인다.
  private _stepTunnel() {
    const { tunnel } = this;
    const front = this._order[0]?.x ?? 0;
    if (!tunnel) {
      if (!this._tunnelAt || front < this._tunnelAt) return;
      if (front > 2600) this._tunnelAt = 0;
      if (!this._tunnelAt || this.busy || this.tops.some((top) => top.state === 'ride')) return;
      this._tunnelAt = 0;
      const x = front + 330;
      this.rough = this.rough.filter((one) => one.x + ROUGH_LONG < x - 40 || one.x > x + TUNNEL + 240);
      this.tunnel = { x, step: 'come' };
      this.events.push({ type: 'tunnel', step: 'come' });
    } else if (tunnel.step === 'come' && front > tunnel.x + 235) {
      tunnel.step = 'shut';
      this.halt(0.35);
      this.events.push({ type: 'tunnel', step: 'dark' });
    } else if (tunnel.step === 'shut') {
      // 화면이 캄캄한 사이에 줄을 세운다.
      this.show.untie();
      const all = this.racing();
      const place = new Map(
        all.map((top) => [top, all.filter((one) => one.x > top.x).length + rand(0, 3 + all.length * 0.5)])
      );
      const gap = Math.min(20, (TUNNEL - 30) / all.length);
      all
        .sort((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0))
        .forEach((top, i) =>
          Object.assign(top, {
            x: tunnel.x + TUNNEL - 12 - i * gap,
            y: DEPTH / 2 + (i % 2 ? 11 : -11),
            aimY: rand(10, DEPTH - 10),
            state: 'run',
            ride: null,
            mood: null,
            act: null,
            next: null,
            z: 0,
            vx: 150,
            vy: 0,
            kx: 0,
            ky: 0,
            boost: 1.1,
            immune: 1.4,
          })
        );
      tunnel.step = 'dark';
      this.halt(DARK - 0.35);
    } else if (tunnel.step === 'dark') {
      tunnel.step = 'out';
      this.events.push({ type: 'tunnel', step: 'out' });
    }
  }

  step(realDt: number) {
    if (!this.running) return;
    if (this._stop > 0) {
      this._stop -= realDt;
      return;
    }
    this._slowLeft -= realDt;
    this._stopCool -= realDt;
    // 마지막 직선이라고 느려지지 않는다. 나란히 골에 닿는 마지막 몇 걸음만 짧게 늘어진다.
    const calm = this.planet && this.planet.warn < 0.35 ? 0.5 : 1;
    const pace = this.duel ? 0.45 : this._slowLeft > 0 ? 0.35 : calm;
    this.slow += (pace - this.slow) * Math.min(1, realDt * (pace < this.slow ? 14 : 5));
    const dt = realDt * this.slow;

    const before = Math.ceil(-this.time);
    this.time += dt;
    if (this.time < 0) {
      const n = Math.ceil(-this.time);
      if (n < before && n <= 3) this.events.push({ type: 'count', n });
      return;
    }
    if (before === 1) this.events.push({ type: 'count', n: 0 });

    if (!this.done) this._direct(dt);
    if (!this.done) this._stepTunnel();
    this._stepWorld(dt);
    this._stepThings(dt);
    this._stepProps(dt);
    this.show.step(dt);
    this.tops.forEach((top) => this._move(top, dt));
    this._shove(dt);
    this._jostle(dt);
    this._plow();
    this._bowl();
    this._sort();
    if (this.done) return;
    // 당첨이 갈리기 한 걸음 앞에서 숨을 멈춘다. 멈출 뿐이라 결과는 그대로다.
    if (!this._brinked && this._finished < this._decider && this.left < 5) {
      this._brinked = true;
      this.halt(0.35);
      this.events.push({ type: 'brink' });
      return;
    }
    this._finish();
    if (this.done) return;
    this._watchLead(dt);
    this._watchDuel();
  }

  // ---------------------------------------------------------------- 달리기

  private _move(top: Runner, dt: number) {
    top.immune -= dt;
    top.boost -= dt;
    if (top.act && (top.act.left -= dt) <= 0) top.act = null;
    if (top.state === 'ride') return;
    if (top.state === 'out') {
      top.vx += (60 - top.vx) * dt * 1.5;
      top.x = Math.min(this.goal + 130 + (top.number % 5) * 14, top.x + top.vx * dt);
      if (top.x >= this.goal + 130) top.vx = 0;
      top.vz -= GRAVITY * dt;
      top.z = Math.max(0, top.z + top.vz * dt);
      return;
    }
    if (top.state === 'air') {
      top.vz -= GRAVITY * (this.world?.rule.gravity ?? 1) * dt;
      top.x += top.vx * dt;
      top.y += top.vy * dt;
      if (top.y < 0 || top.y > DEPTH) top.vy = this._rebound(top, top.vy);
      top.z += top.vz * dt;
      top.spin += dt * 14 * Math.sign(top.vx || 1);
      if (top.vz < 0 && top.z <= this.ground(top.x, top.y)) this._land(top);
      return;
    }
    const floor = this.ground(top.x, top.y);
    top.z = floor;
    top.left -= dt;
    if (top.kx || top.ky) {
      top.x += top.kx * dt;
      top.y += top.ky * dt;
      if (top.y < 0 || top.y > DEPTH) top.ky = this._rebound(top, top.ky);
      const fade = Math.exp(-5 * dt);
      top.kx = Math.abs(top.kx) < 3 ? 0 : top.kx * fade;
      top.ky = Math.abs(top.ky) < 3 ? 0 : top.ky * fade;
    }
    if (top.state === 'roll') {
      top.spin += dt * 16;
      top.x += top.vx * dt;
      if (top.left <= 0) this.fall(top, 'down', rand(0.3, 0.6));
      return;
    }
    if (top.state !== 'run') {
      top.vx *= Math.exp(-6 * dt);
      top.x += top.vx * dt;
      if (top.left <= 0) {
        top.state = 'run';
        top.immune = 1.5;
        top.spin = 0;
        top.hitBy = null;
        this._follow(top);
      }
      return;
    }

    const { mood } = top;
    if (mood) {
      mood.left -= dt;
      if (mood.kind === 'float')
        top.z = floor + 30 * Math.min(1, mood.left / 0.5, (MOODS.float.time - mood.left) / 0.5);
      if (mood.left <= 0) {
        top.mood = null;
        if (mood.kind in STUNTS) {
          // 제 몸으로 돌아오면 숨이 차다. 여기서 다시 따라잡힐 수 있다.
          top.tired = rand(1.1, 1.7);
        }
        this._follow(top);
        return;
      }
    }
    // 컨디션은 쉬지 않고 오르내린다.
    top.pace += -top.pace * 0.5 * dt + (Math.random() - 0.5) * Math.sqrt(dt) * 0.22;
    top.aimLeft -= dt;
    if (top.aimLeft <= 0) {
      top.aimLeft = rand(0.8, 2.4);
      top.aimY = rand(4, DEPTH - 4);
      // 앞사람이 가까우면 그 뒤로 붙어 바람을 피하려 한다.
      const lead = this._stretched ? undefined : pick(this.tops.filter((one) => this._shelters(one, top, 130, 60)));
      if (lead && Math.random() < 0.5) top.aimY = lead.y;
    }
    // 슬립스트림: 앞사람 바로 뒤에서는 빨라진다. 마지막 직선에서는 남은 힘으로만 겨룬다.
    const dodging = !mood && this._dodges(top);
    const calm = !this._stretched && this.tops.some((one) => this._shelters(one, top, 60, 7));
    top.draft = Math.max(0, Math.min(1, top.draft + (calm ? dt / 0.8 : -dt / 0.3)));
    // 뒤처진 사람은 이를 악물고 조금 더 빨리 뛴다. 훌쩍 치고 올라오는 것은 맞고 열받은 사람뿐이다(raceShow.ts 의 _stepSurge).
    const lag = Math.max(0, (this._order[this._finished]?.x ?? 0) - top.x);
    const behind = Math.min(0.17, lag / 1500);
    // 치고 올라오는 힘은 정한 자리까지만 가도록 따로 더한다.
    const dash = mood && (mood.kind === 'angry' || mood.kind in STUNTS) ? (mood.speed - 1) * BASE : 0;
    const slope = (this.ground(top.x + 6, top.y) - floor) / 6;
    const mound = this._mighty(top) ? 0 : this._mound(top.x, top.y);
    const patch = mound > 1.5 ? this.rough.find((one) => top.x > one.x && top.x < one.x + ROUGH_LONG) : undefined;
    if (patch && !patch.told && top === this._order[this._finished]) {
      patch.told = true;
      this.events.push({ type: 'rough', top });
    }
    // 컨디션·뒤처짐·바람막이가 겹쳐도 까닭 없이 훅 치고 나가지는 않게 한다.
    const pace = Math.max(-0.25, Math.min(0.25, top.pace)) * (this._stretched ? 0.5 : 1);
    const legs = Math.min(1.28, (1 + pace + behind) * (1 + 0.22 * top.draft));
    const speed =
      BASE *
        legs *
        this.show.effort(top) *
        (top.boost > 0 ? (this._stretched ? 1.35 : 1.6) : 1) *
        (mound > 1.5 && slope > 0 ? 0.55 : 1) *
        (mood && !dash ? mood.speed : 1) *
        Math.max(0.55, Math.min(1.5, 1 - slope * 0.7)) +
      (mood?.speed === 0 ? 0 : (this.world?.rule.wind ?? 0)) +
      dash;
    top.vx += (speed - top.vx) * Math.min(1, dt * 3.5);
    const sway = mood?.kind === 'dizzy' ? 90 : dodging ? 80 : 26;
    if (mood?.kind === 'dizzy' && Math.random() < dt * 5) top.aimY = rand(0, DEPTH);
    top.vy +=
      (Math.max(-sway, Math.min(sway, mood?.speed === 0 ? 0 : top.aimY - top.y)) - top.vy) * Math.min(1, dt * 4);
    const from = top.x;
    top.x += top.vx * dt;
    top.y = Math.max(0, Math.min(DEPTH, top.y + top.vy * dt));
    // 언덕 꼭대기에서 발이 걸리면 데굴데굴 굴러 내려간다. 구르는 쪽이 더 빠르다.
    const crest = this.hills.find((hill) => from < hill.x && top.x >= hill.x);
    // 언덕에서는 가끔 발이 걸린다.
    if (mound > 1.5 && this.isOpen(top) && Math.random() < dt * (patch?.seen.get(top) ? 0.08 : 0.28)) {
      this.fall(top, 'down', rand(0.35, 0.6));
      this.events.push({ type: 'trip', top });
      return;
    }
    if (crest && top.immune <= 0 && Math.random() < 0.15) {
      top.state = 'roll';
      top.left = rand(0.8, 1.3);
      top.vx = rand(150, 210);
      this.events.push({ type: 'trip', top });
    }
  }

  private _shelters(one: Runner, top: Runner, far: number, wide: number) {
    const dx = one.x - top.x;
    return one.state === 'run' && dx > 10 && dx < far && Math.abs(one.y - top.y) < wide;
  }

  // 몸은 단단해서 서로 자리를 비켜야 한다. 붙은 만큼 밀리고, 못 비키면 눌린다.
  // 싸우는 둘과 넘어진 사람은 밀리지 않으므로 다른 사람이 돌아간다.
  private _shove(dt: number) {
    const list = this.tops.filter((top) => ['run', 'down', 'flat', 'shock'].includes(top.state) && top.z < 60);
    const squeezed = new Map(list.map((top) => [top, { x: 0, y: 0 }]));
    const fixed = new Set(list.filter((top) => top.state !== 'run' || this.show.tangled(top) || this._mighty(top)));
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (fixed.has(a) && fixed.has(b)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const far = Math.abs(dx) / BODY.x;
        if (far >= 1) continue;
        // 옆으로 이만큼 더 벌어져야 몸이 닿지 않는다.
        const need = BODY.y * Math.sqrt(1 - far * far) - Math.abs(dy);
        if (need <= 0) continue;
        const way = Math.sign(dy || a.number - b.number);
        // 길 끝에 몰리면 안쪽 사람이 대신 비킨다.
        const stuck = (top: Runner, to: number) => fixed.has(top) || (to < 0 ? top.y <= 0 : top.y >= DEPTH);
        const [holdA, holdB] = [stuck(a, -way), stuck(b, way)];
        const move = need * Math.min(1, dt * 13);
        const push = Math.sign(dx) * need * dt * 1.6;
        for (const [one, sign, hold, other] of [
          [a, -1, holdA, holdB],
          [b, 1, holdB, holdA],
        ] as const) {
          const press = squeezed.get(one) as { x: number; y: number };
          const deep = need / BODY.y;
          press.x += deep * far;
          press.y += deep * (1 - far);
          if (hold) continue;
          one.y = Math.max(0, Math.min(DEPTH, one.y + sign * way * move * (other ? 1 : 0.5)));
          one.x += sign * push;
        }
        this._tread(a, b, far, dy);
      }
    }
    for (const top of this.tops) {
      const now = squeezed.get(top) ?? { x: 0, y: 0 };
      const ease = Math.min(1, dt * 12);
      top.press.x += (Math.min(1, now.x * 2.2) - top.press.x) * ease;
      top.press.y += (Math.min(1, now.y * 2.2) - top.press.y) * ease;
    }
  }

  // 넘어진 사람을 미처 못 피하면 밟는다. 밟힌 사람은 납작해진다.
  private _tread(a: Runner, b: Runner, far: number, dy: number) {
    const [top, by] = a.state === 'run' ? [b, a] : [a, b];
    if (top.state === 'run' || by.state !== 'run' || far > 0.35 || Math.abs(dy) > 10) return;
    if (this.time - (this._bumped.get(top) ?? -9) < 0.5) return;
    this._bumped.set(top, this.time);
    this.events.push({ type: 'tread', top, by });
  }

  /** 변신했거나 필살기를 쓰는 중이라 길을 막아도 밀고 나가는 사람 */
  private _mighty(top: Runner) {
    return top.mood !== null && (top.mood.kind in STUNTS || top.mood.kind === 'art');
  }

  /** 몸의 무게. 쫓아가는 사람은 조금 무겁다. */
  private _mass(top: Runner) {
    if (this._mighty(top)) return 40;
    if (this.show.tangled(top)) return 3;
    return top.mood?.kind === 'angry' ? 2 : 1;
  }

  // 부딪히면 달려온 빠르기만큼 서로 튕긴다. 밀려난 사람이 옆 사람을 또 치므로 충격이 줄줄이 번진다.
  private _jostle(dt: number) {
    // 나동그라져 미끄러지는 사람도 옆 사람의 다리를 건다.
    const open = (top: Runner) => top.state === 'run' || (top.state === 'down' && Math.hypot(top.kx, top.ky) > 45);
    const list = this.tops.filter(open);
    const rear = this.rearLine;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        if (!open(a) || !open(b) || (a.state !== 'run' && b.state !== 'run')) continue;
        if (this.show.tangled(a) && this.show.tangled(b)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const near = 1 - Math.hypot(dx / 33, dy / 21);
        if (near <= 0) continue;
        if (this.time < 4 && near > 0.4 && b.immune <= 0 && a.immune <= 0 && Math.random() < dt * 0.05) {
          const top = Math.random() < 0.5 ? a : b;
          this.fall(top, 'down', rand(0.5, 0.9));
          this.events.push({ type: 'trip', top });
          continue;
        }
        // 앞뒤로 정통으로 받아도 옆으로 비껴 튕기게, 닿은 방향을 옆으로 조금 튼다.
        const side = Math.sign(dy || a.number - b.number);
        const long = Math.hypot(dx, Math.abs(dy) + 9);
        const nx = dx / long;
        const ny = (side * (Math.abs(dy) + 9)) / long;
        const closing = (a.vx + a.kx - b.vx - b.kx) * nx + (a.vy + a.ky - b.vy - b.ky) * ny;
        if (closing < 24) continue;
        const [ma, mb] = [this._mass(a), this._mass(b)];
        const hit = (closing * 1.7) / (ma + mb);
        this._nudge(a, -nx * hit * mb, -ny * hit * mb);
        this._nudge(b, nx * hit * ma, ny * hit * ma);
        const swift = (top: Runner) => Math.hypot(top.vx + top.kx - BASE, top.ky);
        const down = a.state !== 'run' ? a : b.state !== 'run' ? b : null;
        const [top, by] = down
          ? down === a
            ? [b, a]
            : [a, b]
          : ma !== mb
            ? ma < mb
              ? [a, b]
              : [b, a]
            : swift(a) < swift(b)
              ? [a, b]
              : [b, a];
        const force = hit * this._mass(by);
        if (force > 52 && top.x > rear && this.time - (this._bumped.get(top) ?? -9) > 0.6) {
          this._bumped.set(top, this.time);
          const hard = force > 95;
          this.bump(top, by, hard ? 2 : 1);
          // 세게 받히면 나동그라진다. 마지막 직선에서는 웬만하면 버틴다.
          if (this.isOpen(top) && Math.random() < (hard ? 0.8 : down ? 0.45 : 0.15) * (this._stretched ? 0.4 : 1)) {
            this.fall(top, 'down', rand(0.4, 0.75));
            this._tumbled(top);
          }
        } else if (force > 34 && this.time > 1 && this._rested(a) && this._rested(b)) {
          for (const one of [a, b]) this._tapped.set(one, this.time);
          this.events.push({ type: 'tap', top: a, by: b });
        }
      }
    }
  }

  // 훅 치고 나가는 사람은 앞사람을 그냥 지나치지 못한다. 어깨로 밀치고, 그때마다 느려진다.
  // 밀린 사람은 옆으로 비틀대거나, 등을 떠밀려 앞으로 튀어 나간다.
  private _plow() {
    for (const by of this.tops) {
      const angry = by.mood?.kind === 'angry';
      if (by.state !== 'run' || by.act || (!angry && by.boost <= 0) || (by.mood && !angry)) continue;
      if (this.show.tangled(by)) continue;
      const top = this.tops.find(
        (one) =>
          one !== by &&
          one !== this.show.chase?.top &&
          one.state === 'run' &&
          this.isOpen(one) &&
          one.x > by.x - 4 &&
          one.x - by.x < 27 &&
          Math.abs(one.y - by.y) < 19 &&
          by.vx - one.vx > 25 &&
          this.time - (this._bumped.get(one) ?? -9) > 0.8
      );
      if (!top) continue;
      this._bumped.set(top, this.time);
      const ahead = Math.random() < (this._stretched ? 0.15 : 0.35);
      const side = Math.sign(top.y - by.y || (top.y < DEPTH / 2 ? 1 : -1));
      this.knock(top, ahead ? 200 : -30, side * (ahead ? 90 : rand(170, 230)));
      if (ahead) top.boost = Math.max(top.boost, 0.7);
      by.vx *= 0.6;
      by.boost -= 0.2;
      by.act = { kind: 'shove', left: 0.22 };
      this.bump(top, by, 1);
      this.events.push({ type: 'plow', top, by, ahead });
      if (ahead && !by.dummy && !top.dummy)
        this.events.push({ type: 'note', text: '{B}에게 떠밀린 {A}, 앞으로 튀어 나가요!', top, by, minor: true });
    }
  }

  private _nudge(top: Runner, kx: number, ky: number) {
    top.kx = Math.max(-220, Math.min(220, top.kx + kx));
    top.ky = Math.max(-300, Math.min(300, top.ky + ky));
  }

  // 잇달아 셋이 넘어지면 우당탕.
  private _tumbled(top: Runner) {
    this._tumbles = [...this._tumbles.filter((at) => this.time - at < 0.9), this.time];
    if (this._tumbles.length !== 3) return;
    this.events.push({ type: 'pile', top });
  }

  private _rested(top: Runner) {
    return this.time - Math.max(this._tapped.get(top) ?? -9, this._bumped.get(top) ?? -9) > 1.2;
  }

  // 길 끝에 닿으면 벽에 맞은 공처럼 되튄다.
  private _rebound(top: Runner, speed: number) {
    top.y = Math.max(0, Math.min(DEPTH, top.y));
    if (Math.abs(speed) > 60) this.events.push({ type: 'tap', top, by: null });
    return speed * -0.6;
  }

  // 맞고 날아가는 사람이 옆 사람까지 쳐 낸다.
  private _bowl() {
    for (const top of this.tops) {
      if (top.chain <= 0 || top.state !== 'air' || top.z > 34) continue;
      const one = this.tops.find(
        (other) =>
          other !== top.hitBy &&
          other.state === 'run' &&
          this.isOpen(other) &&
          Math.abs(other.x - top.x) < 18 &&
          Math.abs(other.y - top.y) < 13
      );
      if (!one) continue;
      top.chain--;
      this._bumped.set(one, this.time);
      one.immune = Math.max(one.immune, 0.5);
      this.knock(one, top.vx * 0.5, Math.sign(one.y - top.y || top.vy || 1) * rand(170, 230));
      if (Math.random() < 0.35) {
        this.fall(one, 'down', rand(0.4, 0.7));
        this._tumbled(one);
      }
      top.vx *= 0.75;
      this.bump(one, top, 1);
    }
  }

  fall(top: Runner, state: 'down' | 'flat' | 'shock', length: number) {
    top.state = state;
    top.left = length;
    top.act = null;
    top.mood = null;
  }

  /** 건드려도 되는 사람인가. 탈것을 탄 사람은 따로 다룬다. */
  isOpen(top: Runner) {
    return !top.mood && top.immune <= 0 && (top.state === 'run' || top.state === 'shock');
  }

  fling(top: Runner, vx: number, vy: number, vz: number) {
    top.state = 'air';
    top.ride = null;
    top.act = null;
    top.mood = null;
    top.hitBy = null;
    top.chain = 0;
    top.kx = 0;
    top.ky = 0;
    top.vx = vx;
    top.vy = vy;
    top.vz = vz;
    top.z += 1;
  }

  // 떨어지면서 밑에 있는 사람을 덮친다. 마침 공룡 등이면 빼앗아 탄다.
  private _land(top: Runner) {
    top.z = this.ground(top.x, top.y);
    const dino = this.dinos.find(
      (item) => item.step === 'ride' && Math.abs(item.x - top.x) < 24 && Math.abs(item.y - top.y) < 16
    );
    if (dino && dino.target !== top) {
      const by = dino.target;
      this.fling(by, -40, rand(-30, 30), 120);
      this.board(top, 'dino');
      dino.target = top;
      dino.left = Math.max(dino.left, 2.5);
      this.events.push({ type: 'steal', top, by });
      return;
    }
    this.fall(top, 'down', rand(0.5, 1));
    top.vx *= 0.4;
    const under = this.tops.find(
      (other) => other !== top && this.isOpen(other) && Math.abs(other.x - top.x) < 11 && Math.abs(other.y - top.y) < 10
    );
    if (!under) return;
    this.fall(under, 'flat', rand(0.7, 1.1));
    this.events.push({ type: 'bonk', top: under, by: top });
  }

  board(top: Runner, kind: Mount) {
    top.next = null;
    top.state = 'ride';
    top.ride = kind;
    top.act = null;
    top.mood = null;
    top.spin = 0;
    top.vx = 0;
  }

  // ---------------------------------------------------------------- 사건을 고르는 곳

  private _direct(dt: number) {
    if (!this._order.length) return;
    // 사건은 한 번에 하나만. 끝나고 숨을 고른 뒤에야 다음이 온다. 그 사이에는 달리기와 순위가 보인다.
    // 매달리기는 자주 나오므로 그동안에도 시간은 흐르고, 끝나면 바로 다음 일이 벌어진다.
    const { tug } = this.show;
    if (this.busy && !tug) return;
    this._restLeft -= dt;
    if (tug) return;
    // 막판은 raceShow.ts 가 맡는다.
    if (this._restLeft > 0 || this.goal - (this._order[0]?.x ?? 0) < CALM) return;
    // 막마다 가방이 다르다. 가방에서 하나씩 꺼내므로 같은 종류만 되풀이되지 않는다.
    const { act } = this;
    if (this._bag.length === 0 || this._bagAct !== act) {
      this._bagAct = act;
      const clash = () => this.show.clash();
      const scene = () => this._unleash(drawScene(2));
      const hurl = () => this._unleash(drawHurl());
      const special = () => this.show.special(2);
      // 몸싸움이 늘 중심이다. 까닭이 눈에 보이는 일만 벌인다: 누가 던지거나, 땅과 하늘에서 무엇이 덮치거나.
      const land = pick([
        () => this._dropPlanet(),
        () => this._layMines(),
        () => this._sink(),
        () => this._raiseHill(),
        () => this._gather(),
        () => this._callDino(),
        () => this._callTrain(),
        special,
      ]);
      this._bag = shuffled(
        act === 1
          ? [clash, clash, clash, clash, hurl]
          : act === 2
            ? [clash, clash, clash, pick([land, land, land, scene])]
            : [clash, clash, pick([hurl, () => this.show.shoot()])]
      );
    }
    // 몸싸움은 짧으므로 쉬는 틈도 짧다. 당한 사람이 되갚으러 갈 때는 더 짧다.
    const next = this._bag.pop();
    const done = next?.();
    // 마침 붙어 있는 사람이 없으면 뒤로 미룬다. 가끔은 버려서, 끝내 안 되는 일이 가방을 막지 않게 한다.
    if (next && !done && Math.random() < 0.9) this._bag.unshift(next);
    this._restLeft = !done
      ? 0.1
      : this.show.fight
        ? this.show.grudge
          ? rand(0.7, 1.2)
          : rand(1.1, 1.9)
        : rand(3, 4.4);
  }

  // 경주가 본질이라 한 번에 하나만 벌어진다. 땅에 남은 늪·지뢰·언덕도 앞사람들이 지나갈 때까지는 벌어지는 중이다.
  get busy() {
    const front = this._order[this._finished]?.x ?? 0;
    return (
      this.show.busy ||
      (this.tunnel !== null && front < this.tunnel.x + TUNNEL + 150) ||
      this.bogs.some((bog) => bog.age < 3) ||
      this.mines.some((mine) => mine.x > front - 120) ||
      this.hills.some((hill) => hill.x > front - 60) ||
      this.world !== null ||
      this.train !== null ||
      this.planet !== null ||
      this.clouds.length > 0 ||
      this.dinos.some((dino) => dino.step !== 'leave' || dino.x > front - 260) ||
      this.props.some((prop) => prop.step !== 'leave' && (prop.way !== 'block' || prop.hit.size === 0))
    );
  }

  racing() {
    return this.tops.filter((top) => top.state !== 'out');
  }

  // 뒤에 있을수록 탈것이 잘 온다.
  private _pickRider() {
    const list = this.racing()
      .filter((top) => top.state !== 'ride' && !top.dummy && top.x < this.goal - 250)
      .sort((a, b) => b.x - a.x);
    if (list.length === 0) return null;
    const weights = list.map((_, i) => 1 + (3 * i) / list.length);
    let roll = Math.random() * weights.reduce((a, b) => a + b);
    return list.find((_, i) => (roll -= weights[i]) <= 0) ?? list[list.length - 1];
  }

  private _layMines() {
    const x = this._order[this._finished]?.x ?? 0;
    if (x > this.goal - 500) return false;
    const count = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) this.mines.push({ x: x + rand(110, 300), y: rand(6, DEPTH - 6), age: 0 });
    this.events.push({ type: 'mines' });
    return true;
  }

  // 1위 발밑이 늪으로 바뀐다. 뒤따르던 사람도 줄줄이 빠질 수 있다.
  private _sink() {
    const lead = this._order[this._finished];
    if (!lead || lead.state !== 'run' || !this.isOpen(lead)) return false;
    this.bogs.push({ x: lead.x + lead.vx * 0.55, y: lead.y, age: 0, hit: new Set() });
    this.events.push({ type: 'bog', top: lead });
    return true;
  }

  private _raiseHill() {
    const x = (this._order[this._finished]?.x ?? 0) + rand(90, 190);
    if (x > this.goal - 260 || this.hills.some((hill) => Math.abs(hill.x - x) < 260)) return false;
    if (this.rough.some((patch) => x > patch.x - 90 && x < patch.x + ROUGH_LONG + 90)) return false;
    this.hills.push({ x, w: rand(60, 90), h: rand(24, 40), age: 0 });
    this.events.push({ type: 'hill' });
    return true;
  }

  private _gather() {
    const list = this.racing().filter((top) => top.state === 'run' && top.x > this.rearLine);
    if (list.length === 0) return false;
    const top = list[Math.floor(Math.random() * list.length)];
    this.clouds.push({ top, warn: 0.9 });
    this.events.push({ type: 'cloud', top });
    return true;
  }

  private _callDino() {
    const top = this._pickRider();
    if (!top) return false;
    this.dinos.push({ x: top.x - 300, y: top.y, target: top, step: 'come', left: rand(3.4, 4.6) });
    this.events.push({ type: 'call', kind: 'dino', top });
    return true;
  }

  private _callTrain() {
    const top = this._pickRider();
    if (!top || this.train) return false;
    this.train = { x: top.x - 460, y: top.y, target: top, warn: 0.9, step: 'come', left: rand(2, 2.8) };
    this.events.push({ type: 'call', kind: 'train', top });
    return true;
  }

  private _dropPlanet() {
    const list = this.racing().filter((top) => top.state === 'run' && top.x > this.rearLine);
    if (this.planet || list.length === 0 || this.progress > 0.93) return false;
    const top = list[Math.floor(Math.random() * list.length)];
    this.planet = { x: top.x + top.vx * PLANET_WARN * 0.95, y: top.y, warn: PLANET_WARN };
    this.events.push({ type: 'planet', x: this.planet.x, y: this.planet.y });
    return true;
  }

  // ---------------------------------------------------------------- 사건이 벌어지는 곳

  private _stepThings(dt: number) {
    this.hills.forEach((hill) => (hill.age += dt));
    this.mines.forEach((mine) => (mine.age += dt));
    this.mines = this.mines.filter((mine) => {
      const foot = this.tops.find(
        (top) =>
          Math.abs(top.x - mine.x) < (top.ride ? 18 : 7) &&
          Math.abs(top.y - mine.y) < (top.ride ? 12 : 6) &&
          (this.isOpen(top) || top.state === 'ride' || top.state === 'roll')
      );
      if (mine.age < 0.4 || !foot) return true;
      this._blast(mine.x, mine.y);
      return false;
    });
    this.bogs.forEach((bog) => {
      bog.age += dt;
      if (bog.age < 0.45 || bog.age > 5) return;
      this.tops.forEach((top) => {
        if (bog.hit.has(top) || top.state !== 'run' || !this.isOpen(top)) return;
        if (Math.abs(top.x - bog.x) > 26 || Math.abs(top.y - bog.y) > 13) return;
        bog.hit.add(top);
        this.fall(top, 'down', rand(1.2, 1.9));
        this.events.push({ type: 'note', text: '{A}, 늪에 빠졌어요!', top });
      });
    });
    this.clouds = this.clouds.filter((cloud) => {
      cloud.warn -= dt;
      if (cloud.top.state === 'out') return false;
      if (cloud.warn > 0) return true;
      this._strike(cloud.top);
      return false;
    });
    this.dinos = this.dinos.filter((dino) => this._stepDino(dino, dt));
    if (this.train && !this._stepTrain(this.train, dt)) this.train = null;
    if (this.planet) {
      this.planet.warn -= dt;
      if (this.planet.warn <= 0) this._impact(this.planet);
    }
  }

  private _blast(x: number, y: number) {
    const hit = this.tops.filter(
      (top) => top.state !== 'out' && top.state !== 'air' && Math.hypot(top.x - x, (top.y - y) * 1.3) < 24
    );
    const tops = hit.filter((top) => top.ride !== 'train' && (top.ride || (top.immune <= 0 && !top.mood)));
    tops.forEach((top) => {
      this.dinos.forEach((dino) => {
        if (dino.target === top && dino.step === 'ride') dino.step = 'leave';
      });
      // 뒤로 날아갈지 앞으로 날아갈지는 밟아 봐야 안다.
      this.fling(top, rand(-90, 230), rand(-40, 40), rand(150, 230));
    });
    this.events.push({ type: 'blast', x, y, tops });
  }

  private _strike(top: Runner) {
    this._stop = 0.05;
    if (top.state === 'run' && Math.random() < 0.25) {
      top.boost = 2.6;
      top.immune = 2.6;
      this.events.push({ type: 'charged', top });
      return;
    }
    if (top.state !== 'ride' && top.state !== 'air') this.fall(top, 'shock', rand(1, 1.5));
    this.events.push({ type: 'zap', top });
  }

  private _stepDino(dino: Dino, dt: number) {
    const { target } = dino;
    if (dino.step === 'come') {
      const dx = target.x - dino.x;
      dino.x += Math.min(Math.max(dx, 0) + 1, 380 * dt);
      dino.y += (target.y - dino.y) * Math.min(1, dt * 8);
      if (target.state === 'out') dino.step = 'leave';
      else if (dx < 10 && target.state !== 'air' && target.state !== 'ride') {
        this.board(target, 'dino');
        dino.step = 'ride';
        this.events.push({ type: 'mount', kind: 'dino', top: target });
      }
      return true;
    }
    if (dino.step === 'leave') {
      dino.x -= 160 * dt;
      dino.left -= dt;
      return dino.left > -4;
    }
    dino.left -= dt;
    // 앞에 있는 사람 쪽으로 방향을 틀며 짓밟는다.
    const prey = this.tops
      .filter((top) => top !== target && this.isOpen(top) && top.x > dino.x && top.x < dino.x + 130)
      .sort((a, b) => a.x - b.x)[0];
    dino.x += 192 * dt;
    if (prey) dino.y += Math.sign(prey.y - dino.y) * Math.min(Math.abs(prey.y - dino.y), 46 * dt);
    Object.assign(target, { x: dino.x, y: dino.y, z: this.ground(dino.x, dino.y) });
    this.tops.forEach((top) => {
      if (top === target || !this.isOpen(top)) return;
      if (Math.abs(top.x - dino.x) > 17 || Math.abs(top.y - dino.y) > 10) return;
      this.fall(top, 'flat', rand(1, 1.5));
      this.events.push({ type: 'stomp', top, by: target });
    });
    if (dino.left <= 0) {
      this._alight(target);
      dino.step = 'leave';
    }
    return true;
  }

  private _stepTrain(train: Train, dt: number) {
    const { target } = train;
    train.warn -= dt;
    if (train.warn > 0) {
      if (target.state === 'run') train.y = target.y;
      train.x = target.x - 460;
      return true;
    }
    train.x += (train.step === 'ride' ? 240 : 430) * dt;
    if (train.step === 'come' && target.state === 'out') train.step = 'leave';
    if (train.step === 'come' && train.x >= target.x) {
      train.step = 'ride';
      this.board(target, 'train');
      target.y = train.y;
      this.events.push({ type: 'mount', kind: 'train', top: target });
    }
    if (train.step === 'ride') {
      train.left -= dt;
      Object.assign(target, { x: train.x - 38, y: train.y, z: this.ground(train.x, train.y) });
      if (train.left <= 0) {
        this.fling(target, 170, rand(-30, 30), 130);
        this.events.push({ type: 'thrown', top: target });
        train.step = 'leave';
      }
    }
    this.tops.forEach((top) => {
      if (top === target || !this.isOpen(top)) return;
      if (top.x > train.x + 4 || top.x < train.x - TRAIN_LENGTH || Math.abs(top.y - train.y) > 9) return;
      this.fling(top, rand(60, 250), Math.sign(top.y - train.y || 1) * rand(30, 80), rand(150, 220));
      this.events.push({ type: 'crash', top, by: target });
    });
    return train.x < (this._order[0]?.x ?? 0) + 600;
  }

  private _alight(top: Runner) {
    top.state = 'run';
    top.ride = null;
    top.vx = 190;
    top.immune = 0.6;
  }

  private _impact(planet: Planet) {
    const tops = this.tops.filter(
      (top) => top.state !== 'out' && Math.hypot(top.x - planet.x, (top.y - planet.y) * 1.2) < PLANET_RADIUS
    );
    tops.forEach((top) => {
      this.dinos.forEach((dino) => {
        if (dino.target === top && dino.step === 'ride') dino.step = 'leave';
      });
      if (this.train?.target === top && top.ride === 'train') this.train.step = 'leave';
      const side = top.x >= planet.x ? 1 : -1;
      this.fling(top, side * rand(110, 230), (top.y - planet.y) * 1.5, rand(190, 270));
    });
    this.craters.push({ x: planet.x, y: planet.y });
    this.planet = null;
    this._stop = 0.13;
    this.events.push({ type: 'impact', x: planet.x, y: planet.y, tops });
  }

  // ---------------------------------------------------------------- 별별 일 (목록은 raceWild.ts)

  private _pickOne(list: Runner[]) {
    return list[Math.floor(Math.random() * list.length)] as Runner | undefined;
  }

  /** 뽑힌 장면을 벌인다. 지금 벌일 수 없으면 false. */
  private _unleash(scene: Scene): boolean {
    const free = this.racing().filter((top) => this.isOpen(top) && top.state === 'run');
    // 맨 뒤 사람을 더 뒤로 보내는 일은 보이지도 않고 재미도 없다. 뒤에서는 앞으로 가는 일만 겪는다.
    const effect = scene.kind === 'skit' ? scene.skit.effect : scene.kind === 'thing' ? scene.effect : null;
    const line = effect && !HELPS.includes(effect) ? this.rearLine : -Infinity;
    const top = this._pickOne(free.filter((one) => !one.dummy && one.x > line));
    if (!top) return false;
    let by: Runner | undefined;
    const near: Runner[] = [];
    if (scene.kind === 'skit') {
      const { skit } = scene;
      if (skit.near)
        free.forEach((other) => {
          if (other !== top && other.x < top.x && other.x > Math.max(top.x - 60, this.rearLine)) near.push(other);
        });
      this.afflict(top, skit.effect);
      top.next = skit.after ?? null;
    } else if (scene.kind === 'world') {
      if (!this._turnWorld(scene.world, top)) return false;
    } else {
      if (scene.way === 'throw') {
        by = this._pickOne(free.filter((other) => other !== top && Math.abs(other.x - top.x) < 170));
        if (!by) return false;
      }
      this.bring(scene.way, scene.thing, scene.effect, top, by);
    }
    remember(scene);
    this.events.push({ type: 'scene', scene, top, by });
    if (scene.kind === 'skit' && scene.skit.near)
      for (const other of near) this._strikeSelf(other, scene.skit.near, 'near');
    return true;
  }

  // 물건을 내보낸다.
  bring(
    way: Way,
    thing: string,
    effect: Effect,
    top: Runner,
    by?: Runner,
    { reach, count }: { reach?: number; count?: number } = {},
    speed?: number
  ) {
    const add = (more: Partial<Prop>) =>
      this.props.push({
        thing,
        way,
        effect,
        x: top.x,
        y: top.y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        warn: 0,
        life: 9,
        target: null,
        step: 'come',
        hit: new Set(),
        reach,
        ...more,
      });
    const front = this._order[this._finished]?.x ?? top.x;
    switch (way) {
      case 'fall':
        add({ x: top.x + top.vx * 1.15, warn: 1.2, z: 260 });
        break;
      case 'rain':
        for (let i = 0; i < 9; i++) {
          const warn = 0.7 + i * 0.16;
          add({ x: top.x + top.vx * warn + rand(-120, 150), y: rand(4, DEPTH - 4), warn, z: 260 });
        }
        break;
      case 'dash':
        add({ x: top.x - 330, vx: speed ?? 330 });
        break;
      case 'herd':
        for (let i = 0, n = count ?? 5; i < n; i++)
          add({ x: top.x - 300 - rand(0, 26 * n), y: ((i + 0.5) / n) * DEPTH, vx: rand(270, 330) });
        break;
      case 'oncoming':
        add({ x: front + 280, vx: -150 });
        break;
      case 'cross':
        add({ x: top.x + 95, y: -14, vx: 55, vy: 62 });
        break;
      case 'ride':
        add({ x: top.x - 300, target: top, life: rand(2.4, 3.8) });
        break;
      case 'snatch':
        add({ z: 200, target: top, life: 1.9 });
        break;
      case 'block':
        add({ x: front + rand(130, 200), y: rand(20, DEPTH - 20), step: 'stay', life: 7 });
        break;
      case 'morph': {
        const speed = effect === 'rush' ? 1.55 : effect === 'turtle' ? 0.5 : rand(0.8, 1.3);
        top.mood = { kind: 'morph', left: MOODS.morph.time, speed, thing };
        break;
      }
      case 'throw':
        if (by) {
          by.act = { kind: 'punch', left: 0.45 };
          add({ x: by.x, y: by.y, z: 14, target: top, warn: 0.55, life: 0.55 });
        }
        break;
      case 'eat':
        top.mood = { kind: 'stuck', left: 0.6, speed: 0 };
        top.next = effect;
        break;
    }
  }

  private _follow(top: Runner) {
    const { next } = top;
    top.next = null;
    if (!next || this.done) return;
    this.afflict(top, next);
    this.events.push({ type: 'struck', top, effect: next });
  }

  afflict(top: Runner, effect: Effect) {
    top.next = null;
    const others = this.racing().filter((other) => other !== top && other.state === 'run' && !other.mood);
    const limit = this.goal - 40;
    switch (effect) {
      case 'up':
        // 떨어지는 자리는 운이다. 셋 중 하나는 앞에 떨어진다.
        this.fling(top, Math.random() < 0.33 ? rand(300, 400) : rand(-50, 20), rand(-20, 20), rand(310, 370));
        break;
      case 'fore':
        this.fling(top, rand(380, 470), rand(-20, 20), rand(200, 250));
        break;
      case 'back':
        this.fling(top, rand(-190, -110), rand(-20, 20), rand(190, 230));
        break;
      case 'flat':
      case 'shock':
        this.fall(top, effect, rand(1.7, 2.3));
        break;
      case 'spin':
        top.mood = null;
        top.state = 'roll';
        top.left = rand(1.2, 1.6);
        top.vx = rand(270, 330);
        break;
      case 'rush':
        top.boost = 2.8;
        top.immune = 1.2;
        break;
      case 'swap': {
        const other = this._pickOne(others);
        if (other) [top.x, top.y, other.x, other.y] = [other.x, other.y, top.x, top.y];
        break;
      }
      case 'last':
        top.x = Math.min(...others.map((other) => other.x), top.x) - 12;
        break;
      case 'first':
        top.x = Math.min(limit, Math.max(...others.map((other) => other.x), top.x) + 12);
        break;
      default:
        top.mood = { kind: effect, left: MOODS[effect].time, speed: MOODS[effect].speed };
    }
  }

  private _strikeBy(prop: Prop, top: Runner) {
    prop.hit.add(top);
    this.afflict(top, prop.effect);
    this.events.push({ type: 'struck', top, effect: prop.effect, thing: prop.thing, cause: prop.way });
  }

  private _stepProps(dt: number) {
    const front = this._order[this._finished]?.x ?? 0;
    const touch = (prop: Prop, dx: number, dy: number) =>
      this.tops.forEach((top) => {
        if (top === prop.target || prop.hit.has(top) || !this.isOpen(top)) return;
        if (Math.abs(top.x - prop.x) < dx && Math.abs(top.y - prop.y) < dy) this._strikeBy(prop, top);
      });
    this.props = this.props.filter((prop) => {
      const { target } = prop;
      switch (prop.way) {
        case 'fall':
        case 'rain':
          if (prop.step === 'stay') return (prop.life -= dt) > 0;
          prop.warn -= dt;
          prop.z = Math.max(0, prop.warn * 230);
          if (prop.warn > 0) return true;
          touch(prop, prop.reach ?? (prop.way === 'fall' ? 30 : 13), prop.reach ?? (prop.way === 'fall' ? 24 : 12));
          this.events.push({ type: 'thud', x: prop.x, y: prop.y });
          prop.step = 'stay';
          prop.life = 0.9;
          return true;
        case 'block':
          touch(prop, 13, 11);
          return (prop.life -= dt) > 0;
        case 'throw':
          prop.warn -= dt;
          if (!target || target.state === 'out') return false;
          prop.x += (target.x - prop.x) * Math.min(1, dt / Math.max(0.02, prop.warn));
          prop.y += (target.y - prop.y) * Math.min(1, dt / Math.max(0.02, prop.warn));
          prop.z = 14 + Math.sin((Math.max(0, prop.warn) / prop.life) * Math.PI) * 34;
          if (prop.warn > 0) return true;
          if (this.isOpen(target)) this._strikeBy(prop, target);
          return false;
        case 'ride':
          return this._stepRide(prop, dt, touch);
        case 'snatch':
          return this._stepSnatch(prop, dt);
        default:
          prop.x += prop.vx * dt;
          prop.y += prop.vy * dt;
          touch(prop, prop.reach ?? 15, prop.reach ?? 10);
          return prop.x < front + 420 && prop.x > front - 1300 && prop.y < DEPTH + 60;
      }
    });
    // 거인은 밟고 지나간다.
    this.tops.forEach((big) => {
      if (big.mood?.kind !== 'giant') return;
      this.tops.forEach((top) => {
        if (!this.isOpen(top) || Math.abs(top.x - big.x) > 11 || Math.abs(top.y - big.y) > 8) return;
        this.afflict(top, 'flat');
        this.events.push({ type: 'struck', top, effect: 'flat', cause: 'giant' });
      });
    });
  }

  private _stepRide(prop: Prop, dt: number, touch: (prop: Prop, dx: number, dy: number) => void) {
    const target = prop.target as Runner;
    if (prop.step === 'come') {
      if (target.state === 'out') return false;
      const dx = target.x - prop.x;
      prop.x += Math.min(Math.max(dx, 0) + 1, 400 * dt);
      prop.y += (target.y - prop.y) * Math.min(1, dt * 8);
      if (dx < 8 && this.isOpen(target)) {
        this.board(target, 'prop');
        this.events.push({ type: 'board', way: 'ride', thing: prop.thing, top: target, effect: prop.effect });
        prop.step = 'ride';
      }
      return true;
    }
    if (prop.step === 'ride' && target.ride !== 'prop') prop.step = 'leave';
    if (prop.step === 'leave') {
      prop.x -= 160 * dt;
      return (prop.life -= dt) > -4;
    }
    prop.life -= dt;
    const speed = prop.effect === 'rush' ? 205 : prop.effect === 'turtle' ? 78 : 150;
    prop.x += speed * dt;
    if (prop.effect === 'dizzy') prop.y = Math.max(4, Math.min(DEPTH - 4, prop.y + Math.sin(prop.life * 7) * 130 * dt));
    Object.assign(target, { x: prop.x, y: prop.y, z: this.ground(prop.x, prop.y) });
    const { effect } = prop;
    prop.effect = 'flat';
    touch(prop, 16, 10);
    prop.effect = effect;
    if (prop.life <= 0) {
      this._alight(target);
      prop.step = 'leave';
    }
    return true;
  }

  private _stepSnatch(prop: Prop, dt: number) {
    const target = prop.target as Runner;
    if (target.state === 'out') return false;
    if (prop.step === 'come') {
      prop.z = Math.max(22, prop.z - 230 * dt);
      prop.x += (target.x - prop.x) * Math.min(1, dt * 12);
      prop.y += (target.y - prop.y) * Math.min(1, dt * 12);
      if (prop.z <= 22 && this.isOpen(target)) {
        this.board(target, 'held');
        this.events.push({ type: 'board', way: 'snatch', thing: prop.thing, top: target, effect: prop.effect });
        prop.step = 'ride';
      }
      return true;
    }
    if (prop.step === 'leave') {
      prop.z += 170 * dt;
      return prop.z < 280;
    }
    if (target.ride !== 'held') {
      prop.step = 'leave';
      return true;
    }
    prop.life -= dt;
    prop.z = Math.min(76, prop.z + 90 * dt);
    prop.x += (prop.effect === 'fore' ? 235 : prop.effect === 'back' ? -45 : 100) * dt;
    Object.assign(target, { x: prop.x, y: prop.y, z: this.ground(prop.x, prop.y) + prop.z - 22 });
    // 젓가락은 집어 들자마자 던진다.
    const toss = prop.thing === '젓가락' && prop.life < 1.1;
    if (toss) this.fling(target, { fore: 400, back: -170 }[prop.effect as string] ?? 60, 0, 200);
    if (prop.life <= 0) this.fling(target, 60, 0, 0);
    if (toss || prop.life <= 0) {
      prop.step = 'leave';
    }
    return true;
  }

  // 판 전체가 바뀌는 일
  private _turnWorld(rule: World, top: Runner): boolean {
    if (this.world || this._worlds > 0 || this.time < 5) return false;
    const list = this.racing();
    const free = list.filter((other) => this.isOpen(other) && other.state === 'run');
    const people = this._order.slice(this._finished);
    const move = ['mirror', 'shuffle', 'ends'].includes(rule.trick ?? '');
    if (move && (free.length < 4 || this.progress > 0.85)) return false;
    if (rule.trick === 'away' || rule.trick === 'near') {
      if (this._goalMoved || this.progress > 0.72 || this.progress < 0.3) return false;
      this._goalMoved = true;
      this._goalTo = this.goal + (rule.trick === 'away' ? 420 : -420);
    }
    this._spared.clear();
    this._spared.add(top);
    const half = people[Math.floor(people.length / 2)]?.x ?? 0;
    const chosen = free.filter((other) => {
      switch (rule.who) {
        case 'all':
          return true;
        case 'front':
          return other.x >= half;
        case 'back':
          return other.x < half;
        case 'odd':
          return other.number % 2 === 1;
        case 'even':
          return other.number % 2 === 0;
        case 'rest':
          return other !== top;
        default:
          return false;
      }
    });
    if (rule.who && chosen.length === 0) return false;
    if (rule.trick === 'mirror') {
      const xs = free.map((other) => other.x).sort((a, b) => a - b);
      [...free].sort((a, b) => b.x - a.x).forEach((other, i) => (other.x = xs[i]));
    } else if (rule.trick === 'shuffle') {
      const spots = shuffled(free.map(({ x, y }) => ({ x, y })));
      free.forEach((other, i) => Object.assign(other, spots[i]));
    } else if (rule.trick === 'ends') {
      const row = people.filter((other) => free.includes(other));
      const [a, b] = [row[0], row[row.length - 1]];
      if (!a || !b || a === b) return false;
      [a.x, b.x] = [b.x, a.x];
    } else if (rule.trick === 'hole') this.hole = { x: top.x + 90, y: DEPTH / 2 };
    else if (rule.trick === 'redlight') {
      const brave = new Set(shuffled(free).slice(0, Math.ceil(free.length / 6)));
      free.forEach((other) => {
        if (brave.has(other)) other.next = null;
        else this.afflict(other, 'stuck');
      });
      this._spared = brave;
    }
    if (!rule.wait)
      chosen.forEach((other) => {
        this.afflict(other, rule.effect as Effect);
        if (other.mood) other.mood.left = rule.time * rand(0.9, 1.1);
      });
    if (rule.trick === 'only') top.boost = rule.time;
    this._worlds++;
    this.world = { rule, left: rule.time };
    return true;
  }

  private _stepWorld(dt: number) {
    if (this.goal !== this._goalTo) {
      const step = 260 * dt;
      this.goal += Math.max(-step, Math.min(step, this._goalTo - this.goal));
    }
    if (!this.world) return;
    const { rule } = this.world;
    this.world.left -= dt;
    const spent = rule.time - this.world.left;
    if (rule.wait && rule.effect && spent >= rule.wait && spent - dt < rule.wait)
      for (const top of this.racing()) if (this.isOpen(top) && top.state === 'run') this.afflict(top, rule.effect);
    const open = this.tops.filter((top) => this.isOpen(top) && top.state === 'run');
    if (rule.trick === 'slip')
      open.forEach((top) => {
        if (Math.random() < dt * 0.5) this._strikeSelf(top, 'spin', 'slip');
      });
    if (this.hole) {
      const { x, y } = this.hole;
      open.forEach((top) => {
        if (Math.abs(top.x - x) > 500) return;
        top.x += (x - top.x) * Math.min(1, dt * 2.6);
        top.y += (y - top.y) * Math.min(1, dt * 2.6);
      });
    }
    if (this.world.left > 0) return;
    if (rule.trick === 'redlight')
      this._spared.forEach((top) => {
        if (this.isOpen(top) && top.state === 'run') this._strikeSelf(top, 'shock', 'moved');
      });
    if (this.hole) {
      const { x, y } = this.hole;
      this.tops.forEach((top) => {
        if (this.isOpen(top) && Math.hypot(top.x - x, top.y - y) < 90)
          this.fling(top, rand(-120, 260), rand(-60, 60), rand(180, 290));
      });
      this.events.push({ type: 'blast', x, y, tops: [] });
      this.hole = null;
    }
    this.world = null;
  }

  private _strikeSelf(top: Runner, effect: Effect, cause?: 'near' | 'slip' | 'moved') {
    this.afflict(top, effect);
    this.events.push({ type: 'struck', top, effect, cause });
  }

  // ---------------------------------------------------------------- 순위

  private _sort() {
    const done = this._order.slice(0, this._finished);
    const rest = this.tops.filter((top) => !top.dummy && top.state !== 'out').sort((a, b) => b.x - a.x);
    this._order = [...done, ...rest];
  }

  private _finish() {
    const over = this.tops.filter((top) => top.state !== 'out' && top.x >= this.goal).sort((a, b) => b.x - a.x);
    over.forEach((top) => {
      this.dinos.forEach((dino) => {
        if (dino.target === top) dino.step = 'leave';
      });
      if (this.train?.target === top) this.train.step = 'leave';
      top.state = 'out';
      top.ride = null;
      top.act = null;
      top.mood = null;
      top.next = null;
      if (top.dummy || this.done) return;
      this._place(top);
    });
  }

  private _place(top: Runner) {
    this._finished++;
    this.events.push({ type: 'out', top, rank: this._finished });
    if (this._finished === this._decider) {
      this.linger(1.1);
      this.events.push({ type: 'goal' });
    }
    const people = this._order.length;
    // 하나만 남으면 들어오지 않아도 꼴찌로 정해진다.
    if (this._finished === people - 1) {
      const last = this._order[people - 1];
      if (last.state !== 'out') {
        this._finished++;
        this.events.push({ type: 'out', top: last, rank: people });
        this._drop(last);
      }
    }
    if (this._finished < Math.min(this._last, people)) return;
    this.done = true;
    this.duel = null;
    this.events.push({ type: 'done' });
  }

  private _drop(top: Runner) {
    if (top.state !== 'ride') return;
    this.dinos.forEach((dino) => {
      if (dino.target === top) dino.step = 'leave';
    });
    if (this.train?.target === top) this.train.step = 'leave';
    this._alight(top);
  }

  // 앞서거니 뒤서거니 하는 동안은 바뀐 것으로 치지 않는다.
  private _watchLead(dt: number) {
    if (!this._stretched && this.goal - (this._order[0]?.x ?? 0) < STRETCH) {
      this._stretched = true;
      this.events.push({ type: 'stretch' });
    }
    const [first, second] = this._order;
    if (!this._halved && first && this.goal - first.x < STRETCH / 2) {
      this._halved = true;
      this.events.push({ type: 'half', top: first, by: second && first.x - second.x < 40 ? second : undefined });
    }
    if (this._finished > 0) return;
    const [top] = this._order;
    if (!top || this.time < 1.5) return;
    // 소동 동안 뒤섞이는 것은 역전으로 치지 않는다.
    if (!this.leader || this.show.stir) {
      this.leader = top;
      return;
    }
    if (top === this.leader) {
      this._chaser = null;
      return;
    }
    if (this._chaser?.top !== top) this._chaser = { top, for: 0 };
    this._chaser.for += dt;
    if (this._chaser.for < 0.3 || top.x - this.leader.x < 4) return;
    let level: 1 | 2 | 3 = this.progress < 0.3 ? 1 : 2;
    // 가장 센 연출은 한 판에 세 번까지만.
    if (this._stretched && this._bigLeads < 3) {
      level = 3;
      this._bigLeads++;
      this._slowLeft = 0.8;
    }
    this.events.push({ type: 'lead', top, prev: this.leader, level });
    this.leader = top;
    this._chaser = null;
  }

  // 당첨과 아닌 쪽을 가르는 두 사람이 결승선 앞에서 붙어 있나.
  private _watchDuel() {
    this.duel = null;
    for (const edge of [this._first - 1, this._last]) {
      if (edge < 1 || edge >= this._order.length || this._finished >= edge) continue;
      const a = this._order[edge - 1];
      const b = this._order[edge];
      if (a.x > this.goal - 45 && a.x - b.x < 42) {
        this.duel = [a, b];
        return;
      }
    }
  }
}
