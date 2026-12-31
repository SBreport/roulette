import { colorOf } from '../colors';
import { fontFamily } from '../data/constants';
import type { ColorTheme } from '../types/ColorTheme';
import {
  COUNT_TIME,
  DARK,
  DEPTH,
  PLANET_WARN,
  type Prop,
  type RaceEvent,
  type RaceSim,
  type Runner,
  TUNNEL,
} from './race';
import {
  type Art,
  artOf,
  canvasOf,
  disc,
  drawBody,
  drawDino,
  drawFace,
  drawGoof,
  drawLegs,
  drawStunt,
  type Face,
  INK,
  line,
  makeCloud,
  makePlanet,
  makeTrain,
  oval,
  type Pose,
  put,
  slab,
} from './raceArt';
import { type ArtId, type ClashMove, CUTIN, GLARE, type Shot, STUNTS } from './raceShow';
import { chatter, type Line, type Note, noteKey, talk, tell } from './raceTalk';
import { thingArt } from './raceThings';
import { type Effect, MOODS, type Mood, type Scene } from './raceWild';
import type { BattleSfx } from './sfx';
import type { BattleWinner } from './view';

// 경주 화면. 세상은 칸 단위로 그리고 배율만 바꿔 다가가고 물러난다. 글자는 화면 크기에 맞춰 따로 얹는다.

const ROAD = 84; // 길 위쪽 끝
const ROAD_END = ROAD + DEPTH + 14;
const VIEW_H = 268; // 기본으로 담는 높이. 맨 아래는 중계석이 가린다
const COUNT_LIFE = 0.98; // 숫자 하나가 떠 있는 시간
const DENT = [0.3, 0.4, 0.5, 0.65, 0.8]; // 맞은 세기마다 몸이 출렁이는 시간
const LAND_AT = 0.16; // 필살기 이름이 왼쪽에서 날아와 한가운데 박히기까지
const LAUGH_AT = 1.35; // 터널 안에서 웃음소리가 나기까지
const FLASH_AT = 0.4; // 암전되고 나서 눈이 번쩍이기까지
const TILT = Math.PI / 6; // 길이 기우는 각도
const SAVOR = 2.2; // 골인한 뒤 결과를 띄우기까지
const VIEW_W = 380; // 좁은 화면에서도 앞뒤로 이만큼은 보인다
const FAR = 0.7; // 가장 물러났을 때의 배율
const FAR_TALL = 0.9; // 폰처럼 길쭉한 화면에서는 덜 물러나 길과 사람을 크게 둔다
const GOLD = '#ffd23f';
const HOST = '해설자';
const RIDE_LIFT = { none: 0, dino: 10, train: 30, prop: 0, held: 0, lifted: 0, back: 0, ball: 0 }; // 탈것 위에 앉은 높이

// 당한 일마다 튀어나오는 말
const POPS: Record<Effect, [string, string]> = {
  up: ['슝!', '#7fd4ff'],
  fore: ['슈웅!', '#8be36a'],
  back: ['으악!', '#ff8a8a'],
  flat: ['납작!', '#8be36a'],
  spin: ['데굴!', '#ffffff'],
  shock: ['찌릿!', '#fff27a'],
  sleep: ['쿨쿨', '#b9c4ff'],
  freeze: ['꽁꽁!', '#9fe0f5'],
  giant: ['커진다!', GOLD],
  tiny: ['뿅!', '#ff9ec0'],
  reverse: ['유턴!', '#ff8a3c'],
  float: ['둥실!', '#ff9ec0'],
  dizzy: ['빙글!', '#d9a8ff'],
  dance: ['얼쑤!', '#ff9ec0'],
  ghost: ['스르륵', '#cfd3ff'],
  turtle: ['느릿…', '#8be36a'],
  stuck: ['멈칫!', '#ffffff'],
  rush: ['부아앙!', '#fff27a'],
  swap: ['휙!', '#d9a8ff'],
  last: ['엥?', '#ff8a8a'],
  first: ['짠!', GOLD],
};
// 말풍선. 멈춰 선 이유가 보이게 한다.
const BUBBLES: Partial<Record<Mood, string>> = {
  yield: '먼저 가세요',
  selfie: '찰칵!',
  shoe: '잠깐만요!',
  speech: '감사합니다!',
};

/** 크게 당한 사람이 내는 짧은 소리. 누가 누구를 쳤는지는 해설이 말하므로 말다툼은 넣지 않는다. */
const SHOUTS: Record<string, string[]> = {
  punch: ['윽!', '악!'],
  pull: ['어어?', '으앗!'],
  lifted: ['어어어?', '으아악!'],
  hug: ['으앗!', '무거워!'],
  planet: ['피해!'],
  bog: ['어푸!'],
};
const MOOD_POSE: Partial<Record<Mood, Pose>> = {
  sleep: 'down',
  freeze: 'stand',
  float: 'cheer',
  dance: 'cheer',
  stuck: 'stand',
};

type Ctx = CanvasRenderingContext2D;

/** 비기마다 다른 기운의 색: 짙은 쪽, 옅은 쪽 */
const ART_COLORS: Record<ArtId | 'blade', [string, string]> = {
  blade: ['#f2b705', '#ffe45c'],
  domain: ['#7b4dff', '#c9b6ff'],
  bloom: ['#ff7fb0', '#ffd3e4'],
  eyes: ['#e0202e', '#ff9a9a'],
  blink: ['#ff8a1f', '#ffdcb0'],
  golden: ['#ffc21f', '#fff3a8'],
  lend: ['#3fb4ff', '#d3f1ff'],
};
type Bit = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  color: string;
  size: number;
  heavy: boolean;
};
type Pop = { x: number; y: number; text: string; color: string; age: number };
type Look = { top?: Runner; x: number; y: number; zoom: number; left: number; level: number };

/** 사건을 겪은 사람의 순위가 어디서 어디로 갔나 */
type Move = { from: number; now: number; age: number };

/** 해설 한 줄. age 는 화면에 뜬 뒤, 뜨기 전에는 기다린 시간 */
type Said = { line: Line; note: Note | null; typed: number; age: number };

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const mix = (a: number[], b: number[], k: number) =>
  `rgb(${a.map((from, i) => Math.round(from + (b[i] - from) * k)).join(',')})`;

export class RaceView {
  private _clock = 0;
  private _x = 60;
  private _span = VIEW_W; // 화면에 담긴 길의 너비
  private _spot = { on: 0, x: 0, y: 0 }; // 싸우는 둘만 밝게 비추는 정도와 자리
  private _long = false; // 폰처럼 길쭉한 화면
  private _sink = 0; // 길쭉한 화면에서 해설 칸이 맨 아래로 내려간 정도 0~1
  private _tall = VIEW_H; // 확대하지 않았을 때 화면에 담기는 높이
  private _y = 0;
  private _zoom = 1.25;
  private _kick = 0; // 순간적으로 확 다가오는 정도
  private _shake = 0;
  private _flash = 0;
  private _streaks = 0; // 집중선
  private _look: Look | null = null;
  private _bits: Bit[] = [];
  private _pops: Pop[] = [];
  private _board: Runner[] = []; // 화면에 보이는 순위. 앞서거니 뒤서거니 할 때 깜빡이지 않게 조금 늦게 따라간다
  private _boardLeft = 0;
  private _boardFall = 0; // 순위표가 떨어진 뒤 흐른 시간. 0 이면 제자리에 있다
  private _rows = new Map<Runner, number>();
  private _icons: { top: Runner; thing: string; left: number }[] = [];
  private _bolts: { x: number; y: number; life: number }[] = [];
  private _said: Said[] = []; // 화면에 떠 있는 해설. 새 말은 아래에서 올라오고, 두 줄을 넘으면 맨 위가 밀려난다
  private _queue: Said[] = []; // 아직 말하지 못한 해설
  private _rise = 0; // 밀려 올라가는 중이면 1 에서 0 으로
  private _count = { n: 3, life: 0 };
  private _cheer = 0;
  private _moves = new Map<Runner, Move>();
  private _title: { text: string; age: number; color: string } | null = null; // 비기의 이름
  private _slash: { from: number; to: number; y: number; age: number } | null = null; // 일섬이 지나간 자리
  private _beat = 0;
  private _beatLeft = 0;
  private _heart = 0;
  private _quiet = false;
  private _doneFor = 0;
  private _glare: { top: Runner; age: number } | null = null;
  /** 화면을 가르는 필살기 이름 */
  private _cut: { text: string; name: string; colors: [string, string]; age: number } | null = null;
  /** 맞은 자리의 번쩍임과, 친 사람 색으로 긋는 날아간 길 */
  /** 변신한 사람들. 변하는 순간 모두 멈추므로 시간은 따로 잰다 */
  private _warp: { age: number; list: { top: Runner; rank: number; pop: number }[] } | null = null;
  /** 터널 안이 캄캄해지고 나서 흐른 시간 */
  private _dark = -1;
  private _rings: { x: number; y: number; r: number; age: number }[] = [];
  /** 충격이 닿기를 기다리는 사람들. 가까운 사람부터 팡 터진다 */
  private _booms: { top: Runner; wait: number; power: number }[] = [];
  private _hits: {
    top: Runner;
    by: Runner | null;
    x: number;
    y: number;
    way: number;
    color: string;
    power: number;
    age: number;
  }[] = [];
  /** 맞아서 찌그러진 몸 */
  private _dents = new Map<Runner, { power: number; age: number }>();
  private _shouts: { top: Runner; text: string; left: number }[] = [];
  private _feels = new Map<Runner, { face: Face; left: number }>();
  private _tilt = 0; // 길이 기운 정도. 0~1
  private _brink = 0; // 골 한 걸음 앞에서 숨을 멈춘 시간
  private _prize = { first: 1, last: 1 };
  private _bodies = new Map<string, Art>();
  private _trainArt = makeTrain();
  private _planetArt = makePlanet();
  private _cloudArt = makeCloud();

  constructor(
    private _sim: RaceSim,
    private _sfx: BattleSfx,
    private _image: (name: string) => CanvasImageSource | undefined
  ) {
    this._say({ text: `${_sim.order.length}명이 달려요!`, level: 0 });
    this._talkOn(0);
  }

  setPrize(first: number, last: number) {
    this._prize = { first, last };
  }

  private _wins = (rank: number) => rank >= this._prize.first && rank <= this._prize.last;

  // ---------------------------------------------------------------- 사건에 반응하기

  // 큰일을 겪은 사람의 순위를 적어 두었다가, 크게 바뀌면 머리 위에 보여 준다.
  private _mark(event: RaceEvent) {
    const big = ['struck', 'mount', 'board', 'blast', 'impact', 'stomp', 'crash', 'zap', 'charged', 'cut'];
    const note = event.type === 'note' && !event.minor;
    if (!note && !big.includes(event.type)) return;
    const tops = 'tops' in event ? event.tops : 'top' in event && event.top ? [event.top] : [];
    tops.forEach((top) => {
      const at = this._sim.order.indexOf(top);
      if (at >= 0 && !this._moves.has(top)) this._moves.set(top, { from: at, now: at, age: 0 });
    });
  }

  /** 지금 머리 위에 띄울 순위 변화. 많이 바뀐 순서로 넷까지 */
  private _jumps() {
    return [...this._moves]
      .filter(([, move]) => move.age > 0.7 && Math.abs(move.from - move.now) >= 4)
      .sort((a, b) => Math.abs(b[1].from - b[1].now) - Math.abs(a[1].from - a[1].now))
      .slice(0, 4);
  }

  handle(event: RaceEvent) {
    this._mark(event);
    const key = noteKey(event, this._sim);
    if (key) this._note(key, event);
    else {
      const line = talk(event, this._wins);
      if (line) this._say(line);
    }
    switch (event.type) {
      case 'count':
        this._count = { n: event.n, life: COUNT_LIFE };
        this._sfx.count(event.n);
        if (event.n > 0) {
          this._sfx.heart();
          this._jolt(0.12, 0.03);
        } else {
          this._sfx.bang();
          this._sfx.cheer(0.5);
          this._jolt(0.25, 0.12);
          this._sim.tops.forEach((top) => this._dust(top, 5));
        }
        break;
      case 'scuffle':
        // 치는 것은 bump 가 따로 알린다.
        if (!['shove', 'punch'].includes(event.kind)) this._sfx.slip();
        this._dust(event.top, 4);
        if (event.kind === 'train') this._watch(event.top, 1.4, 1.6, 2);
        if (event.kind === 'lifted') this._shout(event.top, 'lifted');
        break;
      case 'bump':
        this._smack(event.top, event.by, event.power);
        this._feel(event.top, 'hurt', 0.4 + event.power * 0.3);
        break;
      case 'tap':
        // 스친 것은 살짝 눌리고 팅 소리만. 자주 나므로 글도 별도 없다.
        for (const one of [event.top, event.by])
          if (one && !this._dents.has(one)) this._dents.set(one, { power: 0, age: 0 });
        this._burst(event.top.x, event.top.y, 10, 3, ['#ffffff', GOLD], 60);
        this._sfx.hit(3);
        break;
      case 'tread':
        this._dents.set(event.top, { power: 4, age: 0 });
        this._dust(event.top, 3);
        this._sfx.hit(6);
        break;
      case 'pile':
        this._sfx.crumble();
        this._popAt(event.top.x, event.top.y - 46, '우당탕!', GOLD);
        this._jolt(0.7, 0.04);
        break;
      case 'plow':
        this._dust(event.top, event.ahead ? 8 : 4);
        break;
      case 'surge':
        this._sfx.launch();
        this._dust(event.top, 8);
        break;
      case 'title': {
        const { id, title, name } = event;
        this._cut = { text: title, name, colors: ART_COLORS[id], age: 0 };
        this._sfx.slash();
        break;
      }
      case 'stunt': {
        // 게임이라서 되는 일이니 크게 보여 준다: 번쩍하는 사이 이미 변해 있고, 앞사람들이 놀라 굳는다.
        this._hurry();
        const { tops } = event;
        this._warp = { age: 0, list: tops.map((top) => ({ top, rank: this._sim.order.indexOf(top), pop: 0 })) };
        this._sim.order.forEach((one) => !tops.includes(one) && this._feel(one, 'scared', 1.1));
        this._sfx.boom();
        this._sfx.crown(3);
        this._sfx.cheer(0.7);
        this._cheer = 1;
        this._flash = 0.8;
        this._jolt(0.3, 0.05);
        for (const top of tops)
          this._burst(top.x, top.y, 14, 30 / Math.sqrt(tops.length), ['#ffffff', GOLD, this._dress(top).color], 190);
        if (tops.length === 1) this._watch(tops[0], 1.7, 1.2, 4);
        else this._look = { ...this._around(tops, 1.5), left: 1.2, level: 4 };
        break;
      }
      case 'shock': {
        const { x, y, power, hit } = event;
        this._rings.push({ x, y, r: power > 1 ? 105 : 60, age: 0 });
        hit.forEach((one) => this._booms.push({ top: one.top, wait: 0.05 + one.far * 0.2, power: 1 }));
        break;
      }
      case 'tunnel':
        if (event.step === 'dark') {
          this._dark = 0;
          this._look = null;
          this._queue = [];
          this._said = [];
          this._sfx.hush(true);
        } else if (event.step === 'out') {
          this._sfx.launch();
          this._jolt(0.5, 0.04);
          this._sim.tops.forEach((top) => this._feel(top, 'scared', 2.4));
        }
        break;
      case 'aim': {
        const { top, from, to } = event;
        const zoom = Math.max(
          this._long ? FAR_TALL : FAR,
          Math.min(1.35, (this._span * this._zoom) / (to - from + 210))
        );
        // 이름이 걷히는 순간 바로 넓은 화면으로 바꾼다. 천천히 물러나면 베는 사람이 화면 밖에 있다.
        this._look = { x: (from + to) / 2, y: top.y, zoom, left: 2.4, level: 4 };
        Object.assign(this, { _x: (from + to) / 2, _y: top.y, _zoom: zoom });
        break;
      }
      case 'spurt': {
        // 뒤에서 치고 나오는 까닭이 보이게 한다.
        const gap = (this._sim.order[0]?.x ?? 0) - event.top.x;
        if (gap > 0 && gap < 200 && !event.top.dummy) {
          this._popAt(event.top.x, event.top.y - 44, '스퍼트!', '#8ff0ff');
        }
        this._dust(event.top, 6);
        break;
      }
      case 'glare':
        this._glare = { top: event.top, age: 0 };
        this._sfx.hush(true);
        this._hurry();
        break;
      case 'draw':
        this._watch(event.top, 1.5, GLARE + CUTIN + 0.6, 4);
        break;
      case 'slash':
        this._sfx.slash();
        this._slash = { from: event.from, to: event.to, y: event.top.y, age: 0 };
        // 벤 자리마다 하나씩 번쩍인다.
        event.hit.forEach((top, i) => this._booms.push({ top, wait: 0.35 + i * 0.1, power: 2 }));
        this._flash = 0.7;
        break;
      case 'cut':
        this._sfx.boom();
        if (this._slash)
          this._rings.push({ x: (this._slash.from + this._slash.to) / 2, y: this._slash.y, r: 190, age: 0 });
        this._sfx.cheer(0.6);
        this._cheer = 1;
        this._jolt(0.3, 0.04);
        break;
      case 'art': {
        const { step, top, id } = event;
        if (step === 'chant') {
          this._watch(top, 1.5, GLARE + CUTIN + 0.6, 4);
        } else if (step === 'fail') {
          this._sfx.fall();
          this._watch(top, 1.5, 1.7, 4);
          this._pop(top, '피식…', '#ffffff');
          this._feel(top, 'blush', 5);
        } else {
          this._sfx.slash();
          this._sfx.boom();
          this._cheer = 1;
          this._look = null;
          this._watch(top, 1, 3.4, 4);
          this._flash = 0.7;
          this._jolt(0.3, 0.04);
          this._burst(top.x, top.y, 12, 60, ART_COLORS[id], 190);
        }
        break;
      }
      case 'stir': {
        const { end, x, y } = event;
        this._look = { x, y, zoom: 1.35, left: end ? 1.6 : 4.3, level: 4 };
        if (!end) {
          this._sfx.chime();
          this._cheer = 1;
        } else if (['fake', 'bundle'].includes(end)) {
          this._sfx.fall();
          this._jolt(0.25, 0.03);
        } else {
          this._sfx.save();
          this._cheer = 1;
          this._burst(x, y, 20, 50, ['#7fce8a', '#e9f8dc', GOLD], 150);
        }
        break;
      }
      case 'goof':
        this._sfx.chime();
        this._watch(event.top, 1.5, 1.7, 3);
        break;
      case 'shot':
        this._sfx.launch();
        this._watch(event.kind === 'cannon' ? event.by : event.top, 1.15, 2, 2);
        break;
      case 'special':
        this._sfx.banner();
        if (event.id === 'board') this._boardFall = 0.001;
        if (event.id !== 'gate') this._watch(event.top, 1.05, 2.8, 2);
        break;
      case 'splash':
        this._sfx.crumble();
        this._burst(event.x, event.y, 6, 46, ['#ffffff', '#9fe0f5', '#5aa9f0'], 170);
        this._jolt(0.2, 0);
        break;
      case 'bang':
        this._sfx.boom();
        this._explode(event.x, event.y, 28);
        this._jolt(0.25, 0);
        break;
      case 'trip':
        this._sfx.slip();
        this._dust(event.top, 6);
        break;
      case 'clash': {
        const { step, move, top, by } = event;
        if (step === 'go') {
          this._watch(move === 'block' ? by : top, 1.5, 2.6, 3);
          break;
        }
        const down = step === 'hit' && move !== 'block' ? top : by;
        const big = step === 'hit' && move === 'smash';
        this._feel(down, 'hurt', 1.8);
        if (move !== 'hug') this._feel(down === top ? by : top, 'joy', 1.8);
        if (big)
          this._shouts = []; // 글러브가 보이도록 말풍선은 걷는다.
        else if (step === 'hit' && move in SHOUTS) this._shout(top, move);
        this._smack(down, down === top ? by : top, step === 'hit' && move === 'punch' ? 2 : 3);
        this._sfx.fall();
        this._jolt(big ? 1.2 : step === 'hit' && move === 'punch' ? 0.35 : 0.9, big ? 0.1 : 0.05);
        if (big) {
          this._sfx.boom();
          this._flash = Math.max(this._flash, 0.45);
          this._burst(down.x, down.y, 14, 26, ['#ffffff', GOLD, '#ff4a52'], 210);
        }
        this._dust(down, 12);
        const words: Record<ClashMove, string> = {
          punch: '퍽!',
          smash: '펑!',
          throw: '휘익!',
          pull: '휙!',
          hug: '와락!',
          block: '우당탕!',
        };
        if (big) this._popAt(down.x + 14, down.y - 62, words.smash, GOLD);
        else this._pop(down, step === 'hit' ? words[move] : '헛!', step === 'hit' ? GOLD : '#ffffff');
        break;
      }
      case 'bog':
        this._sfx.crumble();
        this._watch(event.top, 1.35, 2.2, 3);
        this._shout(event.top, 'bog');
        break;
      case 'hill':
      case 'mines':
        this._sfx.crumble();
        break;
      case 'blast':
        this._sfx.boom();
        this._explode(event.x, event.y, 26);
        this._popAt(event.x, event.y - 34, '쾅!', '#ff8a3c');
        this._jolt(0.25, 0);
        break;
      case 'cloud':
        this._sfx.tick(1);
        break;
      case 'zap':
      case 'charged':
        this._sfx.zap();
        this._flash = 0.3;
        this._bolts.push({ x: event.top.x, y: event.top.y, life: 0.28 });
        this._pop(event.top, event.type === 'zap' ? '찌릿!' : '충전!', '#fff27a');
        this._burst(event.top.x, event.top.y, 10, 12, ['#fff', '#fff27a'], 110);
        break;
      case 'call':
        this._sfx[event.kind === 'dino' ? 'roar' : 'horn']();
        this._watch(event.top, 1.2, 3.2, 2);
        break;
      case 'mount':
        this._sfx.banner();
        this._sfx.cheer();
        this._cheer = 1;
        break;
      case 'stomp':
        this._sfx.hit(13);
        this._pop(event.top, '납작!', '#8be36a');
        this._smack(event.top, event.by, 2);
        this._dust(event.top, 9);
        break;
      case 'crash':
        this._sfx.hit(15);
        this._pop(event.top, '빵!', '#7fb4ff');
        this._smack(event.top, event.by, 2);
        this._burst(event.top.x, event.top.y, 12, 10, ['#fff', '#7fb4ff'], 110);
        break;
      case 'thrown':
        this._sfx.launch();
        break;
      case 'bonk':
        this._sfx.hit(9);
        this._pop(event.top, '쿵!', '#ffffff');
        this._smack(event.top, event.by, 2);
        this._dust(event.top, 7);
        break;
      case 'steal':
        this._sfx.crown(3);
        this._streaks = 1;
        this._watch(event.top, 1.4, 1.6, 3);
        break;
      case 'planet':
        this._sfx.whistle();
        if (this._sim.order[this._sim.finished]) this._shout(this._sim.order[this._sim.finished], 'planet');
        this._look = { x: event.x, y: event.y, zoom: 1.05, left: PLANET_WARN + 1.2, level: 2 };
        break;
      case 'impact':
        this._sfx.boom();
        this._sfx.crumble();
        this._flash = 0.45;
        this._explode(event.x, event.y, 70);
        this._popAt(event.x, event.y - 62, '콰광!', '#ff5a3c');
        this._jolt(0.8, 0.08);
        break;
      case 'scene':
        this._open(event.scene, event.top);
        break;
      case 'struck': {
        const [word, color] = POPS[event.effect];
        this._pop(event.top, word, color);
        this._burst(event.top.x, event.top.y, 12, 8, ['#fff', color], 90);
        if (event.thing) this._smack(event.top, null, 2);
        if (event.effect === 'shock') this._sfx.zap();
        else if (event.effect === 'rush' || event.effect === 'first') this._sfx.crown(2);
        else if (event.effect === 'up' || event.effect === 'fore' || event.effect === 'float') this._sfx.launch();
        else if (event.thing) this._sfx.hit(12);
        else this._sfx.slip();
        break;
      }
      case 'thud':
        this._sfx.crumble();
        this._explode(event.x, event.y, 6);
        break;
      case 'stretch':
        this._sfx.banner();
        this._sfx.cheer(0.5);
        this._cheer = 1;
        break;
      case 'half':
        this._sfx.banner();
        this._sfx.cheer(0.6);
        this._cheer = 1;
        break;
      case 'brink':
        this._brink = 0.6;
        this._queue = []; // 골인 다음 말은 당첨자여야 한다
        this._streaks = 1;
        break;
      case 'goal':
        // 죽여 둔 소리를 먼저 되살려야 터지는 소리가 다 들린다.
        this._sfx.hush(false);
        this._quiet = false;
        this._brink = 0;
        this._sfx.boom();
        this._sfx.cheer(0.9);
        this._cheer = 1;
        this._flash = 0.7;
        this._jolt(0.5, 0.14);
        this._title = { text: '골인!', age: 0, color: GOLD };
        break;
      case 'lead':
        // 순위판이 먼저 알려 주므로, 크게 떠드는 것은 마지막 직선에서만.
        if (event.level < 3) break;
        this._sfx.crown(3);
        this._sfx.cheer(0.6);
        this._cheer = 1;
        this._streaks = 0.8;
        this._watch(event.top, 1.45, 1.1, 3);
        this._pop(event.top, '역전!', GOLD);
        break;
      case 'out':
        // 첫 사람이 결승 테이프를 끊는다.
        if (event.rank === 1)
          for (let y = 0; y <= DEPTH; y += 16) this._burst(this._sim.goal, y, 14, 7, ['#ff3b5c', '#ffffff', GOLD], 150);
        this._sfx.crown(this._wins(event.rank) ? 3 : 0);
        this._cheer = 1;
        if (this._wins(event.rank))
          this._burst(event.top.x, event.top.y, 20, 40, [GOLD, '#ff5a8a', '#6ee7ff', '#8be36a'], 130);
        break;
      case 'done':
        this._sfx.win();
        this._sfx.cheer(0.7);
        this._jolt(0.3, 0.08);
        break;
    }
  }

  // 새 장면이 열린다. 카메라는 여기서 한 번만 다가가고, 장면이 끝날 때까지 그대로 있는다.
  private _open(scene: Scene, top?: Runner) {
    if (scene.kind === 'world') {
      this._sfx.banner();
      if (scene.world.screen === 'tilt') this._sfx.crumble();
      if (scene.world.effect === 'up') this._shake = Math.max(this._shake, 0.4);
      if (top && (scene.world.trick === 'king' || scene.world.trick === 'only'))
        this._watch(top, 1.2, scene.world.time, 2);
      return;
    }
    if (!top) return;
    if (scene.kind === 'skit') {
      const [word, color] = POPS[scene.skit.effect];
      this._pop(top, word, color);
      this._sfx.chime();
      if (scene.skit.icon) this._icons.push({ top, thing: scene.skit.icon, left: 1.5 });
      this._watch(top, 1.3, 2, 2);
      return;
    }
    if (scene.way === 'eat') this._icons.push({ top, thing: scene.thing, left: 0.6 });
    if (scene.way === 'fall' || scene.way === 'rain' || scene.way === 'snatch') this._sfx.whistle();
    else if (scene.way === 'dash' || scene.way === 'herd' || scene.way === 'oncoming') this._sfx.horn();
    else if (scene.way === 'throw') this._sfx.launch();
    else this._sfx.chime();
    this._watch(top, scene.way === 'rain' || scene.way === 'herd' ? 1 : 1.2, 2.6, 2);
  }

  // 새로 벌어진 일은 바로 말한다. 한가할 때 하는 말은 밀린 말이 없을 때만.
  /** 화면에 뜬 말은 끝까지 읽게 두고, 새 말은 그 아래에 이어 붙인다. */
  private _say(line: Line, note: Note | null = null) {
    // 한가할 때 하는 말은 밀린 말이 있으면 하지 않는다.
    const quiet = this._said[this._said.length - 1]?.age ?? 9;
    if (line.level < 2 && (this._queue.length > 0 || quiet < 3.6)) return;
    const said = { line, note, typed: 0, age: 0 };
    // 큰일은 밀려 있는 작은 결과보다 먼저 말한다.
    const at = line.level > 1 && !note ? this._queue.findIndex((other) => other.note !== null) : -1;
    if (at < 0) this._queue.push(said);
    else this._queue.splice(at, 0, said);
  }

  private _note(key: string, event: RaceEvent) {
    const tops = 'tops' in event ? event.tops : 'top' in event && event.top ? [event.top] : [];
    const same = [...this._said, ...this._queue].find((said) => said.note?.key === key);
    if (!same?.note) {
      const note = { key, event, tops: [...tops] };
      this._say(tell(note), note);
      return;
    }
    const { note } = same;
    note.tops.push(...tops.filter((top) => !note.tops.includes(top)));
    // 이미 말한 줄이면 사람 수만 고친다.
    const whole = same.typed >= same.line.text.length;
    same.line = tell(note);
    if (whole) same.typed = same.line.text.length;
  }

  // 큰일 앞에서는 밀린 말을 버린다. 지금 나오는 말은 이 사람 이야기여야 한다.
  private _hurry() {
    this._queue = [];
    this._said.forEach((said) => (said.age = Math.max(said.age, 3)));
  }

  private _watch(top: Runner, zoom: number, left: number, level: number) {
    if (this._look && this._look.level > level) return;
    this._look = { top, x: top.x, y: top.y, zoom, left, level };
  }

  /** 여럿을 한 화면에 담는 자리와 배율 */
  private _around(tops: Runner[], most: number) {
    const xs = tops.map((top) => top.x);
    const [from, to] = [Math.min(...xs), Math.max(...xs)];
    const zoom = Math.min(most, (this._span * this._zoom) / (to - from + 150));
    return { x: (from + to) / 2, y: DEPTH / 2, zoom };
  }

  // 작은 부딪힘은 찌그러짐·불꽃·선·소리로만 보여 준다. 화면까지 흔들면 큰일이 묻힌다.
  private _smack(top: Runner, by: Runner | null, power: number) {
    const way = by
      ? Math.atan2((top.y - by.y) * 0.5, Math.max(4, Math.abs(top.x - by.x)) * Math.sign(top.x - by.x || 1))
      : 0;
    const color = by ? this._dress(by).color : '#ffffff';
    this._hits.push({ top, by, x: top.x - Math.cos(way) * 7, y: top.y, way, color, power, age: 0 });
    this._dents.set(top, { power, age: 0 });
    this._burst(top.x, top.y, 13, 6 + power * 7, ['#ffffff', GOLD, '#ff8a3c', color], 80 + power * 45);
    this._sfx.hit([0, 5, 10, 13][power]);
  }

  private _jolt(shake: number, kick: number) {
    this._shake = Math.max(this._shake, shake);
    this._kick = Math.max(this._kick, kick);
  }

  private _pop(top: Runner, text: string, color: string) {
    this._popAt(top.x, top.y - top.z - 26, text, color);
  }

  private _popAt(x: number, y: number, text: string, color: string) {
    // 여럿이 한꺼번에 당해도 글자는 하나만.
    if (this._pops.length < 1 || text === '역전!') this._pops.push({ x, y, text, color, age: 0 });
  }

  private _burst(x: number, y: number, z: number, count: number, colors: string[], speed: number) {
    for (let i = 0; i < count && this._bits.length < 420; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      this._bits.push({
        x,
        y,
        z,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v * 0.4,
        vz: v * (0.2 + Math.random() * 0.9),
        life: 0.35 + Math.random() * 0.5,
        color: pick(colors),
        size: 1 + Math.floor(Math.random() * 3),
        heavy: true,
      });
    }
  }

  private _explode(x: number, y: number, count: number) {
    this._burst(x, y, 4, count, ['#fff', GOLD, '#ff8a3c', '#e0402e'], count > 40 ? 190 : 130);
    for (let i = 0; i < count / 2; i++)
      this._bits.push({
        x: x + (Math.random() - 0.5) * count,
        y: y + (Math.random() - 0.5) * count * 0.4,
        z: 3,
        vx: (Math.random() - 0.5) * 40,
        vy: 0,
        vz: 20 + Math.random() * 50,
        life: 0.6 + Math.random() * 0.7,
        color: pick(['#4b4658', '#6d6880', '#908ba3']),
        size: 4 + Math.floor(Math.random() * 6),
        heavy: false,
      });
  }

  private _dust(top: Runner, count: number) {
    for (let i = 0; i < count; i++)
      this._bits.push({
        x: top.x - 4,
        y: top.y,
        z: top.z + 1,
        vx: -20 - Math.random() * 40,
        vy: (Math.random() - 0.5) * 14,
        vz: 8 + Math.random() * 26,
        life: 0.2 + Math.random() * 0.3,
        color: pick(['#e8cf9f', '#cfae78']),
        size: 1 + Math.floor(Math.random() * 3),
        heavy: false,
      });
  }

  // ---------------------------------------------------------------- 시간

  update(dt: number) {
    const sim = this._sim;
    this._clock += dt;
    this._count.life -= dt;
    this._brink -= dt;
    const { world } = this._sim;
    const steep = world?.rule.screen === 'tilt' && world.left > 0.4 && !this._sim.done ? 1 : 0;
    this._tilt += (steep - this._tilt) * Math.min(1, dt * 7);
    if (this._tilt < 0.002) this._tilt = 0;
    if (this._glare) {
      const before = this._glare.age;
      this._glare.age += dt;
      if (before < FLASH_AT && this._glare.age >= FLASH_AT) this._sfx.sheen();
      if (this._glare.age > GLARE) this._glare = null;
    }
    const fade = (value: number, speed: number) => Math.max(0, value - dt * speed);
    this._shake = fade(this._shake, 2.4);
    this._kick *= Math.exp(-7 * dt);
    this._flash = fade(this._flash, 5);
    this._streaks = fade(this._streaks, 1.2);
    if (this._slash && (this._slash.age += dt) > 1.8) this._slash = null;
    if (this._title && (this._title.age += dt) > 1.5) this._title = null;
    if (this._cut) {
      const before = this._cut.age;
      this._cut.age += dt;
      if (before < LAND_AT && this._cut.age >= LAND_AT) this._sfx.boom();
      if (this._cut.age > CUTIN) this._cut = null;
    }
    if (this._dark >= 0) {
      const before = this._dark;
      this._dark += dt;
      // 캄캄한 데서 퍽퍽 부딪히다가, 뚝 그치고 웃음소리가 난다.
      if (before < LAUGH_AT - 0.2 && Math.random() < dt * 9) this._sfx.hit(9);
      if (before < LAUGH_AT && this._dark >= LAUGH_AT) this._sfx.laugh();
      if (this._dark > DARK + 0.15) this._dark = -1;
    }
    this._rings.forEach((ring) => (ring.age += dt));
    this._rings = this._rings.filter((ring) => ring.age < 0.45);
    this._booms.forEach((boom) => {
      if ((boom.wait -= dt) > 0) return;
      this._smack(boom.top, null, boom.power);
      this._feel(boom.top, 'hurt', 0.5);
    });
    this._booms = this._booms.filter((boom) => boom.wait > 0);
    this._hits.forEach((hit) => (hit.age += dt));
    this._hits = this._hits.filter((hit) => hit.age < 0.4);
    this._shouts.forEach((shout) => (shout.left -= dt));
    this._shouts = this._shouts.filter((shout) => shout.left > 0);
    this._feels.forEach((feel, top) => (feel.left -= dt) < 0 && this._feels.delete(top));
    this._dents.forEach((dent, top) => (dent.age += dt) > DENT[dent.power] && this._dents.delete(top));
    if (this._warp) {
      const { _warp: warp } = this;
      warp.age += dt;
      warp.list = warp.list.filter(({ top }) => top.mood && top.mood.kind in STUNTS);
      for (const it of warp.list) {
        it.pop = fade(it.pop, 4);
        const rank = sim.order.indexOf(it.top);
        if (rank < it.rank) {
          // 한 명 제칠 때마다 머리 위 순위가 바뀐다.
          sim.order.slice(rank + 1, it.rank + 1).forEach((one) => this._feel(one, 'scared', 0.9));
          it.pop = 1;
          this._sfx.chime();
        }
        it.rank = rank;
      }
      if (warp.list.length === 0) this._warp = null;
    }
    const { art } = sim.show;
    if (art?.step === 'cast' && Math.random() < dt * 40) {
      const { top, id } = art;
      if (id === 'bloom') this._burst(top.x + Math.random() * 260, 64, 20, 2, ART_COLORS.bloom, 60);
      else this._burst(top.x - 6, top.y, 8, 2, ART_COLORS[id], 50);
    }
    this._cheer = fade(this._cheer, 0.6);
    if (sim.done) this._doneFor += dt;
    const slow = dt * sim.slow;
    this._pops.forEach((pop) => (pop.age += dt));
    this._pops = this._pops.filter((pop) => pop.age < 0.8);
    this._icons.forEach((icon) => (icon.left -= dt));
    this._icons = this._icons.filter((icon) => icon.left > 0);
    this._bolts.forEach((bolt) => (bolt.life -= dt));
    this._bolts = this._bolts.filter((bolt) => bolt.life > 0);
    this._bits.forEach((bit) => {
      bit.x += bit.vx * slow;
      bit.y += bit.vy * slow;
      bit.z = Math.max(0, bit.z + bit.vz * slow);
      if (bit.heavy) bit.vz -= 330 * slow;
      bit.life -= slow;
    });
    this._bits = this._bits.filter((bit) => bit.life > 0);
    if (sim.running && sim.time > 0)
      sim.tops.forEach((top) => {
        const fast = top.state === 'roll' || top.state === 'ride' || top.boost > 0;
        if (top.mood?.kind === 'float' || top.ride === 'held' || top.mood?.speed === 0) return;
        if ((fast || top.state === 'run') && Math.random() < slow * (fast ? 22 : 3)) this._dust(top, 1);
      });
    if (sim.planet && Math.random() < dt * 60) {
      const k = sim.planet.warn / PLANET_WARN;
      this._bits.push({
        x: sim.planet.x - 190 * k + (Math.random() - 0.5) * 30,
        y: sim.planet.y,
        z: 260 * k + 20 + Math.random() * 20,
        vx: -60,
        vy: 0,
        vz: 60,
        life: 0.5,
        color: pick([GOLD, '#ff8a3c', '#e0402e']),
        size: 3 + Math.floor(Math.random() * 5),
        heavy: false,
      });
    }

    if (this._boardFall > 0 && (this._boardFall += dt) > 6) this._boardFall = 0;
    this._boardLeft -= dt;
    if (this._boardLeft <= 0 || sim.done) {
      this._board = [...sim.order];
      this._boardLeft = 0.6;
    }
    this._board.forEach((top, i) => {
      const row = this._rows.get(top) ?? i;
      this._rows.set(top, row + (i - row) * Math.min(1, dt * 9));
    });
    this._moves.forEach((move, top) => {
      move.age += dt * sim.slow;
      if (move.age < 2.6) move.now = sim.order.indexOf(top);
      if (move.age > 4 || top.state === 'out') this._moves.delete(top);
    });
    this._talkOn(dt);
    this._sound(dt);
    this._film(dt);
  }

  private _talkOn(dt: number) {
    if (this._counting || this._glare || this._cut) return;
    this._rise = Math.max(0, this._rise - dt * 6);
    this._said.forEach((said) => (said.age += dt));
    this._queue.forEach((said) => (said.age += dt));
    const now = this._said[this._said.length - 1];
    if (now) {
      const before = Math.floor(now.typed);
      now.typed = Math.min(now.line.text.length, now.typed + dt * 55);
      if (Math.floor(now.typed) > before && before % 2 === 0) this._sfx.blip();
    }
    // 오래 밀린 작은 결과는 이미 지나간 일이라 버린다.
    this._queue = this._queue.filter((said) => said.age < (said.line.level > 2 ? 3 : 1.4));
    const [next] = this._queue;
    if (next) {
      // 밀려날 줄이 읽을 만큼 떠 있었고, 방금 한 말도 다 찍혔어야 다음 말을 올린다.
      if (now && now.age < (next.line.level === 3 ? 1 : 2.4)) return;
      this._queue.shift();
      // 밀려 올라가는 줄은 덜 찍혔어도 끝까지 보여 준다.
      if (now) now.typed = now.line.text.length;
      next.age = 0;
      this._said = [...this._said.slice(-1), next];
      this._rise = this._said.length > 1 ? 1 : 0;
    } else if (this._sim.running && !this._sim.show.fight && this._sim.time > 1 && (now?.age ?? 9) > 5.5) {
      const line = chatter(this._sim);
      if (line) this._say(line);
    }
  }

  private _sound(dt: number) {
    const sim = this._sim;
    // 칼을 뽑는 동안과 스쳐 지나간 직후에는 숨을 죽인다.
    const blade =
      this._slash !== null
        ? this._slash.age < 1.2
        : sim.tops.some((top) => top.mood?.kind === 'draw' || top.mood?.kind === 'chant' || top.mood?.kind === 'poke');
    // 대답을 기다리는 동안에도.
    const last = sim.stretch && !sim.done && sim.left > 0 && sim.left < 150;
    const quiet = sim.duel !== null || last || blade || (sim.show.stir?.age ?? 0) > 2.7;
    if (quiet !== this._quiet) this._sfx.hush(quiet);
    this._quiet = quiet;
    // 한 걸음 앞에서는 심장 소리마저 멎는다.
    if (this._brink > 0 || this._glare) return;
    if (quiet) {
      this._heart -= dt;
      if (this._heart <= 0) {
        this._sfx.heart();
        // 결승선이 가까울수록 빨라진다.
        this._heart = last ? 0.26 + sim.left / 700 : 0.42;
      }
      return;
    }
    if (!sim.running || sim.time < 0 || sim.done) return;
    this._beatLeft -= dt;
    if (this._beatLeft > 0) return;
    this._beatLeft += sim.stretch ? 0.1 : 0.125;
    this._sfx.beat(this._beat++, sim.stretch);
  }

  // 평소에는 앞쪽 무리를, 사건이 터지면 그 사람을, 결승선에서는 당첨을 다투는 둘을 비춘다.
  private _film(dt: number) {
    const sim = this._sim;
    this._sink += ((sim.running || sim.done ? 1 : 0) - this._sink) * Math.min(1, dt * 3);
    if (this._look) {
      this._look.left -= dt;
      if (this._look.top)
        Object.assign(this._look, { x: this._look.top.x, y: this._look.top.y - this._look.top.z * 0.6 });
      if (this._look.left <= 0) this._look = null;
    }
    const rest = sim.order.slice(sim.finished);
    // 출발선은 달릴 때 무리가 있을 자리에 둔다. 땅 하는 순간 화면이 옆으로 쏠리지 않는다.
    const ahead = this._span * 0.05;
    // 넓은 화면은 조금 물러나 해설 칸이 맨 윗줄을 가리지 않게 한다.
    let aim = { x: ahead, y: DEPTH / 2, zoom: Math.min(1.12, this._tall / 295) };
    // 골인하면 결과를 띄우기 전까지 당첨자를 크게 비춘다.
    const { first, last } = this._prize;
    const hero = sim.order[(first > 1 ? first : Math.min(last, sim.order.length)) - 1];
    if (sim.done && hero && this._doneFor < SAVOR) aim = { x: hero.x + 10, y: hero.y, zoom: 1.7 };
    else if (sim.done) aim = { x: this._sim.goal + 40, y: DEPTH / 2, zoom: 1 };
    else if (sim.duel) {
      const [a, b] = sim.duel;
      // 아랫줄 사람이 해설 칸 뒤로 들어가지 않을 만큼만 다가간다.
      const half = Math.abs(a.y - b.y) / 2;
      const room = Math.max(half / 0.24, (half + 50) / 0.38);
      aim = { x: (a.x + b.x) / 2 + 12, y: (a.y + b.y) / 2, zoom: Math.min(1.9, this._tall / room) };
    } else if (sim.time > 0 && rest.length > 0) {
      // 꼴찌부터 1위까지 되도록 한 화면에 담되, 1위가 가운데 언저리를 넘지 않게 한다. 밀려난 사람은 화면 끝에 이름이 남는다.
      const full = this._span * this._zoom;
      const lead = rest[0].x;
      const tail = rest[rest.length - 1].x;
      const zoom = Math.max(this._long ? FAR_TALL : FAR, Math.min(1.15, this._tall / 285, full / (lead - tail + 130)));
      const wide = full / zoom;
      // 자막 글자가 왼쪽에서 시작하므로 무리도 그 바로 위에 둔다. 카메라가 늦게 따라가는 만큼 앞서 잡는다.
      const chase = wide * 0.07 * Math.min(1, sim.time);
      const x = Math.max(lead - wide * 0.12, Math.min(lead + wide * 0.04, tail - 34 + wide / 2 - chase)) + chase;
      aim = { x: Math.min(sim.goal + 40, x), y: DEPTH / 2, zoom };
      // 변신한 사람은 다 풀릴 때까지 따라간다.
      if (this._warp) {
        const tops = this._warp.list.map(({ top }) => top);
        const all = this._around(tops, 1.15);
        aim = { x: all.x + wide * 0.1, y: tops.length > 1 ? all.y : tops[0].y, zoom: Math.max(zoom, all.zoom) };
      }
      // 필살기와 소동만 화면을 통째로 가져간다. 다른 일은 어둡게 둘러 짚어 줄 뿐, 카메라는 그대로 둔다.
      if (this._look?.level === 4)
        aim = { x: this._look.x + (this._look.top ? wide * 0.07 : 0), y: this._look.y, zoom: this._look.zoom };
    }
    const { fight } = sim.show;
    this._spot.on += ((fight ? 1 : 0) - this._spot.on) * Math.min(1, dt * 7);
    if (fight) Object.assign(this._spot, { x: (fight.by.x + fight.top.x) / 2, y: (fight.by.y + fight.top.y) / 2 });
    // 넓은 화면은 높이가 얕아, 많이 다가가면 해설 칸이 사람을 가린다.
    if (!sim.duel && !sim.done) aim.zoom = Math.min(aim.zoom, Math.max(1, this._tall / 255));
    const close = aim.zoom > this._zoom;
    this._zoom += (aim.zoom - this._zoom) * Math.min(1, dt * (sim.duel ? 4 : close ? 3.5 : 2));
    const ease = Math.min(1, dt * (this._look || sim.duel ? 5 : 4));
    this._x += (aim.x - this._x) * ease;
    this._y += (aim.y - this._y) * ease;
  }

  // ---------------------------------------------------------------- 그리기

  render(ctx: Ctx, width: number, height: number, ui: number, _theme: ColorTheme, winners: BattleWinner[]) {
    const wideAs = Math.max(250, Math.min(VIEW_W, (475 * width) / height));
    const tall = Math.max(VIEW_H, (wideAs * height) / width);
    const full = { w: (tall * width) / height, h: tall };
    const zoom = this._zoom * (1 + this._kick);
    const vw = full.w / zoom;
    const vh = full.h / zoom;
    this._span = vw;
    this._tall = tall;
    this._long = height > width * 1.3;
    const jitter = this._sim.duel ? 0 : this._shake * 4;
    const left = this._x - vw / 2 + Math.sin(this._clock * 71) * jitter;
    // 길의 아래쪽 끝은 늘 해설 칸 바로 위에 둔다. 다가갈 때만 그 사람이 가운데로 온다.
    const near = Math.max(0, Math.min(1, (zoom - 1.15) / 0.35));
    const desk = this._deskArea(width, height);
    const far = ROAD_END - ((desk.y - desk.size * 0.6) / height) * vh;
    let mid = ROAD + this._y - vh * 0.5;
    // 둘이 순위판 아래로 보이는 한, 나머지 사람도 해설 칸에 가리지 않게 길을 끌어올린다.
    const { duel } = this._sim;
    if (duel) mid = Math.max(mid, ROAD + Math.min(duel[0].y, duel[1].y) - vh * 0.3 - 34);
    let top = far * (1 - near) + Math.min(far, mid) * near;
    top += Math.cos(this._clock * 83) * jitter;
    const scale = width / vw;
    ctx.save();
    const base = ctx.getTransform();
    const screen = this._sim.duel || this._sim.done ? undefined : this._sim.world?.rule.screen;
    const over = screen === 'flip';
    if (over) {
      ctx.translate(0, height);
      ctx.scale(1, -1);
    }
    // 길이 기울면 땅째 돌린다. 앞쪽이 내려가고, 돌아간 모서리까지 땅을 넉넉히 그린다.
    const lean = () => {
      if (!this._tilt) return;
      // 앞선 사람이 해설 칸 뒤로 내려가지 않게 앞쪽을 축으로 돌린다.
      const y = (ROAD + DEPTH / 2 - top) * scale;
      ctx.translate(width * 0.6, y - height * 0.05 * this._tilt);
      ctx.rotate(TILT * this._tilt);
      ctx.scale(1 - 0.12 * this._tilt, 1 - 0.12 * this._tilt);
      ctx.translate(-width * 0.6, -y);
    };
    const pad = this._tilt ? Math.max(vw, vh) * 0.8 : 0;
    lean();
    ctx.scale(scale, scale);
    this._drawLand(ctx, left, top, vw, vh, pad);
    ctx.translate(-left, -top);
    this._drawRoad(ctx, left - pad, vw + pad * 2);
    this._drawActors(ctx, left - pad, vw + pad * 2);
    ctx.setTransform(base);
    const px = (x: number) => (x - left) * scale;
    const py = (y: number) => (over ? height - (ROAD + y - top) * scale : (ROAD + y - top) * scale);
    const dot = Math.max(1, Math.round((Math.min(width, height * 1.2) / 420) * Math.max(1, ui * 0.8)));

    this._drawBlade(ctx, width, height, px, py, scale);
    lean();
    this._drawSigns(ctx, px, py, scale);
    ctx.setTransform(base);
    if (this._flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.75, this._flash)})`;
      ctx.fillRect(0, 0, width, height);
    }
    if (this._streaks > 0 || this._sim.duel) this._drawStreaks(ctx, width, height, dot);
    if (screen) this._drawScreen(ctx, screen, width, height, px, py);
    lean();
    if (screen !== 'dark') this._drawNames(ctx, px, py, ui, width);
    this._pops.forEach((pop) => {
      const big = pop.text === '역전!' || pop.text === '콰광!';
      const size = ui * (big ? 44 : 24) * (1 + Math.max(0, 0.1 - pop.age) * 3);
      ctx.globalAlpha = Math.min(1, (0.8 - pop.age) * 5);
      this._name(ctx, pop.text, px(pop.x), py(pop.y) - pop.age * 26 * ui, size, pop.color);
      ctx.globalAlpha = 1;
    });
    ctx.setTransform(base);
    this._drawTrack(ctx, width, height, dot);
    this._drawBoard(ctx, width, height);
    this._drawTitle(ctx, width, height);
    this._drawGlare(ctx, width, height);
    this._drawCut(ctx, width, height);
    if (this._sim.done && this._doneFor > SAVOR) this._drawWinners(ctx, width, height, dot, winners);
    this._drawDark(ctx, width, height);
    if (!(this._sim.done && this._doneFor > SAVOR)) this._drawDesk(ctx, width, height);
    this._drawCount(ctx, width, height);
    ctx.restore();
  }

  // 팻말 글씨
  private _drawSigns(ctx: Ctx, px: (x: number) => number, py: (y: number) => number, scale: number) {
    const goal = Math.round(this._sim.goal);
    const write = (text: string, x: number, y: number, size: number, color: string) => {
      // 팻말은 1000칸마다 있어 대개 화면 밖이다. 기운 길까지 넉넉히 보고 건너뛴다.
      if (Math.abs(px(x) / ctx.canvas.width - 0.5) > 1.5) return;
      ctx.font = `bold ${size * scale}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(text, px(x), py(y));
    };
    const { tunnel } = this._sim;
    for (let left = 4; left >= 1; left--) {
      const x = goal - left * 1000;
      // 터널에 가려진 팻말
      if (tunnel && x > tunnel.x - 45 && x < tunnel.x + TUNNEL + 45) continue;
      write(`${left}00m`, x, -31, 10, INK);
    }
    write('결승', goal + 38.5, -65, 17, '#ffffff');
    const { gate } = this._sim.show;
    if (gate && gate.age === 0) write(gate.fooled > 0 ? '결슝' : '결승', gate.x + 38.5, -65, 17, '#ffffff');
  }

  // 화면 전체에 걸리는 눈속임
  // 칼을 뽑는 동안 위아래가 어두워지고, 지나간 자리에 선 하나가 남는다.
  // 비기의 이름. 붓으로 쓴 듯 기운 띠 위에 크게 뜬다.
  private _drawTitle(ctx: Ctx, width: number, height: number) {
    if (!this._title) return;
    const { text, age, color } = this._title;
    const size = Math.min(height * 0.11, (width * 0.86) / Math.max(5, text.length));
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1.5 - age) * 4);
    ctx.translate(width / 2, height * 0.19); // 하늘 자리라 선수를 가리지 않는다
    ctx.rotate(-0.05);
    const open = Math.min(1, age * 7);
    ctx.fillStyle = 'rgba(8, 4, 22, 0.82)';
    ctx.fillRect(-width * 0.6, -size * 0.85 * open, width * 1.2, size * 1.7 * open);
    ctx.fillStyle = color;
    for (const side of [-1, 1]) ctx.fillRect(-width * 0.6, side * size * 0.85 * open - 2, width * 1.2, 4);
    const pop = 1 + Math.max(0, 0.18 - age) * 4;
    ctx.scale(pop, pop);
    this._name(ctx, text, 0, 0, size, color);
    ctx.restore();
  }

  // 변신한 사람 뒤의 빛살과 잔상. 스퍼트의 흰 줄 세 개와는 급이 다르다는 것이 한눈에 보여야 한다.
  private _drawShine(ctx: Ctx, color: string, age: number) {
    ctx.save();
    const burst = Math.max(0, 1 - age / 0.8);
    if (burst > 0) {
      ctx.globalAlpha *= 0.85 * burst;
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2 + age * 1.5;
        const [x, y] = [Math.cos(angle), Math.sin(angle)];
        line(
          ctx,
          [x * 24, -14 + y * 24, x * (60 + (i % 2) * 34), -14 + y * (60 + (i % 2) * 34)],
          5,
          i % 2 ? GOLD : color
        );
      }
      ctx.globalAlpha /= 0.85 * burst;
    }
    ctx.globalAlpha *= Math.min(1, age * 2) * 0.75;
    for (let i = 0; i < 7; i++) {
      const long = 60 + ((i * 37 + this._clock * 260) % 70);
      line(ctx, [-14, -2 - i * 5.5, -14 - long, -2 - i * 5.5], 4.5 - Math.abs(i - 3) * 0.8, i % 2 ? '#ffffff' : color);
    }
    ctx.restore();
  }

  // 필살기 이름. 한 번 번쩍이고, 왼쪽에서 날아와 한가운데 박혔다가 오른쪽으로 빠져나간다.
  private _drawCut(ctx: Ctx, width: number, height: number) {
    if (!this._cut) return;
    const { text, name, colors, age } = this._cut;
    const out = Math.max(0, (age - (CUTIN - 0.16)) / 0.16);
    const size = Math.min(height * 0.2, (width * 0.8) / Math.max(5, text.length));
    ctx.save();
    ctx.globalAlpha = 1 - out ** 3;
    ctx.fillStyle = 'rgba(4, 2, 12, 0.86)';
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height * 0.46);
    ctx.rotate(-0.06);
    // 띠는 가운데서 위아래로 벌어지고, 그 위를 빛줄기가 오른쪽으로 달린다.
    const tall = size * 1.05 * Math.min(1, age / 0.1) * (1 - out);
    const band = ctx.createLinearGradient(-width * 0.6, 0, width * 0.6, 0);
    band.addColorStop(0, 'rgba(0, 0, 0, 0)');
    band.addColorStop(0.35, colors[0]);
    band.addColorStop(0.65, colors[0]);
    band.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(-width * 0.6, -tall, width * 1.2, tall * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    for (let i = 0; i < 16; i++) {
      const lane = ((i * 0.618) % 1) * 2 - 1;
      const at = ((i * 0.37 + this._clock * (2.4 + (i % 4))) % 1) * 1.6 - 0.8;
      ctx.fillRect(at * width, lane * tall * 0.94, width * (0.1 + (i % 3) * 0.06), Math.max(1, size * 0.02));
    }
    ctx.fillStyle = colors[1];
    for (const side of [-1, 1]) ctx.fillRect(-width * 0.6, side * tall - size * 0.03, width * 1.2, size * 0.06);
    const land = Math.min(1, age / LAND_AT);
    const jar = age > LAND_AT ? Math.max(0, 1 - (age - LAND_AT) / 0.22) : 0;
    const x = -(1 - land) * width * 0.95 + (age - LAND_AT) * width * 0.025 + out ** 2 * width;
    ctx.translate(0, Math.sin(age * 90) * jar * size * 0.07);
    ctx.transform(1, 0, -0.16, 1, 0, 0);
    const ghosts = land < 1 || out > 0 ? 4 : 0;
    for (let i = ghosts; i > 0; i--) {
      ctx.globalAlpha = 0.16 * (1 - out);
      this._name(ctx, text, x - i * size * 0.5, 0, size, colors[1]);
    }
    ctx.globalAlpha = 1 - out ** 3;
    const big = size * (1 + jar * 0.16);
    this._name(ctx, text, x, 0, big, '#ffffff');
    if (name) this._name(ctx, name, x, size * 0.74, size * 0.3, colors[1]);
    ctx.restore();
    const flash = Math.max(1 - age / 0.12, age > LAND_AT ? 0.75 - (age - LAND_AT) / 0.16 : 0);
    if (flash <= 0) return;
    ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 필살기 직전의 암전. 어둠 속 얼굴에서 안광이 가로로 터지고, 그제야 누구인지 드러난다.
  private _drawGlare(ctx: Ctx, width: number, height: number) {
    if (!this._glare) return;
    const { top, age } = this._glare;
    const r = Math.min(width * 0.3, height * 0.27);
    const x = width / 2;
    const y = height * 0.4;
    ctx.save();
    ctx.globalAlpha = Math.min(1, age / 0.1, (GLARE - age) / 0.12);
    ctx.fillStyle = '#020106';
    ctx.fillRect(0, 0, width, height);
    const image = this._image(top.name);
    drawFace(ctx, x, y, r, image, top.dummy, colorOf(top.hue, 82, 56), 'angry');
    const lit = Math.max(0, Math.min(1, (age - FLASH_AT) / 0.12));
    ctx.fillStyle = `rgba(2, 1, 6, ${0.93 - lit * 0.4})`;
    ctx.fillRect(0, 0, width, height);
    if (lit > 0) {
      const t = Math.min(1, (age - FLASH_AT) / 0.7);
      const power = Math.min(1, t * 9) * (1 - t) ** 1.4;
      ctx.globalCompositeOperation = 'lighter';
      const gleam = (gx: number, gy: number, long: number, thick: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(gx - long, gy);
        ctx.quadraticCurveTo(gx, gy, gx, gy - thick);
        ctx.quadraticCurveTo(gx, gy, gx + long, gy);
        ctx.quadraticCurveTo(gx, gy, gx, gy + thick);
        ctx.quadraticCurveTo(gx, gy, gx - long, gy);
        ctx.fill();
      };
      const eye = y + r * (image ? 0 : 0.06);
      for (const side of [-1, 1]) {
        const ex = x + (image ? 0 : r * 0.08) + side * r * (image ? 0.27 : 0.36);
        const glow = ctx.createRadialGradient(ex, eye, 0, ex, eye, r * 0.45);
        glow.addColorStop(0, `rgba(150, 225, 255, ${power})`);
        glow.addColorStop(1, 'rgba(60, 120, 255, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
        gleam(ex, eye, r * 2 * power, r * 0.5 * power, `rgba(120, 210, 255, ${power})`);
        gleam(ex, eye, r * 0.75 * power, r * 0.2 * power, '#ffffff');
        oval(ctx, ex, eye, r * 0.1 * Math.sqrt(power), r * 0.1 * Math.sqrt(power), '#ffffff');
      }
      // 화면을 가로지르는 한 줄기
      ctx.fillStyle = `rgba(190, 235, 255, ${power})`;
      ctx.fillRect(0, eye - r * 0.018 * power, width, r * 0.036 * power);
      ctx.globalCompositeOperation = 'source-over';
      this._name(ctx, top.name, x, y + r * 1.32, r * 0.34, 'white');
    }
    ctx.restore();
  }

  private _drawBlade(
    ctx: Ctx,
    width: number,
    height: number,
    px: (x: number) => number,
    py: (y: number) => number,
    scale: number
  ) {
    // 비기는 외울 때와, 영역이 펼쳐진 동안 어둡다.
    const { art } = this._sim.show;
    const lit = art && (art.step === 'chant' || art.id === 'domain') ? art.top : undefined;
    const top = this._sim.tops.find((one) => one.mood?.kind === 'draw') ?? lit;
    const slash = this._slash;
    if (this._spot.on > 0.02 && !top && !slash) {
      const { on, x, y } = this._spot;
      const { fight } = this._sim.show;
      const wide = 70 + (fight ? Math.abs(fight.top.x - fight.by.x) / 2 : 0);
      const at = [px(x), py(y) - 11 * scale] as const;
      const spot = ctx.createRadialGradient(...at, wide * 0.7 * scale, ...at, (wide + 70) * scale);
      spot.addColorStop(0, 'rgba(6, 4, 18, 0)');
      spot.addColorStop(1, `rgba(6, 4, 18, ${0.42 * on})`);
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, width, height);
    }
    if (!top && !slash) return;
    const dark = top ? 0.6 : Math.max(0, 0.35 - Math.max(0, (slash?.age ?? 0) - 1.2) * 2);
    const x = px(top ? top.x : (slash?.to ?? 0));
    const y = py((top ?? slash)?.y ?? 0) - 11 * scale;
    const light = ctx.createRadialGradient(x, y, 16 * scale, x, y, 120 * scale);
    light.addColorStop(0, 'rgba(6, 4, 18, 0)');
    light.addColorStop(1, `rgba(6, 4, 18, ${dark})`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, height);
    if (art?.step === 'cast' && lit) {
      // 영역의 경계가 바닥에 물결처럼 번진다.
      ctx.save();
      ctx.lineWidth = 2.4 * scale;
      for (let i = 0; i < 4; i++) {
        const wave = (this._clock * 0.6 + i / 4) % 1;
        ctx.globalAlpha = (1 - wave) * 0.8;
        ctx.strokeStyle = ART_COLORS.domain[i % 2];
        ctx.beginPath();
        ctx.ellipse(x, y + 11 * scale, wave * 230 * scale, wave * 80 * scale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!slash) return;
    // 한 줄기 선이 쫙 뻗어 나가 멈춘 동안 남아 있다가, 베인 사람들이 튀어 오를 때 얇아지며 사라진다.
    const thin = Math.max(0, 1 - Math.max(0, slash.age - 0.9) / 0.6);
    const from = px(slash.from) - 40 * scale;
    const to = from + (px(slash.to) + 30 * scale - from) * Math.min(1, slash.age / 0.16);
    for (const [wide, color] of [
      [13, 'rgba(143, 240, 255, 0.45)'],
      [5, '#ffffff'],
    ] as [number, string][]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(from, y + 3 * scale);
      ctx.quadraticCurveTo((from + to) / 2, y - wide * thin * scale, to, y - 3 * scale);
      ctx.quadraticCurveTo((from + to) / 2, y + wide * thin * scale * 0.3, from, y + 3 * scale);
      ctx.fill();
    }
  }

  private _drawScreen(
    ctx: Ctx,
    screen: string,
    width: number,
    height: number,
    px: (x: number) => number,
    py: (y: number) => number
  ) {
    const wash = (color: string, mode: GlobalCompositeOperation = 'source-over') => {
      ctx.globalCompositeOperation = mode;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
    };
    const cell = Math.max(2, Math.round(height / 220));
    // 자리는 정해 두고 시간만큼 흘려보낸다.
    const flow = (count: number, vx: number, vy: number, draw: (x: number, y: number, i: number) => void) => {
      for (let i = 0; i < count; i++) {
        const x = (i * 0.6180339 + this._clock * vx * (0.7 + (i % 5) * 0.15)) % 1;
        const y = (i * 0.7548776 + this._clock * vy * (0.7 + (i % 7) * 0.1)) % 1;
        draw((x < 0 ? x + 1 : x) * width, y * height, i);
      }
    };
    const ball = (x: number, y: number, r: number) => oval(ctx, x, y, r * cell, r * cell, '#ffffff');
    switch (screen) {
      case 'mono':
        wash('#808080', 'saturation');
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        flow(4, 0.9, 0, (x) => ctx.fillRect(x, 0, cell, height));
        break;
      case 'invert':
        wash('#ffffff', 'difference');
        break;
      case 'fog':
        wash('rgba(226, 230, 240, 0.72)');
        break;
      case 'snow':
        wash('rgba(210, 228, 255, 0.22)');
        flow(120, -0.35, 0.4, (x, y, i) => ball(x, y, 0.5 + (i % 3) * 0.5));
        break;
      case 'rain':
        wash('rgba(30, 44, 90, 0.32)');
        flow(110, -0.1, 1.9, (x, y) =>
          line(ctx, [x, y, x - cell * 0.6, y + cell * 7], cell * 0.7, 'rgba(190, 220, 255, 0.75)')
        );
        break;
      case 'space':
        wash('rgba(12, 8, 40, 0.5)');
        flow(70, 0.01, 0, (x, y, i) => {
          if (Math.sin(this._clock * 5 + i) > -0.4) ball(x, y * 0.8, 0.4 + (i % 2) * 0.4);
        });
        break;
      case 'disco': {
        const colors = ['255, 60, 140', '70, 120, 255', '255, 210, 60', '90, 230, 120'];
        const beat = Math.floor(this._clock * 4);
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = `rgba(${colors[(beat + i) % 4]}, 0.32)`;
          ctx.fillRect((i * width) / 4, 0, width / 4 + 1, height);
        }
        break;
      }
      case 'dark': {
        const lead = this._sim.order[this._sim.finished];
        const x = lead ? px(lead.x) : width / 2;
        const y = lead ? py(lead.y - 14) : height / 2;
        const light = ctx.createRadialGradient(x, y, height * 0.07, x, y, height * 0.2);
        light.addColorStop(0, 'rgba(6, 4, 18, 0)');
        light.addColorStop(1, 'rgba(6, 4, 18, 0.97)');
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, width, height);
        break;
      }
      case 'pixel': {
        const w = Math.round(width / (cell * 7));
        const h = Math.round(height / (cell * 7));
        const [small, art] = canvasOf(w, h);
        art.drawImage(ctx.canvas, 0, 0, w, h);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(small, 0, 0, width, height);
        ctx.imageSmoothingEnabled = true;
        break;
      }
      case 'credits': {
        wash('rgba(8, 6, 16, 0.72)');
        const size = height * 0.034;
        const words = [
          '끝',
          '',
          '출연',
          ...this._sim.order.map((top) => top.name),
          '',
          '소품  고등어',
          '다음 이 시간에',
        ];
        words.forEach((word, i) => {
          const y = height * 0.45 + i * size * 1.7 - (3.2 - (this._sim.world?.left ?? 0)) * height * 0.2;
          this._name(ctx, word, width / 2, y, i === 0 ? size * 1.8 : size, '#ffffff');
        });
        break;
      }
      case 'ad':
      case 'lag': {
        wash(screen === 'ad' ? 'rgba(20, 12, 50, 0.72)' : 'rgba(60, 60, 70, 0.6)');
        const dots = '.'.repeat(1 + (Math.floor(this._clock * 4) % 3));
        const text = screen === 'ad' ? '광고 보는 중' : `연결 중${dots}`;
        this._name(ctx, text, width / 2, height * 0.38, width * 0.08, screen === 'ad' ? GOLD : 'white');
        break;
      }
    }
  }

  private _drawLand(ctx: Ctx, ox: number, oy: number, w: number, h: number, pad: number) {
    const wide = w + pad * 2;
    const dusk = Math.max(0, Math.min(1, (this._sim.progress - 0.55) / 0.35));
    const horizon = ROAD - 34 - oy;
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    sky.addColorStop(0, mix([70, 150, 235], [70, 50, 120], dusk));
    sky.addColorStop(1, mix([190, 226, 250], [255, 170, 104], dusk));
    ctx.fillStyle = sky;
    ctx.fillRect(-pad, -pad, wide, horizon + 1 + pad);
    const gone = (thing: string) => this._sim.props.some((prop) => prop.thing === thing);
    if (!gone('해')) disc(ctx, w * 0.78, horizon - 78 + dusk * 52, 13, dusk > 0.5 ? '#ffd98a' : '#fff6c9');
    for (let i = 0; i < 9; i++) {
      const x = ((((i * 97 - ox * 0.12) % (w + 80)) + w + 80) % (w + 80)) - 50;
      const y = horizon - 60 - ((i * 53) % Math.max(40, horizon - 70));
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(x + 9, y, 5, 0, Math.PI * 2);
      ctx.arc(x + 17, y - 3, 7, 0, Math.PI * 2);
      ctx.arc(x + 26, y, 5, 0, Math.PI * 2);
      ctx.roundRect(x + 2, y - 1, 32, 6, 3);
      ctx.fill();
    }
    // 겹겹이 둥근 산
    [
      { far: 0.16, high: 34, color: mix([120, 168, 206], [132, 78, 132], dusk) },
      { far: 0.28, high: 20, color: mix([84, 134, 176], [92, 52, 112], dusk) },
    ].forEach(({ far, high, color }, i) => {
      if (i === 1 && gone('산')) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      const from = -Math.ceil(pad / 6) * 6;
      ctx.moveTo(from, horizon + 1);
      for (let x = from; x <= w + pad + 6; x += 6) {
        const at = x + ox * far + i * 90;
        ctx.lineTo(x, horizon - high - Math.sin(at * 0.031) * 11 - Math.sin(at * 0.073 + 1) * 5);
      }
      ctx.lineTo(w + pad + 6, horizon + 1);
      ctx.fill();
    });
    // 관중석. 큰일이 나면 펄쩍펄쩍 뛴다.
    ctx.fillStyle = '#3b3358';
    ctx.fillRect(-pad, horizon, wide, 30);
    const colors = ['#ff6b6b', '#ffd166', '#4ecb8f', '#6ec6ff', '#c792ea', '#f4f1de'];
    const empty = gone('관중') ? 0.8 : 0.16;
    for (let row = 0; row < 3; row++) {
      const y = horizon + 3 + row * 9;
      for (let x = -(((ox % 7) + 7) % 7) - Math.ceil(pad / 7) * 7; x < w + pad; x += 7) {
        const seat = Math.round((x + ox) / 7) * 7 + row * 31;
        const seed = Math.abs(Math.sin(seat * 12.9898) * 43758.5453) % 1;
        if (seed < empty) continue;
        const hop =
          Math.max(0, Math.sin(this._clock * (5 + seed * 5 + this._cheer * 9) + seed * 9)) * (1 + this._cheer * 3);
        slab(ctx, x + 1, y + 3.4 - hop, 5, 5.2, colors[Math.floor(seed * 97) % colors.length], 2.5);
        oval(ctx, x + 3.5, y + 1.4 - hop, 3, 2.7, '#ffe0bd');
      }
    }
    ctx.fillStyle = '#efe9ff';
    ctx.fillRect(-pad, horizon + 30, wide, 2);
    ctx.fillStyle = mix([92, 176, 88], [104, 122, 70], dusk);
    ctx.fillRect(-pad, horizon + 32, wide, Math.max(0, h - horizon) + pad);
  }

  private _drawRoad(ctx: Ctx, ox: number, w: number) {
    const sim = this._sim;
    ctx.fillStyle = '#c99a5f';
    ctx.fillRect(ox, ROAD - 4, w, ROAD_END - ROAD + 4);
    for (let x = Math.floor(ox / 23) * 23; x < ox + w; x += 23)
      for (let i = 0; i < 4; i++)
        slab(ctx, x + ((i * 37) % 19), ROAD + 6 + ((i * 47 + x) % (DEPTH - 6)), 6, 1.4, '#bd8e54', 0.7);
    ctx.fillStyle = '#f7ead0';
    ctx.fillRect(ox, ROAD - 5, w, 2);
    ctx.fillRect(ox, ROAD_END - 2, w, 2);

    sim.bogs.forEach((bog) => {
      const r = Math.min(1, bog.age / 0.45);
      const y = ROAD + bog.y;
      oval(ctx, bog.x, y, 36 * r, 16 * r, '#5b4a2c');
      oval(ctx, bog.x, y + 1, 32 * r, 13 * r, '#3f4a26');
      for (let i = 0; i < 4; i++) {
        const t = (this._clock * 0.7 + i / 4) % 1;
        const size = 3.4 * r * Math.sin(t * Math.PI);
        oval(ctx, bog.x + Math.sin(i * 2.4) * 21, y + Math.cos(i * 3.1) * 6, size, size * 0.8, '#6f7f3c');
      }
    });
    sim.craters.forEach((crater) => {
      oval(ctx, crater.x, ROAD + crater.y, 31, 12, '#7c5a38');
      oval(ctx, crater.x, ROAD + crater.y + 1.5, 25, 8.5, '#4e3826');
    });
    if (sim.tunnel) {
      // 시커먼 터널 입구. 달리는 사람 뒤에 깔린다.
      const y = (ROAD + ROAD_END) / 2 - 26;
      oval(ctx, sim.tunnel.x, y, 32, 104, INK);
      oval(ctx, sim.tunnel.x, y, 28, 99, '#8d8597');
      oval(ctx, sim.tunnel.x, y, 21, 88, '#08060f');
    }
    // 땅이 솟은 만큼 길을 밀어 올리고, 앞쪽에 흙 단면을 드러낸다.
    sim.hills.forEach((hill) => {
      if (hill.x + hill.w < ox || hill.x - hill.w > ox + w) return;
      const xs = Array.from({ length: 33 }, (_, i) => hill.x + hill.w * (i / 16 - 1));
      const band = (from: number, to: number, fixed: boolean, fill: string | CanvasGradient) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        xs.forEach((x) => ctx.lineTo(x, from - sim.ground(x)));
        for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(xs[i], to - (fixed ? 0 : sim.ground(xs[i])));
        ctx.fill();
      };
      const slope = ctx.createLinearGradient(hill.x - hill.w, 0, hill.x + hill.w, 0);
      ['#c99a5f', '#dcb076', '#c99a5f', '#ac7f48', '#c99a5f'].forEach((color, i) => slope.addColorStop(i / 4, color));
      band(ROAD - 4, ROAD_END, false, slope);
      band(ROAD - 5, ROAD - 3, false, '#f7ead0');
      band(ROAD_END, ROAD_END, true, '#6b4a2c');
      band(ROAD_END, ROAD_END + 3, false, '#8a6440');
    });

    const stripe = (x: number, cols: number) => {
      for (let i = 0; i < cols; i++)
        for (let y = 0; y < ROAD_END - ROAD + 2; y += 6) {
          ctx.fillStyle = (y / 6 + i) % 2 ? '#ffffff' : INK;
          ctx.fillRect(x + i * 6, ROAD - 3 + y, 6, 6);
        }
    };
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(10, ROAD - 3, 3, ROAD_END - ROAD + 2);
    const goal = Math.round(sim.goal);
    stripe(goal + 4, 3);
    if (sim.finished === 0) {
      // 결승 테이프
      slab(ctx, goal - 1, ROAD - 16, 5, ROAD_END - ROAD - 2, INK, 1.5);
      for (let y = ROAD - 15; y < ROAD_END - 20; y += 8)
        slab(ctx, goal, y, 3, 8, (y - ROAD + 15) % 16 ? '#ffffff' : '#ff3b5c', 0);
    }
    // 남은 거리 팻말
    for (let left = 4; left >= 1; left--) {
      const x = Math.round(sim.goal) - left * 1000;
      slab(ctx, x - 1.2, ROAD - 26, 2.4, 24, '#7a5230', 1);
      slab(ctx, x - 17, ROAD - 39, 34, 15, INK, 4);
      slab(ctx, x - 16, ROAD - 38, 32, 13, '#fff4d0', 3.2);
    }
    this._drawGate(ctx, goal);
    const { gate } = sim.show;
    if (gate) {
      // 가짜는 들키면 앞으로 넘어간다.
      ctx.save();
      ctx.translate(gate.x, ROAD_END - 40);
      ctx.scale(1, Math.max(0.05, 1 - gate.age * 1.6));
      ctx.translate(-gate.x, 40 - ROAD_END);
      this._drawGate(ctx, gate.x);
      ctx.restore();
    }

    if (sim.hole) {
      const x = Math.round(sim.hole.x);
      const y = Math.round(ROAD + sim.hole.y);
      const r = 30 + Math.sin(this._clock * 20) * 2;
      disc(ctx, x, y, r + 6, '#8a5cc8');
      disc(ctx, x, y, r + 2, '#3c2470');
      disc(ctx, x, y, r - 4, '#0b0618');
    }
    if (sim.train) {
      const y = ROAD + Math.round(sim.train.y);
      for (let x = Math.floor(ox / 9) * 9; x < ox + w; x += 9) {
        ctx.fillStyle = '#6b4a2c';
        ctx.fillRect(x, y - 5 - Math.round(sim.ground(x)), 4, 9);
      }
      for (const side of [-2.5, 1.5]) {
        const rail: number[] = [];
        for (let x = ox - 4; x < ox + w + 8; x += 6) rail.push(x, y + side - sim.ground(x));
        line(ctx, rail, 1.1, '#dfe3ee');
      }
    }
  }

  private _drawGate(ctx: Ctx, x: number) {
    slab(ctx, x + 2, ROAD - 74, 5, 72, '#c2283a', 2);
    slab(ctx, x + 70, ROAD - 74, 5, 72, '#c2283a', 2);
    slab(ctx, x - 2, ROAD - 78, 81, 25, INK, 6);
    slab(ctx, x - 1, ROAD - 77, 79, 23, '#e0202e', 5);
  }

  // 풀 덮인 언덕 하나. 옆모습이 봉긋하게 서고, 앞자락은 둥글게 퍼진다.
  private _drawMound(ctx: Ctx, { x, y, w, d, h }: { x: number; y: number; w: number; d: number; h: number }) {
    const base = ROAD + y;
    const crest = (u: number) => base - h * Math.cos((u * Math.PI) / 2) ** 2;
    const shape = (k: number, sink: number) => {
      ctx.beginPath();
      for (let u = -1; u <= 1.001; u += 0.1) ctx.lineTo(x + u * w, crest(u) + sink);
      for (let u = 1; u >= -1.001; u -= 0.1) ctx.lineTo(x + u * w, base + d * k * Math.sqrt(Math.max(0, 1 - u * u)));
    };
    oval(ctx, x + 3, base + d * 0.4, w * 0.98, d * 0.75, 'rgba(60, 36, 18, 0.25)');
    // 흙으로 된 밑자락
    shape(1, 0);
    const soil = ctx.createLinearGradient(x - w, 0, x + w, 0);
    ['#b98c50', '#a87b43', '#8d6538'].forEach((tone, i) => soil.addColorStop(i / 2, tone));
    ctx.fillStyle = soil;
    ctx.fill();
    // 위를 덮은 풀. 왼쪽 위에서 볕이 든다.
    shape(0.9, 0);
    const grass = ctx.createLinearGradient(x - w * 0.6, base - h, x + w * 0.7, base + d * 0.5);
    ['#a9dc6c', '#7cc050', '#4e8f3c'].forEach((tone, i) => grass.addColorStop(i / 2, tone));
    ctx.fillStyle = grass;
    ctx.fill();
    const rim: number[] = [];
    for (let u = -1; u <= 1.001; u += 0.1) rim.push(x + u * w, crest(u));
    line(ctx, rim, 1.6, '#3f7a34');
    for (const [u, v] of [
      [-0.5, 0.1],
      [-0.12, -0.35],
      [0.3, 0.05],
      [0.02, 0.32],
      [0.6, 0.18],
    ]) {
      const at = [x + u * w, base + v * d - h * 0.3 * (1 - Math.abs(u))];
      line(ctx, [at[0] - 2.4, at[1] - 4, at[0], at[1], at[0] + 2.4, at[1] - 4.4], 1.3, '#3f7a34');
    }
  }

  // 터널의 앞벽. 안에 든 사람은 이 뒤로 가려진다.
  private _drawTunnel(ctx: Ctx, x: number) {
    const mid = (ROAD + ROAD_END) / 2 - 26;
    const wall = (grow: number) => {
      ctx.beginPath();
      ctx.moveTo(x, mid - 99 - grow);
      ctx.lineTo(x + TUNNEL, mid - 99 - grow);
      ctx.ellipse(x + TUNNEL, mid, 28 + grow, 99 + grow, 0, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(x, mid + 99 + grow);
      ctx.ellipse(x, mid, 28 - grow, 99 + grow, 0, Math.PI / 2, -Math.PI / 2, true);
    };
    wall(3);
    ctx.fillStyle = INK;
    ctx.fill();
    wall(0);
    const stone = ctx.createLinearGradient(0, mid - 99, 0, mid + 99);
    ['#a49cb0', '#847b92', '#5a5268'].forEach((tone, i) => stone.addColorStop(i / 2, tone));
    ctx.fillStyle = stone;
    ctx.save();
    ctx.fill();
    ctx.clip();
    for (let row = 0; row < 9; row++)
      for (let i = 0; i < 12; i++)
        slab(ctx, x + i * 34 + (row % 2) * 17 - 6, mid - 95 + row * 22, 30, 18, 'rgba(255, 255, 255, 0.07)', 4);
    ctx.restore();
  }

  // 캄캄한 터널 안. 눈만 껌뻑이며 부딪히다가, 웃음소리에 모두 얼어붙는다.
  private _drawDark(ctx: Ctx, width: number, height: number) {
    const age = this._dark;
    if (age < 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, age / 0.25, Math.max(0, DARK + 0.15 - age) / 0.15);
    ctx.fillStyle = '#04030a';
    ctx.fillRect(0, 0, width, height);
    const size = Math.min(width, height) * 0.022;
    const heard = age > LAUGH_AT;
    this._sim.tops.forEach((_top, i) => {
      const spot = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
      const wild = heard ? 0 : 1;
      const x = width * (0.12 + spot(12.9898) * 0.76) + Math.sin(age * 11 + i * 2) * size * 2.4 * wild;
      const y = height * (0.3 + spot(78.233) * 0.4) + Math.cos(age * 13 + i) * size * 1.6 * wild;
      const open = heard ? 1.35 : Math.sin(age * 7 + i * 1.9) > -0.75 ? 1 : 0.12;
      for (const side of [-1, 1]) {
        oval(ctx, x + side * size * 0.95, y, size * 0.75, size * 0.85 * open, '#ffffff');
        oval(ctx, x + side * size * 0.95, y, size * 0.26, size * 0.3 * open, '#04030a');
      }
      // 부딪히는 불똥
      if (!heard && Math.sin(age * 17 + i * 2.7) > 0.93)
        for (let k = 0; k < 8; k++) {
          const at = (k / 8) * Math.PI * 2;
          const from = [x + Math.cos(at) * size * 2.2, y + Math.sin(at) * size * 2.2];
          line(ctx, [...from, x + Math.cos(at) * size * 4, y + Math.sin(at) * size * 4], size * 0.4, GOLD);
        }
    });
    const text = '으하하하하';
    const big = Math.min(height * 0.13, width * 0.14);
    [...text].forEach((letter, i) => {
      const t = age - LAUGH_AT - (i ? 0.2 + i * 0.21 : 0);
      if (t < 0) return;
      const grow = big * (1 + i * 0.06) * Math.min(1, 0.4 + t * 6);
      const y = height * 0.17 + Math.sin(age * 16 + i * 1.3) * big * 0.07;
      this._name(ctx, letter, width / 2 + (i - 2) * big * 1.08, y, grow, '#d9d2ff');
    });
    ctx.restore();
  }

  private _shadow(ctx: Ctx, x: number, y: number, r: number) {
    oval(ctx, x, y, r + 1.5, Math.min(5, 1.6 + r * 0.16), 'rgba(40, 22, 20, 0.3)');
  }

  private _drawActors(ctx: Ctx, ox: number, vw: number) {
    const sim = this._sim;
    const seen = (x: number, room = 60) => x > ox - room && x < ox + vw + room;
    const list: { y: number; draw: () => void }[] = [];
    const floor = (x: number, y: number) => ROAD + y - sim.ground(x, y);

    // 돈: 하늘거리며 떨어져 바닥에 깔린다.
    const { cash } = sim.show;
    if (cash)
      for (let i = 0; i < 46; i++) {
        const spot = (k: number) => Math.abs(Math.sin((i + 1) * k) * 43758.5453) % 1;
        const y = spot(12.9898) * DEPTH;
        const lying = i % 3 === 0;
        const fall = (this._clock * (0.35 + spot(4.1) * 0.25) + spot(7.7)) % 1;
        const x = cash.x + (spot(78.233) - 0.5) * 320 + (lying ? 0 : Math.sin(this._clock * 4 + i) * 7);
        list.push({
          y: lying ? -3 : y,
          draw: () => {
            ctx.save();
            ctx.globalAlpha *= Math.min(1, cash.left * 2);
            ctx.translate(x, floor(x, y) - (lying ? 0 : (1 - fall) * 190));
            ctx.rotate(lying ? spot(3.3) * 3 : Math.sin(this._clock * 5 + i) * 0.7);
            slab(ctx, -7, -4, 14, 8, INK, 1.5);
            slab(ctx, -6, -3, 12, 6, '#7fce8a', 1);
            oval(ctx, 0, 0, 1.8, 1.8, '#e9f8dc');
            ctx.restore();
          },
        });
      }
    sim.mines.forEach((mine) => {
      if (!seen(mine.x)) return;
      list.push({
        y: mine.y - 4,
        draw: () => {
          const y = floor(mine.x, mine.y);
          const x = mine.x;
          slab(ctx, x - 8, y - 5, 16, 7, INK, 3.5);
          slab(ctx, x - 7, y - 4, 14, 5, '#6d7080', 2.5);
          oval(ctx, x, y - 6, 3, 2.6, INK);
          oval(ctx, x, y - 6, 2.1, 1.8, Math.sin(this._clock * 14 + mine.x) > 0 ? '#ff3b3b' : '#7a1f2b');
        },
      });
    });
    sim.dinos.forEach((dino) => {
      if (!seen(dino.x)) return;
      list.push({
        y: dino.y,
        draw: () => {
          const y = floor(dino.x, dino.y);
          this._shadow(ctx, dino.x, y, 14);
          ctx.save();
          ctx.translate(dino.x, y + 1);
          if (dino.step === 'leave') ctx.scale(-1, 1);
          drawDino(ctx, this._clock * 16);
          ctx.restore();
          if (dino.step === 'ride') this._drawRunner(ctx, dino.target, dino.x - 4, y - RIDE_LIFT.dino);
        },
      });
    });
    const { train } = sim;
    if (train && train.warn <= 0)
      list.push({
        y: train.y,
        draw: () => {
          const art = this._trainArt[Math.floor(this._clock * 14) % 2];
          const y = floor(train.x - 40, train.y);
          put(ctx, art, train.x - 90, y - art.height + 3);
          if (Math.random() < 0.6)
            this._bits.push({
              x: train.x - 14,
              y: train.y,
              z: 40,
              vx: -90,
              vy: 0,
              vz: 34,
              life: 0.7,
              color: pick(['#fff', '#d9d6e6', '#b6b1c9']),
              size: 4 + Math.floor(Math.random() * 4),
              heavy: false,
            });
          if (train.step === 'ride') this._drawRunner(ctx, train.target, train.target.x, y - RIDE_LIFT.train);
        },
      });
    sim.props.forEach((prop) => {
      if (seen(prop.x, 90))
        list.push({
          y: prop.step === 'ride' ? prop.y + 0.1 : prop.y,
          draw: () => this._drawProp(ctx, prop, floor(prop.x, prop.y)),
        });
    });
    sim.tops.forEach((top) => {
      const carried = top.ride === 'lifted' || top.ride === 'back' || top.ride === 'ball';
      if ((top.state === 'ride' && !carried) || !seen(top.x)) return;
      if (sim.time > 0 && !sim.duel && !sim.done && !this._tilt && this._offside(top)) return;
      list.push({
        // 큰 몸싸움을 벌이는 둘은 무리에 가려지지 않게 맨 앞에 그린다.
        y: top.y + (this._fights(top) || this._struck(top) ? DEPTH : 0) + (top.act?.kind === 'smash' ? DEPTH : 0),
        draw: () => {
          this._shadow(ctx, top.x, floor(top.x, top.y), 6);
          this._drawRunner(ctx, top, top.x, ROAD + top.y - top.z);
        },
      });
    });
    const { ball, shots } = sim.show;
    if (ball)
      list.push({
        y: ball.y,
        draw: () => {
          const y = floor(ball.x, ball.y);
          this._shadow(ctx, ball.x, y, ball.r);
          oval(ctx, ball.x, y - ball.r, ball.r + 1, ball.r + 1, INK);
          oval(ctx, ball.x, y - ball.r, ball.r, ball.r, '#eef6ff');
          for (let i = 0; i < 5; i++) {
            const at = ball.x / ball.r + i * 1.3;
            const far = ball.r * (0.3 + (i % 3) * 0.2);
            oval(ctx, ball.x + Math.cos(at) * far, y - ball.r + Math.sin(at) * far, 4, 2.6, '#cfe0f2');
          }
        },
      });
    shots.forEach((shot) => list.push({ y: shot.y + 1, draw: () => this._drawShot(ctx, shot, floor(shot.x, shot.y)) }));
    sim.rough.forEach((patch) =>
      patch.bumps.forEach((bump) => {
        if (seen(bump.x, 120)) list.push({ y: bump.y - 1, draw: () => this._drawMound(ctx, bump) });
      })
    );
    list.sort((a, b) => a.y - b.y).forEach((item) => item.draw());
    if (sim.tunnel && seen(sim.tunnel.x + TUNNEL / 2, TUNNEL)) this._drawTunnel(ctx, sim.tunnel.x);

    this._icons.forEach(({ top, thing, left }) => {
      const art = thingArt(thing);
      const y =
        ROAD + top.y - top.z - 34 - art.height - Math.min(1, (1.5 - left) * 6) * 3 + Math.sin(this._clock * 8) * 2;
      put(ctx, art, top.x - art.width / 2, y);
    });
    sim.clouds.forEach((cloud) => {
      const { top } = cloud;
      const y = ROAD + top.y - top.z - 62 + Math.sin(this._clock * 60) * (cloud.warn < 0.3 ? 1.5 : 0);
      put(ctx, this._cloudArt, top.x - 20, y);
    });
    this._bolts.forEach((bolt) => {
      const end = floor(bolt.x, bolt.y);
      const way: number[] = [];
      for (let y = end - 200; y < end - 4; y += 22) way.push(bolt.x + (Math.random() - 0.5) * 24, y);
      way.push(bolt.x, end);
      line(ctx, way, 6, '#fff27a');
      line(ctx, way, 2.6, '#ffffff');
    });
    this._rings.forEach(({ x, y, r, age }) => {
      const t = Math.min(1, age / 0.45);
      const wide = r * (1 - (1 - t) ** 3);
      ctx.save();
      ctx.globalAlpha *= 1 - t;
      for (const [k, tone] of [
        [1, '#ffffff'],
        [0.8, GOLD],
      ] as const) {
        ctx.strokeStyle = tone;
        ctx.lineWidth = 6 * (1 - t) + 1;
        ctx.beginPath();
        ctx.ellipse(x, floor(x, y) - 2, wide * k, wide * k * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });
    this._hits.forEach((hit) => {
      const { top, way, color, power, age } = hit;
      // 친 사람 색으로 날아가는 쪽을 긋는다. 누가 쳤는지 글 없이 보인다.
      const y = floor(top.x, top.y) - top.z - 13;
      const fade = Math.max(0, 1 - age / 0.4);
      ctx.save();
      if (power > 1) {
        ctx.globalAlpha *= fade;
        ctx.lineCap = 'round';
        const long = (18 + power * 14) * Math.min(1, age / 0.08 + 0.3);
        for (const [side, k] of [
          [-6, 0.7],
          [0, 1],
          [6, 0.7],
        ]) {
          const from = [top.x - Math.cos(way) * (12 + long * k), y - Math.sin(way) * long * k + side];
          line(ctx, [...from, top.x - Math.cos(way) * 9, y + side], 2 + power * fade, color);
        }
        ctx.globalAlpha = 1;
      }
      // 맞은 자리에 별 모양으로 번쩍
      const shine = 1 - age / (0.12 + power * 0.05);
      if (shine > 0) {
        // 둘레에서 튕긴 사람은 작게. 때린 자리가 가장 크게 번쩍여야 눈이 거기로 간다.
        const r = (hit.by ? 10 + power * 9 : power * 8) * (1.25 - shine * 0.5);
        for (const [k, tone] of [
          [1, GOLD],
          [0.62, '#ffffff'],
        ] as [number, string][]) {
          ctx.fillStyle = tone;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const far = r * k * (i % 2 ? 0.42 : i % 4 ? 0.8 : 1.15);
            ctx.lineTo(hit.x + Math.cos((i / 8) * Math.PI) * far, y + Math.sin((i / 8) * Math.PI) * far);
          }
          ctx.fill();
        }
      }
      ctx.restore();
    });
    this._bits.forEach((bit) => {
      if (!seen(bit.x, 10)) return;
      const r = (bit.size / 2) * Math.min(1, bit.life * 3) + 0.2;
      oval(ctx, bit.x, floor(bit.x, bit.y) - bit.z, r, r, bit.color);
    });
    if (sim.planet) {
      const k = sim.planet.warn / PLANET_WARN;
      const y = floor(sim.planet.x, sim.planet.y);
      this._shadow(ctx, sim.planet.x, y, 8 + 34 * (1 - k));
      put(ctx, this._planetArt, sim.planet.x - 190 * k - 32, y - 260 * k - 58);
    }
  }

  private _drawShot(ctx: Ctx, shot: Shot, floor: number) {
    const { x, z, kind, by, age } = shot;
    const y = floor - z;
    if (kind !== 'hook' && kind !== 'wave' && kind !== 'cannon') this._shadow(ctx, x, floor, 6);
    switch (kind) {
      case 'water':
        oval(ctx, x, y - 9, 14, 13, INK);
        oval(ctx, x, y - 9, 13, 12, '#5aa9f0');
        oval(ctx, x - 4, y - 13, 4, 3, '#cfeaff');
        slab(ctx, x - 2.5, y - 24, 5, 4, '#3c5fb0', 1.5);
        break;
      case 'grenade': {
        const hot = shot.step === 1 && Math.sin(age * age * 40) > 0;
        const r = hot ? 9.5 : 8;
        oval(ctx, x, y - 7, r + 1, r + 1, INK);
        oval(ctx, x, y - 7, r, r, hot ? '#ff5a3c' : '#4f7d46');
        slab(ctx, x - 3, y - 18, 6, 5, '#a9b0c4', 1.5);
        break;
      }
      case 'boomerang':
        ctx.save();
        ctx.translate(x, y - 4);
        ctx.rotate(this._clock * 22);
        line(ctx, [-10, 6, 0, -5, 10, 6], 7, INK);
        line(ctx, [-10, 6, 0, -5, 10, 6], 5, '#ffb03c');
        ctx.restore();
        break;
      case 'net': {
        const r = 8 + Math.min(1, age) * 18;
        for (let i = -2; i <= 2; i++) {
          line(ctx, [x + (i * r) / 2, y - r * 0.7, x + (i * r) / 2, y + r * 0.7], 1, '#f3ead2');
          line(ctx, [x - r, y + (i * r) / 3, x + r, y + (i * r) / 3], 1, '#f3ead2');
        }
        break;
      }
      case 'hook': {
        const from = ROAD + by.y - by.z;
        line(ctx, [by.x + 8, from - 9, by.x + 18, from - 34], 2, '#8a5a2c');
        line(
          ctx,
          [by.x + 18, from - 34, (by.x + 18 + x) / 2, Math.min(from, floor) - 26, x, floor - 14],
          0.9,
          '#ffffff'
        );
        line(ctx, [x, floor - 14, x + 2, floor - 9, x - 2, floor - 8], 1.6, '#c6ccda');
        break;
      }
      case 'wave': {
        const r = shot.step === 0 ? 4 + age * 9 : 16;
        ctx.save();
        ctx.globalAlpha *= 0.4;
        oval(ctx, x, floor - 12, r * 1.6, r * 1.6, '#8ff0ff');
        ctx.restore();
        oval(ctx, x, floor - 12, r, r, '#d8fbff');
        if (shot.step === 1) line(ctx, [x - 60, floor - 12, x - 8, floor - 12], 9, 'rgba(143,240,255,0.55)');
        break;
      }
      case 'cannon':
        // 몸이 대포 안에 들어가고 머리만 나온다.
        ctx.save();
        ctx.translate(x - 4, floor - 12);
        ctx.rotate(-0.6);
        slab(ctx, -19, -11, 38, 22, INK, 8);
        slab(ctx, -18, -10, 36, 20, '#4b4a63', 7);
        slab(ctx, 13, -12, 7, 24, '#6f6e8c', 3);
        ctx.restore();
        oval(ctx, x - 8, floor - 5, 8, 8, INK);
        oval(ctx, x - 8, floor - 5, 5.4, 5.4, '#b9783c');
        break;
    }
  }

  private _drawProp(ctx: Ctx, prop: Prop, floor: number) {
    if (prop.thing === HOST) {
      this._shadow(ctx, prop.x, floor, 10);
      ctx.save();
      ctx.translate(prop.x, floor);
      ctx.scale(1.25, 1.25);
      drawBody(ctx, 'run', this._clock * 17, { color: '#3c5fb0', dark: '#24386e', image: undefined, dummy: false });
      ctx.translate(0, -18.5);
      ctx.scale(0.86, 0.86);
      this._drawHost(ctx, Math.abs(Math.sin(this._clock * 18)));
      ctx.restore();
      return;
    }
    const art = thingArt(prop.thing);
    const { target } = prop;
    const held = prop.way === 'snatch';
    this._shadow(ctx, prop.x, floor, (art.width / 2) * (prop.z > 0 ? Math.max(0.3, 1 - prop.z / 300) : 0.8));
    if (target && prop.step === 'ride' && !held) this._drawRunner(ctx, target, prop.x, floor - art.height * 0.6);
    const hop = prop.vx !== 0 || prop.step === 'ride' ? Math.abs(Math.sin(this._clock * 12 + prop.x * 0.02)) * 3 : 0;
    ctx.save();
    ctx.translate(prop.x, floor - prop.z - (held ? 8 : hop));
    if (prop.vx < 0 || (prop.way === 'ride' && prop.step === 'leave')) ctx.scale(-1, 1);
    if (prop.way === 'throw') {
      ctx.translate(0, -art.height / 2);
      ctx.rotate((this._clock * 12 * Math.PI) / 4);
      ctx.translate(0, art.height / 2);
    }
    // 떨어진 것은 바닥에서 한 번 찌그러진다.
    if (prop.step === 'stay' && prop.way !== 'block' && prop.life > 0.78) ctx.scale(1.25, 0.7);
    put(ctx, art, -(art.width / 2), -art.height + 2);
    ctx.restore();
    if (target && prop.step === 'ride' && held) this._drawRunner(ctx, target, prop.x, floor - prop.z + 22);
  }

  private _lift(top: Runner) {
    if (top.ride !== 'prop') return RIDE_LIFT[top.ride ?? 'none'];
    const prop = this._sim.props.find((item) => item.target === top && item.step === 'ride');
    return prop ? thingArt(prop.thing).height * 0.6 : 0;
  }

  private _drawRunner(ctx: Ctx, top: Runner, x: number, y: number) {
    const sim = this._sim;
    const poses: Record<Runner['state'], Pose> = {
      run: sim.running && sim.time >= 0 ? 'run' : 'stand',
      air: 'air',
      roll: 'air',
      down: 'down',
      flat: 'flat',
      shock: 'shock',
      ride: top.ride === 'lifted' || top.ride === 'ball' ? 'air' : 'ride',
      out: top.vx > 12 ? 'run' : 'cheer',
    };
    const mood = top.state === 'run' ? top.mood : null;
    const bowing = mood?.kind === 'stuck' && sim.world?.rule.trick === 'king';
    const pose = top.act?.kind ?? (bowing ? 'down' : mood && MOOD_POSE[mood.kind]) ?? poses[top.state];
    const beat = this._clock * sim.slow * 15 * Math.min(1.7, Math.abs(mood?.speed ?? 1)) + top.number;
    const look = this._dress(top);
    ctx.save();
    const hop = pose === 'cheer' ? Math.abs(Math.sin(this._clock * 7 + top.number)) * 5 : 0;
    const wait = pose === 'stand' ? Math.sin(this._clock * 9 + top.number) * 0.6 : 0;
    ctx.translate(x, y - hop + wait);
    // 옆사람에게 밀리면 밀린 쪽으로 짜부라진다.
    const { press } = top;
    ctx.scale(1 - press.x * 0.36 + press.y * 0.18, 1 + press.x * 0.2 - press.y * 0.34);
    // 맞으면 앞뒤로 눌렸다가 출렁이며 돌아온다. 밟히면 거꾸로 납작해진다.
    const dent = this._dents.get(top);
    if (dent) {
      const k =
        [0.45, 0.8, 1.15, 1.6, -2][dent.power] * (1 - dent.age / DENT[dent.power]) ** 2 * Math.cos(dent.age * 24);
      ctx.scale(1 - k * 0.38, 1 + k * 0.3);
    }
    if (top.state === 'air' && top.hitBy) {
      // 날려 보낸 사람의 색으로 꼬리가 남는다.
      const { color } = this._dress(top.hitBy);
      for (const [side, long] of [
        [-7, 0.09],
        [0, 0.15],
        [7, 0.09],
      ])
        line(
          ctx,
          [0, -12 + side, -top.vx * long, -12 + side + (top.vz - top.vy) * long],
          5 - Math.abs(side) * 0.3,
          color
        );
    }
    if (top.state === 'air' || top.state === 'roll') {
      ctx.translate(0, -12);
      ctx.rotate(top.spin);
      ctx.translate(0, 12);
    }
    if (top.ride === 'lifted') {
      // 머리 위로 들린 채 버둥거린다.
      ctx.translate(12, -4);
      ctx.rotate(-Math.PI / 2 + Math.sin(this._clock * 16) * 0.12);
    }
    if (top.ride === 'ball') ctx.rotate(Math.sin(top.x) * 0.5);
    // 구경꾼은 일이 벌어진 쪽을 본다.
    if (mood?.kind === 'watch' && sim.show.stir && top.x > sim.show.stir.x) ctx.scale(-1, 1);
    if (mood && drawGoof(ctx, mood.kind, look, this._clock)) return ctx.restore();
    if (mood && mood.kind in STUNTS) {
      const age = this._warp?.age ?? 9;
      this._drawShine(ctx, look.color, age);
      // 확 튀어나온 뒤 고무처럼 출렁인다.
      const big = 1 + 0.45 * Math.min(1, mood.left * 5) + 0.6 * Math.exp(-age * 5) * Math.cos(age * 24);
      ctx.scale(big, big);
      drawStunt(ctx, mood.kind, beat, look, age * 1.5, this._clock);
      return ctx.restore();
    }
    if (mood) {
      const grow = Math.min(1, (MOODS[mood.kind].time - mood.left) * 5, mood.left * 5);
      if (mood.kind === 'giant') ctx.scale(1 + grow * 0.9, 1 + grow * 0.9);
      if (mood.kind === 'tiny') ctx.scale(1 - grow * 0.45, 1 - grow * 0.45);
      if (mood.kind === 'reverse' || (mood.kind === 'dance' && Math.floor(this._clock * 5) % 2)) ctx.scale(-1, 1);
      if (mood.kind === 'ghost') ctx.globalAlpha = 0.4;
      if (mood.thing) {
        // 변신하면 물건에 얼굴과 다리가 달린다.
        const art = thingArt(mood.thing);
        const up = 5 + Math.abs(Math.sin(beat));
        drawLegs(ctx, beat, look.dark);
        put(ctx, art, -art.width / 2, -art.height - up + 2);
        drawFace(ctx, 0, -up - art.height / 2, 7.5, look.image, top.dummy, look.color, look.face);
        ctx.restore();
        return;
      }
    }
    if (top.draft > 0.4 && top.boost <= 0 && top.state === 'run') {
      // 슬립스트림: 앞사람이 가른 바람이 양옆으로 흐른다.
      ctx.save();
      ctx.globalAlpha *= 0.75 * top.draft;
      for (const y of [-3, -26]) {
        const flow = ((this._clock * 3 + y) % 1) * 12;
        line(ctx, [16 - flow, y, 2 - flow, y], 1.6, '#bfeaff');
        line(ctx, [-4 - flow, y, -16 - flow, y], 1.6, '#bfeaff');
      }
      ctx.restore();
    }
    if (mood?.kind === 'angry') {
      // 분노는 붉은 기운
      ctx.save();
      ctx.globalAlpha *= 0.7;
      for (let i = -3; i <= 3; i++) {
        const high = 30 + Math.sin(this._clock * 19 + i * 2) * 7 - Math.abs(i) * 5;
        line(ctx, [i * 5, -3, i * 6.2 - 5, -8 - high], 5.5, i % 2 ? '#ff3b2f' : '#ff9a3c');
      }
      ctx.restore();
    }
    if (top.boost > 0 || top.spurt > 0 || mood?.kind === 'angry') {
      const color = Math.sin(this._clock * 40) > 0 ? '#fff27a' : '#ffffff';
      line(ctx, [-11, -7, -19, -7], 1.4, color);
      line(ctx, [-11, -13, -23, -13], 1.4, color);
      line(ctx, [-12, -20, -18, -20], 1.4, color);
    }
    if (sim.stretch && top.state === 'run' && top.aura) {
      // 승부수를 숨긴 사람은 기운이 피어오른다.
      ctx.save();
      ctx.globalAlpha *= 0.55;
      for (let i = -2; i <= 2; i++) {
        const high = 26 + Math.sin(this._clock * 13 + i * 2 + top.number) * 5 - Math.abs(i) * 5;
        line(ctx, [i * 5.5, -4, i * 6.5, -8 - high], 5, i % 2 ? '#ffd23f' : '#ff8a3c');
      }
      ctx.restore();
    }
    if (mood?.kind === 'art' && sim.show.art) {
      const { id } = sim.show.art;
      ctx.save();
      ctx.globalAlpha *= 0.7;
      for (let i = -3; i <= 3; i++) {
        const high = 34 + Math.sin(this._clock * 17 + i * 2) * 7 - Math.abs(i) * 5;
        line(ctx, [i * 5, -3, i * 6.4, -8 - high], 6, ART_COLORS[id][i % 2 ? 0 : 1]);
      }
      ctx.restore();
    }
    const worn = sim.stretch && top.state === 'run' && (top.tired > 0 || top.fuel < 0.28);
    if (worn) ctx.rotate(0.1);
    drawBody(ctx, pose, beat * (worn ? 0.7 : 1), look);
    if (mood?.kind === 'art' && sim.show.art?.id === 'golden') {
      // 곤두선 노란 머리
      ctx.fillStyle = '#ffd62e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-10, -22);
      for (const [x, y] of [
        [-15, -33],
        [-7, -29],
        [-6, -41],
        [0, -31],
        [6, -42],
        [7, -29],
        [15, -34],
        [10, -22],
      ])
        ctx.lineTo(x, y);
      ctx.quadraticCurveTo(0, -30, -10, -22);
      ctx.fill();
      ctx.stroke();
    }
    if (worn) {
      // 지친 사람은 땀을 흘린다.
      for (const i of [0, 1]) {
        const fall = (this._clock * 1.6 + i * 0.5 + top.number * 0.3) % 1;
        oval(ctx, -10 - fall * 7 - i * 2, -25 + fall * 15, 1.7, 2.4, '#5aa9f0');
      }
    }
    if (look.face === 'cry' && pose === 'run') {
      // 달리면 눈물이 뒤로 날린다.
      for (let i = 0; i < 4; i++) {
        const fly = (this._clock * 2.2 + i / 4) % 1;
        oval(
          ctx,
          -7 - fly * 20,
          -20 - Math.sin(fly * Math.PI) * 4 + (i % 2) * 5 + fly * 7,
          2.6 - fly,
          1.9 - fly * 0.7,
          '#7fd4ff'
        );
      }
    }
    if (mood?.kind === 'freeze') {
      slab(ctx, -12, -30, 24, 32, 'rgba(159, 224, 245, 0.6)', 5);
      line(ctx, [-8, -25, -8, -16], 1.8, 'rgba(255, 255, 255, 0.9)');
    }
    if (mood?.kind === 'float') {
      line(ctx, [7.5, -36, 7, -18], 0.8, INK);
      disc(ctx, 7, -43, 8, INK);
      disc(ctx, 7, -43, 7, '#ff5a8a');
      disc(ctx, 5, -46, 2, '#ffc0d4');
    }
    if (mood?.kind === 'sleep') {
      const rise = (this._clock * 14 + top.number * 5) % 16;
      line(ctx, [11, -26 - rise, 15.5, -26 - rise, 11, -21 - rise, 15.5, -21 - rise], 1.2, '#ffffff');
    }
    if (top.state === 'down' || top.state === 'flat' || mood?.kind === 'dizzy') {
      if (mood) ctx.translate(-4, -12);
      [0, 1, 2].forEach((i) => {
        const turn = this._clock * 7 + (i * Math.PI * 2) / 3;
        oval(ctx, 5 + Math.cos(turn) * 9, -20 + Math.sin(turn) * 2.4, 1.3, 1.3, GOLD);
      });
    }
    ctx.restore();
  }

  private _dress(top: Runner) {
    return {
      color: top.dummy ? '#8b8f9a' : colorOf(top.hue, 82, 56),
      dark: top.dummy ? '#5c5f6b' : colorOf(top.hue, 82, 56, -20),
      image: this._image(top.name),
      dummy: top.dummy,
      face: this._faceOf(top),
    };
  }

  // 지금 겪는 일이 표정으로 보인다. 때린 직후의 통쾌함과 맞은 뒤의 아픔은 잠깐 남는다.
  private _faceOf(top: Runner): Face {
    const { show, stretch, order, finished, time } = this._sim;
    const { fight, tug } = show;
    const kind = top.mood?.kind;
    if (['down', 'flat', 'shock', 'air', 'roll'].includes(top.state)) return 'hurt';
    if (top.state === 'ride') return top.ride === 'back' || top.ride === 'prop' ? 'joy' : 'scared';
    const feel = this._feels.get(top);
    if (feel) return feel.face;
    if (top.state === 'out') return 'joy';
    if (kind === 'angry') return 'cry'; // 앞사람을 밀칠 때도 울면서 쫓아간다
    if (top.act || (fight && !fight.struck && fight.by === top) || tug?.hands.includes(top)) return 'joy'; // 때리는 쪽은 신났다
    if ((fight && !fight.struck && fight.top === top) || tug?.top === top) return 'scared';
    if (kind) {
      if (['draw', 'chant', 'poke', 'art'].includes(kind)) return 'angry';
      if (kind === 'cry') return 'cry';
      if (['reverse', 'stuck', 'watch'].includes(kind)) return 'scared';
      if (['dizzy', 'freeze', 'lend', 'net'].includes(kind)) return 'hurt';
      if (kind === 'dance' || kind in STUNTS) return 'joy';
    }
    if (top.spurt > 0) return 'cry'; // 울면서 치고 나간다
    if (time > 3 && order[finished].x - top.x > 170) return 'angry'; // 처진 사람은 이를 악문다
    if (stretch && (top.tired > 0 || top.fuel < 0.28)) return 'worn';
    return top.boost > 0 || (time > 2 && order[finished] === top) ? 'joy' : 'smile';
  }

  // 때리고 맞는 순간의 둘. 둘레에서 튕긴 사람(by 없음)은 아니다.
  private _struck(top: Runner) {
    return this._hits.some((hit) => hit.by && (hit.top === top || hit.by === top));
  }

  private _fights(top: Runner) {
    const { fight } = this._sim.show;
    return this._warp?.list.some((it) => it.top === top) || (fight !== null && (fight.by === top || fight.top === top));
  }

  /** 한꺼번에 둘까지만 외친다. */
  private _shout(top: Runner, kind: string) {
    if (top.dummy || this._sim.duel || this._offside(top)) return;
    this._shouts = this._shouts.filter((shout) => shout.top !== top).slice(-1);
    this._shouts.push({ top, text: pick(SHOUTS[kind]), left: 1.5 });
  }

  private _feel(top: Runner, face: Face, left: number) {
    this._feels.set(top, { face, left });
  }

  private _drawNames(ctx: Ctx, px: (x: number) => number, py: (y: number) => number, ui: number, width: number) {
    const sim = this._sim;
    if (sim.done && this._doneFor > SAVOR) return;
    const scale = px(1) - px(0);
    const size = Math.max(11 * ui, Math.min(20 * ui, scale * 7));
    // 앞줄 사람 이름이 위에 오게 뒤에서부터 그린다.
    const bubbles = this._shouts
      .filter(({ top }) => !this._offside(top))
      .map(({ top, text }): [Runner, string] => [top, text]);
    const front = (top: Runner) => top.y + (this._fights(top) ? DEPTH : 0);
    [...sim.order]
      .sort((a, b) => front(a) - front(b))
      .forEach((top) => {
        const x = px(top.x);
        // 싸우는 동안 다른 이름은 옅게 해서 때린 사람과 맞은 사람이 먼저 보이게 한다.
        ctx.globalAlpha = (sim.show.fight || this._warp) && !this._fights(top) ? 0.45 : 1;
        // 화면 끝에 반쯤 걸리면 몸은 지우고, 아래에서 화살표와 이름만 남긴다.
        if (sim.time > 0 && this._offside(top)) return;
        const first = sim.time > 0 && sim.order[sim.finished] === top;
        const color = sim.duel?.includes(top) || first ? GOLD : top.dummy ? '#c3c7d2' : 'white';
        // 줄지어 선 동안에는 얼굴을 가리지 않게 번호와 이름을 바깥쪽 옆에 붙인다.
        if (!sim.running || sim.time < 0) {
          const side = top.x < 0 ? -1 : 1;
          const align = side < 0 ? 'right' : 'left';
          this._name(ctx, `${top.number} ${top.name}`, px(top.x + side * 13), py(top.y - 14), size, color, align);
          return;
        }
        if (top.state === 'run' && top.mood && BUBBLES[top.mood.kind])
          bubbles.push([top, BUBBLES[top.mood.kind] as string]);
        // 등수는 순위판이 알려 준다. 이름표는 짧게, 끝까지 떼지 않는다.
        this._name(ctx, top.name, x, py(top.y - top.z - this._lift(top) - 3), size, color);
      });
    ctx.globalAlpha = 1;
    const warps = this._warp && this._warp.age > 0.9 ? this._warp.list : [];
    const large = warps.length > 1 ? 1.2 : 2.1; // 여럿이면 글씨가 서로 덮지 않게 작게
    for (const { top, rank, pop } of warps) {
      if (this._offside(top)) continue;
      const high = top.mood?.kind === 'legs' ? 132 : top.mood?.kind === 'rotor' || top.mood?.kind === 'plane' ? 88 : 60;
      this._name(ctx, `${rank + 1}위`, px(top.x), py(top.y - top.z - high), size * large * (1 + pop * 0.5), GOLD);
    }
    // 말풍선은 이름보다 위에. 둘이 붙어 외치면 한 줄 위로 비켜 띄운다.
    const big = size * 1.05;
    const boxes: [number, number, number][] = [];
    for (const [top, text] of bubbles) {
      ctx.font = `bold ${big}px ${fontFamily}`;
      const w = ctx.measureText(text).width + big * 1.2;
      const x = px(top.x);
      const left = Math.max(big * 0.4, Math.min(width - w - big * 0.4, x - w / 2));
      const from = py(top.y - top.z - this._lift(top) - 42);
      let at = Math.max(big * 1.4, from);
      while (boxes.some(([bx, by, bw]) => Math.abs(by - at) < big * 2 && left < bx + bw && bx < left + w))
        at -= big * 2.1;
      boxes.push([left, at, w]);
      slab(ctx, left - 2, at - big - 2, w + 4, big * 1.9 + 4, INK, big * 0.9);
      slab(ctx, x - big * 0.3 - 2, at + big * 0.6, big * 0.6 + 4, big * 0.8 + 2, INK, big * 0.25);
      slab(ctx, left, at - big, w, big * 1.9, '#ffffff', big * 0.8);
      slab(ctx, x - big * 0.3, at + big * 0.5, big * 0.6, big * 0.9, '#ffffff', big * 0.2);
      ctx.fillStyle = INK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, left + w / 2, at);
    }
    if (sim.running && sim.time > 0 && !sim.duel && !sim.done)
      for (const side of [-1, 1]) {
        const gone = sim.order.filter((top) => this._offside(top) === side).sort((a, b) => a.y - b.y);
        // 겹치지 않게 한 줄씩 띄우고, 길 위 가운데에 모아 둔다.
        const row = size * 1.55;
        let at = -Infinity;
        gone
          .map((top, i) => {
            at = Math.max(at + row, py(top.y - 10));
            return { top, y: at, i };
          })
          .forEach(({ top, y, i }) => {
            const over = Math.max(0, at - py(DEPTH));
            this._edgeTag(ctx, top.name, side, y - over, size * (i < 9 ? 1.05 : 0.9), width);
          });
      }
    this._jumps().forEach(([top, { from, now, age }]) => {
      if (this._offside(top)) return;
      const up = now < from;
      const pop = size * 1.7 * (1 + Math.max(0, 0.95 - age) * 2);
      const text = `${up ? '▲' : '▼'}${Math.abs(now - from)}`;
      this._name(ctx, text, px(top.x), py(top.y - top.z - this._lift(top) - 36), pop, up ? '#7dff8a' : '#ff7b7b');
    });
  }

  /** 몸이 화면 끝에 걸리거나 벗어났으면 어느 쪽인지. 왼쪽 -1, 오른쪽 1, 안에 있으면 0 */
  private _offside(top: Runner) {
    const at = top.x - this._x;
    const half = this._span / 2 - 12;
    return at < -half ? -1 : at > half ? 1 : 0;
  }

  // 화면 밖 사람: 화살표와 이름만
  private _edgeTag(ctx: Ctx, name: string, side: number, y: number, size: number, width: number) {
    ctx.font = `bold ${size}px ${fontFamily}`;
    const w = ctx.measureText(name).width + size * 1.9;
    const x = side < 0 ? size * 0.3 : width - w - size * 0.3;
    slab(ctx, x, y - size * 0.7, w, size * 1.4, 'rgba(16, 10, 34, 0.78)', size * 0.7);
    const tip = side < 0 ? x + size * 0.45 : x + w - size * 0.45;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(tip, y);
    ctx.lineTo(tip - side * size * 0.6, y - size * 0.42);
    ctx.lineTo(tip - side * size * 0.6, y + size * 0.42);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = side < 0 ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, tip - side * size * 0.95, y);
  }

  private _name(
    ctx: Ctx,
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    align: CanvasTextAlign = 'center',
    room?: number
  ) {
    ctx.font = `bold ${size}px ${fontFamily}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size * 0.22);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillStyle = color;
    ctx.strokeText(text, x, y, room);
    ctx.fillText(text, x, y, room);
  }

  // 화면 가장자리에서 안으로 뻗는 집중선. 만화처럼 한 사람에게 눈이 가게 한다.
  private _drawStreaks(ctx: Ctx, width: number, height: number, dot: number) {
    const power = this._sim.duel ? 0.5 : Math.min(1, this._streaks * 1.6);
    const seed = Math.floor(this._clock * 14);
    ctx.fillStyle = `rgba(255,255,255,${0.5 * power})`;
    const reach = Math.hypot(width, height) / 2;
    for (let i = 0; i < 38; i++) {
      const wild = Math.abs(Math.sin((i + seed * 7) * 78.233) * 43758.5453) % 1;
      const angle = ((i + wild) / 38) * Math.PI * 2;
      const from = reach * (0.66 + wild * 0.22);
      const half = 0.007 + wild * 0.012;
      ctx.beginPath();
      ctx.moveTo(width / 2 + Math.cos(angle) * from, height / 2 + Math.sin(angle) * from);
      ctx.lineTo(width / 2 + Math.cos(angle - half) * reach * 1.1, height / 2 + Math.sin(angle - half) * reach * 1.1);
      ctx.lineTo(width / 2 + Math.cos(angle + half) * reach * 1.1, height / 2 + Math.sin(angle + half) * reach * 1.1);
      ctx.fill();
    }
    if (!this._sim.duel) return;
    ctx.fillStyle = 'rgba(16, 8, 30, 0.35)';
    ctx.fillRect(0, 0, width, 26 * dot);
  }

  /** 맨 아래 진행 막대. 얼굴이 곧 자리다. */
  private _drawTrack(ctx: Ctx, width: number, height: number, dot: number) {
    const sim = this._sim;
    if (!sim.running || (sim.done && this._doneFor > SAVOR)) return;
    // 순위판 왼쪽, 하늘 자리
    const board = this._boardArea(width, height);
    const y = board.y + dot * 11;
    const from = width * 0.05;
    const long = board.x - from - dot * 26;
    // 끝에 결승 깃발
    for (let i = 0; i < 12; i++)
      slab(
        ctx,
        from + long + dot * (6 + (i % 3) * 4),
        y - dot * (8 - Math.floor(i / 3) * 4),
        dot * 4,
        dot * 4,
        i % 2 ? INK : '#ffffff',
        0
      );
    slab(ctx, from - dot * 2, y - dot * 3, long + dot * 4, dot * 6, INK, dot * 3);
    slab(ctx, from, y - dot * 1.2, long, dot * 2.4, '#5a4f80', dot * 1.2);
    slab(ctx, from, y - dot * 1.2, long * sim.progress, dot * 2.4, GOLD, dot * 1.2);
    const size = Math.round(dot * (sim.order.length > 12 ? 13 : 15));
    [...sim.order].reverse().forEach((top) => {
      const x = from + long * Math.max(0, Math.min(1, top.x / this._sim.goal));
      const lead = top === sim.order[sim.finished];
      const side = lead ? 0 : (top.number % 3) - 1;
      const big = lead ? size * 1.35 : size;
      ctx.drawImage(this._badge(top).image, x - big / 2, y - big / 2 + side * dot * 5, big, big);
    });
  }

  // 해설 칸의 자리. 영화 자막처럼 달리는 사람들 바로 아래 가운데다. 폰처럼 길쭉한 화면에서는
  // 출발 전에만 이름 입력칸 위로 올라와 있다가, 달리기 시작하면 맨 아래로 내려간다.
  private _deskArea(width: number, height: number) {
    const { size } = this._boardArea(width, height);
    const w = Math.min(width * 0.94, size * 31);
    const h = size * 5.4;
    return {
      size,
      w,
      h,
      x: (width - w) / 2,
      y: height * (height > width * 1.3 ? 0.72 + 0.21 * this._sink : 0.955) - h,
    };
  }

  // 오른쪽 위 순위판의 자리
  private _boardArea(width: number, height: number) {
    const size = Math.min(height * 0.026, width * 0.034);
    const w = size * 7.6;
    return { size, w, h: size * 8, x: width * 0.97 - w, y: height * 0.095 };
  }

  // 순위판. 당첨이 갈리는 자리를 가운데 두고 다섯 명만 보인다. 순위가 바뀌면 줄이 오르내린다.
  private _drawBoard(ctx: Ctx, width: number, height: number) {
    const sim = this._sim;
    if (!sim.running || sim.time < 1 || (sim.done && this._doneFor > SAVOR)) return;
    const { first, last } = this._prize;
    const count = Math.min(5, this._board.length);
    const from = Math.max(0, Math.min(this._board.length - count, first > 1 ? first - 2 : last - 3));
    const { size, w, x, y } = this._boardArea(width, height);
    const row = size * 1.5;
    ctx.save();
    if (this._boardFall > 0) {
      // 떨어졌다가, 한참 뒤에 새것이 내려온다.
      const t = this._boardFall;
      ctx.translate(0, t < 5 ? t * t * height * 1.4 : (t - 6) * height * 0.5);
    }
    ctx.fillStyle = 'rgba(20, 14, 40, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, row * count + size * 0.5, size * 0.5);
    ctx.fill();
    ctx.clip();
    const jumps = new Map(this._jumps());
    this._board.forEach((top, i) => {
      const place = (this._rows.get(top) ?? i) - from;
      if (place < -1 || place > count) return;
      const at = y + size * 0.25 + row * (place + 0.5);
      const jump = jumps.get(top);
      if (jump)
        slab(
          ctx,
          x,
          at - row / 2,
          w,
          row,
          jump.now < jump.from ? 'rgba(70, 200, 100, 0.5)' : 'rgba(230, 70, 80, 0.5)',
          0
        );
      const color = this._wins(i + 1) ? GOLD : 'white';
      this._name(ctx, String(i + 1), x + size * 0.95, at, size, color);
      ctx.drawImage(this._badge(top).image, x + size * 1.75, at - size * 0.6, size * 1.2, size * 1.2);
      this._name(ctx, top.name, x + size * 3.25, at, size, color, 'left', size * 4.1);
    });
    ctx.restore();
  }

  private _badge(top: Runner) {
    const image = this._image(top.name);
    const key = `badge|${top.id}|${image ? 1 : 0}`;
    let badge = this._bodies.get(key);
    if (!badge) {
      const [art, ctx] = artOf(17, 17);
      drawFace(ctx, 8.5, 8.5, 8.5, image, false, colorOf(top.hue, 82, 56));
      badge = art;
      this._bodies.set(key, badge);
    }
    return badge;
  }

  /** 셋을 세고 START 가 사라질 때까지. 그동안 해설은 칸째 비켜 있어 눈길이 갈리지 않는다. */
  private get _counting() {
    return this._sim.running && (this._sim.time < 0 || (this._count.n === 0 && this._count.life > 0));
  }

  // 레이싱 경기의 출발. 화면이 어두워지고 신호등이 하나씩 켜지며, 숫자가 쾅쾅 박힌다. 다 꺼지고 초록불이 들어오면 출발.
  private _drawCount(ctx: Ctx, width: number, height: number) {
    if (!this._counting) return;
    const { n, life } = this._count;
    const go = n === 0;
    const age = COUNT_LIFE - life;
    const wait = this._sim.time < -3 ? 0 : 1;
    const enter = Math.min(1, Math.max(0, (this._sim.time + COUNT_TIME) / 0.25));
    const gone = go ? Math.min(1, age / 0.3) : 0;
    const base = Math.min(width, height);
    ctx.save();
    // 가운데만 남기고 어두워지는 화면과 위아래 검은 띠
    const dim = enter * (1 - gone);
    const shade = ctx.createRadialGradient(width / 2, height / 2, base * 0.2, width / 2, height / 2, width * 0.62);
    shade.addColorStop(0, `rgba(5, 3, 14, ${0.42 * dim})`);
    shade.addColorStop(1, `rgba(5, 3, 14, ${0.88 * dim})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#05030e';
    const bar = height * 0.09 * dim;
    ctx.fillRect(0, 0, width, bar);
    ctx.fillRect(0, height - bar, width, bar);

    // 신호등 셋
    const r = base * 0.042;
    const top =
      height * 0.2 - (1 - enter) * height * 0.35 - (go ? Math.max(0, (age - 0.4) / 0.4) ** 2 * height * 0.5 : 0);
    slab(ctx, width / 2 - r * 4.6, top - r * 1.6, r * 9.2, r * 3.2, '#05030e', r * 0.7);
    slab(ctx, width / 2 - r * 4.45, top - r * 1.45, r * 8.9, r * 2.9, '#23202f', r * 0.6);
    const lit = go ? 3 : wait ? 4 - n : 0;
    for (let i = 0; i < 3; i++) {
      const x = width / 2 + (i - 1) * r * 2.8;
      const on = i < lit;
      const color = go ? '#3dff7a' : '#ff2a2a';
      oval(ctx, x, top, r * 1.12, r * 1.12, '#05030e');
      if (on) {
        const glow = ctx.createRadialGradient(x, top, r * 0.4, x, top, r * 2.6);
        glow.addColorStop(0, go ? 'rgba(61, 255, 122, 0.75)' : 'rgba(255, 42, 42, 0.75)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 2.6, top - r * 2.6, r * 5.2, r * 5.2);
      }
      oval(ctx, x, top, r, r, on ? color : '#3b1519');
      oval(
        ctx,
        x - r * 0.3,
        top - r * 0.35,
        r * 0.28,
        r * 0.2,
        on ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.12)'
      );
    }
    if (life <= 0 || !wait) return ctx.restore();

    ctx.translate(width / 2, height / 2);
    if (go) {
      // START 는 필살기 이름처럼 왼쪽에서 날아와 박혔다가 선수들과 함께 오른쪽으로 빠져나간다.
      const out = Math.max(0, (age - 0.62) / 0.3);
      const land = Math.min(1, age / 0.12);
      const size = Math.min(base * 0.24, width * 0.17);
      const tall = size * 0.78 * land * Math.max(0, 1 - out);
      ctx.rotate(-0.06);
      ctx.globalAlpha = Math.max(0, 1 - out);
      const band = ctx.createLinearGradient(-width * 0.6, 0, width * 0.6, 0);
      band.addColorStop(0, 'rgba(8, 10, 20, 0)');
      band.addColorStop(0.3, 'rgba(8, 10, 20, 0.92)');
      band.addColorStop(0.7, 'rgba(8, 10, 20, 0.92)');
      band.addColorStop(1, 'rgba(8, 10, 20, 0)');
      ctx.fillStyle = band;
      ctx.fillRect(-width * 0.6, -tall, width * 1.2, tall * 2);
      // 띠의 위아래는 체크무늬 깃발
      const cell = size * 0.11;
      const slide = (age * width * 0.9) % (cell * 2);
      for (const side of [-1, 1])
        for (let row = 0; row < 2; row++)
          for (let x = -width * 0.6 - cell * 2; x < width * 0.6; x += cell * 2) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x + slide + row * cell, side * (tall + cell) - cell + row * cell, cell, cell);
          }
      const x = -(1 - land) * width * 0.9 + out ** 2 * width * 1.1;
      ctx.transform(1, 0, -0.2, 1, 0, 0);
      for (let i = land < 1 || out > 0 ? 4 : 0; i > 0; i--) {
        ctx.globalAlpha = 0.16;
        this._name(ctx, 'START!', x - i * size * 0.45, 0, size, '#3dff7a');
      }
      ctx.globalAlpha = 1;
      this._name(ctx, 'START!', x, 0, size * (1 + Math.max(0, 0.25 - age) * 0.7), '#ffffff');
    } else {
      // 숫자는 크게 날아와 박히고, 박히는 순간 고리가 퍼진다.
      const land = Math.min(1, age / 0.13);
      const out = Math.max(0, (age - 0.8) / 0.18);
      const size = base * 0.36 * (1 + (1 - land) ** 2 * 2.2) * (1 - out * 0.25);
      if (land === 1) {
        const ring = Math.min(1, (age - 0.13) / 0.45);
        ctx.strokeStyle = `rgba(255, 70, 60, ${0.8 * (1 - ring)})`;
        ctx.lineWidth = base * 0.02 * (1 - ring) + 1;
        ctx.beginPath();
        ctx.arc(0, 0, base * (0.16 + ring * 0.3), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = land * (1 - out);
      ctx.transform(1, 0, -0.14, 1, 0, 0);
      this._name(ctx, String(n), size * 0.045, size * 0.045, size, '#d5121e');
      this._name(ctx, String(n), 0, 0, size, '#ffffff');
    }
    ctx.restore();
    const flash = (go ? 0.7 : 0.28) - Math.abs(age - (go ? 0 : 0.13)) * (go ? 4 : 3);
    if (flash <= 0) return;
    ctx.fillStyle = `rgba(255, 255, 255, ${flash})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 해설 칸. 글자가 톡톡 찍힌다.
  private _drawDesk(ctx: Ctx, width: number, height: number) {
    const { size, w, h, x, y } = this._deskArea(width, height);
    const now = this._said[this._said.length - 1];
    if (this._counting || this._glare || this._cut) return;
    // 큰일은 칸 전체를 노랗게 뒤집어, 달리는 쪽을 보고 있어도 눈에 걸리게 한다.
    const loud = now?.line.level === 3 && now.age < 3;
    const colors = loud ? [INK, INK, INK, INK] : ['#ffffff', '#ffffff', '#8ff0ff', GOLD];
    slab(ctx, x, y, w, h, loud ? GOLD : 'rgba(20, 14, 40, 0.86)', size * 0.5);
    if (now && now.line.level > 1 && now.age < 0.5) {
      // 큰일을 말하기 시작하면 테두리가 번쩍여 눈길을 끈다.
      ctx.save();
      ctx.globalAlpha = 1 - now.age * 2;
      ctx.strokeStyle = loud ? '#ffffff' : colors[now.line.level];
      ctx.lineWidth = size * 0.28;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, size * 0.5);
      ctx.stroke();
      ctx.restore();
    }
    // 해설자: 헤드셋을 쓰고, 말하는 동안 입을 벙긋거린다. 뛰러 나가면 자리가 빈다.
    const talking = now && now.typed < now.line.text.length;
    const face = size * 3.6;
    const pad = size * 1.1;
    if (!this._sim.props.some((prop) => prop.thing === HOST)) {
      ctx.save();
      ctx.translate(x + pad + face / 2, y + h / 2);
      ctx.scale(face / 29, face / 29);
      this._drawHost(ctx, talking ? Math.abs(Math.sin(this._clock * 22)) : 0);
      ctx.restore();
    }
    // 대화창처럼 얼굴 옆에서 시작한다. 새 말과 바로 앞의 말은 크기가 같고, 앞의 말만 흐리다.
    const from = x + face + pad * 1.9;
    const room = x + w - pad * 0.8 - from;
    if (!now) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(from - size * 0.3, y, room + size * 0.6, h);
    ctx.clip();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const pitch = size * 2.2;
    const lines = this._said.map((said) => ({ said, ...this._wrap(ctx, said.line.text, room, size * 1.55, 1) }));
    const total = lines.length;
    let at = y + h / 2 - ((total - 1) / 2) * pitch + this._rise * pitch * lines[lines.length - 1].rows.length;
    for (const { said, rows, big } of lines) {
      ctx.font = `bold ${big}px ${fontFamily}`;
      ctx.fillStyle = colors[said.line.level];
      ctx.globalAlpha = said === now ? 1 : 0.5;
      let left = Math.ceil(said.typed);
      for (const row of rows) {
        ctx.fillText(row.slice(0, Math.max(0, left)), from, at);
        left -= row.length + 1;
        at += pitch;
      }
    }
    ctx.restore();
  }

  // 정한 줄 수 안에 들어갈 때까지 글자를 조금씩 줄인다.
  private _wrap(ctx: Ctx, text: string, room: number, size: number, most: number) {
    for (let big = size; ; big *= 0.94) {
      ctx.font = `bold ${big}px ${fontFamily}`;
      const rows = [''];
      for (const word of text.split(' ')) {
        const next = `${rows[rows.length - 1]} ${word}`.trim();
        if (ctx.measureText(next).width <= room) rows[rows.length - 1] = next;
        else rows.push(word);
      }
      if ((rows.length <= most && ctx.measureText(rows[0]).width <= room) || big < size * 0.4) return { rows, big };
    }
  }

  // 해설자 얼굴. mouth 는 입을 벌린 정도.
  private _drawHost(ctx: Ctx, mouth: number) {
    oval(ctx, 0, 0, 12.5, 12.5, '#3c5fb0');
    oval(ctx, 0, -1.6, 9.6, 9.4, '#4a2f20');
    oval(ctx, 0, 1, 8.2, 8.2, '#ffd9ac');
    ctx.strokeStyle = '#e8eaf4';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 10.4, Math.PI, 0);
    ctx.stroke();
    for (const side of [-1, 1]) {
      slab(ctx, side * 10 - 2, -3.5, 4, 8, '#e0202e', 2);
      oval(ctx, side * 3, 0, 1, 1.5, INK);
    }
    line(ctx, [-9, 4, -6, 8, -2.5, 8], 1, '#e8eaf4');
    oval(ctx, 0, 5, 2.4, 0.6 + mouth * 1.8, '#a8323c');
  }

  private _drawWinners(ctx: Ctx, width: number, height: number, dot: number, winners: BattleWinner[]) {
    if (winners.length === 0) return;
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
    this._name(
      ctx,
      title,
      width / 2,
      Math.max(height * 0.15, top - height * 0.03),
      Math.min(height * 0.13, width * 0.15),
      GOLD
    );
    winners.forEach((winner, i) => {
      const line = Math.floor(i / cols);
      const inLine = Math.min(cols, winners.length - line * cols);
      const x = width / 2 + ((i % cols) - (inLine - 1) / 2) * cell;
      const hop = Math.round(Math.abs(Math.sin(this._clock * 5 + i)) * dot * 5);
      const y = top + line * cell * 1.3 + cell * 0.5 - hop;
      const size = Math.round(cell * 0.62);
      ctx.drawImage(this._portrait(winner).image, x - size / 2, y - size / 2, size, size);
      this._name(ctx, `${winner.rank}위 ${winner.name}`, x, y + hop + cell * 0.46, cell * 0.14, 'white');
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
    const key = `portrait|${winner.name}|${winner.hue}|${image ? 1 : 0}`;
    let face = this._bodies.get(key);
    if (!face) {
      const [art, ctx] = artOf(64, 64);
      drawFace(ctx, 32, 32, 32, image, false, colorOf(winner.hue, 82, 56), 'joy');
      face = art;
      this._bodies.set(key, face);
    }
    return face;
  }
}
