import { DEPTH, type RaceEvent, type RaceSim, type Runner } from './race';
import { type Act, type Effect, MOODS, type Mood, pick, rand, type Stunt, THINGS, type Way } from './raceWild';

// 선수가 스스로 벌이는 일: 필살기, 뒤에서 던지는 무기, 몸싸움, 틀을 깨는 사건, 그리고 마지막 100미터의 승부.
// 마지막 직선에는 밖에서 끼어드는 일이 없다. 남은 힘과 한 번뿐인 승부수로 겨루고, 드물게 일섬이나 소동이 난다.

// ---------------------------------------------------------------- 목록

/**
 * 변신. 게임이라서 되는 일이라 효과도 크다: 한 판에 한 번, 몸이 변하는 순간을 크게 보여 주고 여럿을 밀치며 치고 나온다.
 * 사람이 많으면 다섯에 한 명꼴로 저마다 다르게, 한꺼번에 변한다.
 * 있을 법한 일(스퍼트, 맞고 쫓아가기)은 티 안 나게 조금만 빨라진다. 일섬과 비기보다는 한 단계 아래다.
 */
export const STUNTS: Record<Stunt, string> = {
  neck: '{A}, 목이 늘어나요!',
  long: '{A}, 다리가 열 개가 됐습니다!',
  legs: '{A}, 다리가 길어졌어요!',
  paws: '{A}, 네 발로 뜁니다!',
  hands: '{A}, 물구나무로 뛰어요!',
  rotor: '{A}, 다리를 돌려 날아오릅니다!',
  head: '{A}, 머리만 굴러가요!',
  halves: '{A}, 하체가 먼저 출발했습니다!',
  mole: '{A이} 땅속으로 달려요!',
  swim: '{A}, 땅에서 헤엄칩니다!',
  nap: '{A}, 누워서 달려요!',
  rocket: '{A}, 로켓을 멨습니다!',
  windup: '{A}, 등에 태엽이 감겼어요!',
  wheels: '{A}, 다리가 바퀴가 됐습니다!',
  clones: '{A이} 다섯 명이 됐어요!',
  plane: '{A}, 종이비행기가 됐습니다!',
  balloon: '{A}, 풍선처럼 부풀었어요!',
  sling: '{A}, 팔을 결승선까지 뻗습니다!',
  moonwalk: '{A}, 문워크로 달려요!',
  disco: '{A}, 카메라를 보며 춤춰요!',
};
const STUNT_LIST = Object.keys(STUNTS) as Stunt[];

/** 결승선 코앞에서 하는 딴짓 */
type Goof = { text: string; mood?: Mood; left: number; next?: Effect };
export const GOOFS: Goof[] = [
  { text: '{A}, 하필 지금 신발끈이 풀렸어요!', mood: 'shoe', left: 2.1 },
  { text: '{A}, 결승선 코앞에서 넘어졌어요!', left: 1.9 },
];

export type ShotKind = 'water' | 'grenade' | 'boomerang' | 'net' | 'hook' | 'wave' | 'cannon';
/** 뒤에서 앞사람을 노리는 무기 */
export const SHOTS: Record<ShotKind, string> = {
  water: '{B이} 물폭탄을 던집니다!',
  grenade: '{B이} 수류탄을 던집니다!',
  boomerang: '{B이} 부메랑을 던집니다!',
  net: '{B이} 그물을 던집니다!',
  hook: '{B이} {A을} 낚싯대로 낚았습니다!',
  wave: '{B이} 장풍을 모읍니다!',
  cannon: '{B이} 대포에 들어갑니다!',
};
const SHOT_LIST = Object.keys(SHOTS) as ShotKind[];

export type Shot = {
  kind: ShotKind;
  by: Runner;
  target: Runner;
  x: number;
  y: number;
  z: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  age: number;
  step: number;
  hit: Set<Runner>;
};

/** 게임의 틀을 깨는 사건 */
type Special = {
  id: string;
  text: string;
  way?: Way;
  thing?: string;
  effects?: Effect[];
  reach?: number;
  speed?: number;
  count?: number;
  /** 조금 뒤에 이어지는 말 */
  later?: [number, string];
  /** 환경이 벌이는 일이라 중반에 나온다. 나머지는 후반에 나온다 */
  land?: boolean;
};
export const SPECIALS: Special[] = [
  {
    id: 'host',
    text: '못 참겠어요! 저도 뛸래요!',
    way: 'dash',
    thing: '해설자',
    effects: ['spin', 'dizzy', 'up'],
    speed: 235,
    later: [4.2, '헉헉… 중계석이에요.'],
  },
  {
    id: 'cursor',
    text: '누가 마우스로 {A을} 집었습니다!',
    way: 'snatch',
    thing: '마우스 커서',
    effects: ['fore', 'back'],
  },
  {
    id: 'claw',
    text: '뽑기 집게가 {A을} 노립니다!',
    way: 'snatch',
    thing: '뽑기 집게',
    effects: ['fore', 'back', 'up'],
  },
  {
    id: 'sticks',
    text: '중계석이 젓가락으로 {A을} 집어요!',
    way: 'snatch',
    thing: '젓가락',
    effects: ['fore', 'fore', 'fore', 'back', 'up'],
    later: [3, '방금 건 바람이에요.'],
  },
  {
    id: 'board',
    land: true,
    text: '순위표가 떨어집니다!',
    way: 'fall',
    thing: '순위표',
    effects: ['flat'],
    reach: 34,
  },
  {
    id: 'sun',
    land: true,
    text: '해가 굴러옵니다!',
    way: 'dash',
    thing: '해',
    effects: ['up', 'shock', 'rush'],
    reach: 26,
    speed: 270,
  },
  {
    id: 'mountain',
    land: true,
    text: '산이 뛰어옵니다!',
    way: 'dash',
    thing: '산',
    effects: ['flat', 'up'],
    reach: 30,
    speed: 230,
  },
  {
    id: 'crowd',
    land: true,
    text: '관중이 난입했습니다!',
    way: 'herd',
    thing: '관중',
    effects: ['spin', 'fore', 'back', 'dance'],
    count: 14,
  },
  {
    id: 'foot',
    land: true,
    text: '거대한 발이 날아옵니다!',
    way: 'dash',
    thing: '거대한 발',
    effects: ['fore', 'up'],
    reach: 28,
    speed: 390,
  },
  { id: 'gate', text: '벌써 결승선이에요?' },
  { id: 'ball', land: true, text: '눈덩이가 굴러옵니다!' },
  {
    id: 'zip',
    text: '{A}, 지퍼를 열자 {T이} 나왔습니다!',
    way: 'morph',
    effects: ['rush', 'turtle', 'dizzy'],
  },
];

/**
 * 소동: 누가 일을 벌이면 모두 경주를 잊고 몰려가고, 뜻밖의 끝이 난 뒤 순위가 뒤섞인 채 다시 뛴다.
 * 한 판에 많아야 하나, 대부분의 판에는 없다.
 */
export const GLARE = 1.7; // 암전이 이어지는 시간
export const CUTIN = 1.8; // 필살기 이름이 화면을 가르는 시간

export type StirId = 'cash';
type Stir = {
  id: StirId;
  x: number;
  y: number;
  age: number;
  seats: Map<Runner, { x: number; y: number }>;
};
type Ending = { id: string; text: string; weight: number };
const STIRS: Record<StirId, { open: string[]; ends: Ending[] }> = {
  cash: {
    open: ['하늘에서 돈이 떨어집니다!', '돈벼락입니다!'],
    ends: [
      { id: 'rich', text: '진짜 돈이에요! 주머니가 두둑해요!', weight: 30 },
      { id: 'fake', text: '장난감 돈이에요!', weight: 30 },
      { id: 'owner', text: '주인이 나타났어요! 다들 도망쳐요!', weight: 25 },
      { id: 'bundle', text: '{B이} 돈다발에 맞았어요!', weight: 15 },
    ],
  },
};

/**
 * 비기: 꼴찌 무리에서 누가 만화 속 기술을 쓴다. 화면이 어두워지고, 이름이 크게 뜨고, 터진다.
 * 회사 안에서만 쓰므로 이름은 원작 그대로 부른다. 다섯에 한 번은 불발이고, 순간이동은 둘에 하나다.
 */
export type ArtId = 'domain' | 'bloom' | 'eyes' | 'blink' | 'golden' | 'lend';
type Art = { title: string; name: string };
/** title 은 누구나 아는 말로 크게, name 은 그 아래 작게 붙는 기술 이름 */
const ARTS: Record<ArtId, Art> = {
  domain: { title: '영역전개!', name: '료이키 텐카이' },
  bloom: { title: '만해!', name: '천본앵 경엄' },
  eyes: { title: '사륜안!', name: '' },
  blink: { title: '순간이동!', name: '' },
  golden: { title: '초사이어인!!', name: '' },
  lend: { title: '원기옥!', name: '' },
};

/** 둘을 비추고 누가 누구를 어쨌는지 말해 주는 큰 몸싸움. 경주 내내 나온다. 현실에 있을 법한 일이고, 넷에 하나는 건 사람이 도로 당한다. 주먹만은 들었으면 거의 맞는다. */
export type ClashMove = 'punch' | 'smash' | 'pull' | 'throw' | 'hug' | 'block';
/** 이만큼 앞에 있는 사람까지만 덤빈다 */
const REACH = 62;
/** 쫓아가는 까닭 */
const WRONGS: Partial<Record<ClashMove, string>> = { throw: '던져진', pull: '잡아당겨진', hug: '넘어진' };
export const CLASHES: Record<ClashMove, { hit: string; miss: string }> = {
  punch: {
    hit: '{B이} {A을} 때렸습니다!',
    miss: '{B}, 헛스윙하고 넘어졌어요!',
  },
  smash: {
    hit: '{B의} 글러브 펀치! {A이} 날아갑니다!',
    miss: '{B}, 글러브가 무거워서 넘어졌어요!',
  },
  throw: {
    hit: '{B이} {A을} 집어 던졌습니다!',
    miss: '{B}, {A을} 들다가 허리를 삐끗했어요!',
  },
  pull: {
    hit: '{B이} {A을} 뒤로 잡아당겼습니다!',
    miss: '{A이} {B을} 뿌리쳤어요!',
  },
  hug: {
    hit: '{B이} {A을} 안고 넘어졌습니다!',
    miss: '{B}, 허공을 안고 넘어졌어요!',
  },
  block: {
    hit: '{B이} 몸을 던져 길을 막았습니다!',
    miss: '다들 {B을} 밟고 지나가요!',
  },
};

export type Link = { kind: 'grab' | 'lift' | 'back'; by: Runner; top: Runner; left: number };

const FLIGHT = 0.9; // 던진 무기가 날아가는 시간

export class RaceShow {
  shots: Shot[] = [];
  links: Link[] = [];
  /** 종이로 만든 가짜 결승선 */
  gate: { x: number; age: number; fooled: number } | null = null;
  ball: { x: number; y: number; r: number; left: number; riders: Runner[] } | null = null;

  stir: Stir | null = null;
  /** 지금 펼쳐진 비기 */
  art: { id: ArtId; top: Runner; step: 'chant' | 'call' | 'cast'; left: number } | null = null;
  /** 하늘에서 떨어지는 돈. left 가 0 이 되면 다 사라진다 */
  cash: { x: number; left: number } | null = null;

  /** 지금 벌어지는 큰 몸싸움. strike 는 맞닿은 뒤 남은 시간 */
  fight: { move: ClashMove; by: Runner; top: Runner; age: number; left: number; struck: boolean } | null = null;
  /** 방금 당한 사람과 그렇게 만든 사람. 다음 싸움은 이 둘이 이어 간다 */
  grudge: { by: Runner; top: Runner } | null = null;
  /** 초반의 붙잡고 늘어지기. hands 는 앞에서부터 줄줄이 매달린 사람들 */
  tug: { top: Runner; hands: Runner[]; left: number; next: number } | null = null;
  private _tugLeft = 1.2;
  private _brawlLeft = 3;
  private _surgeLeft = 2;
  private _wronged: { by: Runner; top: Runner; at: number; move: ClashMove } | null = null;
  /** 맞은 사람(by)이 때린 사람(top)을 쫓아가는 중 */
  chase: { by: Runner; top: Runner } | null = null;
  private _goofAt = rand(95, 240);
  private _goofs = Math.random() < 0.12 ? 1 : 0;
  /** 큰 승부수가 나올 자리. 당첨을 가르는 사람이 결승선까지 이만큼 남았을 때 */
  private _cards = pick([
    [rand(640, 860), rand(170, 260)],
    [rand(640, 860), rand(360, 500), rand(170, 250)],
    [rand(420, 600), rand(170, 260)],
  ]);
  /** 몇 번째 승부수가 일섬인가. 없는 판도 있다 */
  private _bladeAt = -1;
  /** 1위가 결승선까지 이만큼 남았을 때 소동이 난다. 0 이면 없다 */
  private _stirAt = 0;
  private _stirId: StirId = 'cash';
  /** 1위가 결승선까지 이만큼 남았을 때 비기가 나온다. 0 이면 없다 */
  private _artAt = 0;
  private _warpAt = 0;
  private _artId = pick(Object.keys(ARTS) as ArtId[]);
  private _luck = Math.random(); // 낮으면 불발
  private _played = 0;
  private _started = false;
  private _blade: {
    top: Runner;
    step: 'draw' | 'call' | 'aim' | 'cut';
    left: number;
    to: number;
    hit: Runner[];
  } | null = null;
  private _later: { left: number; event: RaceEvent }[] = [];
  private _used = new Set<string>();

  private _sim: RaceSim;

  constructor(sim: RaceSim) {
    this._sim = sim;
    if (Math.random() < 0.65) this._warpAt = rand(1650, 2150);
    // 필살기나 소동은 두 판에 한 번 남짓, 한 판에 하나만. 변신이 있는 판에는 겹치지 않게 골 앞에서만 나온다.
    const late = this._warpAt > 0 || Math.random() < 0.6;
    const roll = Math.random();
    if (roll < 0.28) this._bladeAt = Math.floor(Math.random() * this._cards.length);
    else if (roll < 0.55) this._artAt = late ? rand(520, 760) : rand(1250, 1900);
    else if (roll < 0.6) this._stirAt = late ? rand(330, 420) : rand(1500, 3400);
  }

  /** 붙잡고 매달리고 싸우는 중이라 몸이 겹쳐도 되는 사람 */
  tangled(top: Runner) {
    const { fight, tug } = this;
    return (
      top.act !== null || fight?.by === top || fight?.top === top || tug?.top === top || !!tug?.hands.includes(top)
    );
  }

  /** 하던 몸싸움을 모두 놓는다. */
  untie() {
    this.links = [];
    this.fight = null;
    this.tug = null;
    this.chase = null;
  }

  get busy() {
    return (
      (!this._sim.stretch && this._sim.tops.some((top) => top.mood && top.mood.kind in STUNTS)) ||
      this.chase !== null ||
      this.fight !== null ||
      this.tug !== null ||
      this._blade !== null ||
      this.stir !== null ||
      this.art !== null ||
      this.shots.length > 0 ||
      this.ball !== null ||
      (this.gate !== null && this.gate.age < 1)
    );
  }

  /** 남은 선수 가운데 맨 앞 */
  private get _front(): Runner | undefined {
    return this._sim.order[this._sim.finished];
  }

  private _say(level: 0 | 1 | 2 | 3, text: string, top?: Runner, by?: Runner, thing?: string) {
    this._sim.events.push({ type: 'say', text, level, top, by, thing });
  }

  private _note(text: string, top?: Runner, by?: Runner, minor = false) {
    this._sim.events.push({ type: 'note', text, top, by, minor });
  }

  private _free(list = this._sim.racing()) {
    return list.filter((top) => top.state === 'run' && this._sim.isOpen(top));
  }

  // 몸싸움은 보이는 데서만 한다. 맨 뒤 무리는 싸울 새 없이 앞으로 간다.
  private _fighters() {
    return this._free().filter((top) => top.x > this._sim.rearLine);
  }

  // 필살기로 앞에 나선 사람도 결승선 앞에서는 딴짓을 할 수 있다.
  private _able(top: Runner) {
    return top.state === 'run' && (this._free([top]).length > 0 || (top.mood !== null && top.mood.kind in STUNTS));
  }

  // 최근에 나온 것은 한 판 안에서 되풀이하지 않는다.
  private _fresh<T extends string>(list: T[]): T {
    const left = list.filter((item) => !this._used.has(item));
    const item = pick(left.length > 0 ? left : list);
    this._used.add(item);
    return item;
  }

  step(dt: number) {
    this._later = this._later.filter((item) => {
      item.left -= dt;
      if (item.left <= 0) this._sim.events.push(item.event);
      return item.left > 0;
    });
    this.shots = this.shots.filter((shot) => this._fly(shot, dt));
    this.links = this.links.filter((link) => this._wrestle(link, dt));
    this._stepGate(dt);
    this._stepBall(dt);
    this._stepMoods(dt);
    this._stepBlade(dt);
    if (this._sim.done) return;
    this._stepStir(dt);
    if (this.stir) return;
    this._stepArt(dt);
    if (this.art) return;
    this._stepWarp();
    this._stepSurge(dt);
    this._stepClash(dt);
    // 초반에는 한 번에 한 싸움만 보여 준다. 자잘한 몸싸움은 중반부터 섞인다.
    if (this._sim.act !== 1 && !this._sim.busy) this._brawl(dt);
    this._stepTug(dt);
    if (this._sim.stretch) this._finale(dt);
  }

  // ---------------------------------------------------------------- 뒤에서 치고 올라오기

  // 맞은 사람이 벌떡 일어나 때린 사람을 쫓아간다. 따라잡으면 되갚는다. 앞지르는 데 까닭이 있어야 한다.
  private _stepSurge(dt: number) {
    const sim = this._sim;
    this._surgeLeft -= dt;
    const { chase } = this;
    if (chase) {
      const { by, top } = chase;
      if (by.mood?.kind === 'angry' && top.x - by.x > 24) {
        by.aimY = top.y;
        return;
      }
      this.chase = null;
      if (by.mood?.kind === 'angry') by.mood = null;
      if (sim.stretch || by.state !== 'run' || sim.busy) return;
      if (top.x - by.x > REACH) {
        by.tired = rand(0.8, 1.2);
        this._note('{B}, 숨이 차서 {A을} 놓쳤어요!', top, by);
        return;
      }
      this.grudge = { by, top };
      this.clash(pick<ClashMove>(['punch', 'smash', 'smash', 'throw']));
      return;
    }
    if (!this._wronged || this._surgeLeft > 0 || sim.busy || sim.left < 1500) return;
    const { by, top, at, move } = this._wronged;
    const far = top.x - by.x;
    // 한참 지난 일로 쫓아가면 까닭을 알 수 없다.
    if (sim.time - at > 5) this._wronged = null;
    if (this._free([by, top]).length < 2 || by.dummy) return;
    this._wronged = null;
    if (far < 40 || far > 300) return;
    this._surgeLeft = rand(3, 5);
    // 사이에 있는 사람들을 밀치며 가느라 늦어진다(race.ts 의 _plow). 시간 안에 못 닿으면 놓친다.
    const left = Math.max(1.3, Math.min(3, far / 100));
    by.mood = { kind: 'angry', left, speed: 1 + (far - 25) / left / 104, total: left };
    this.chase = { by, top };
    sim.events.push({ type: 'surge', top: by, kind: 'angry' });
    this._say(2, `${WRONGS[move] ?? '맞은'} {B}, 울컥해서 {A을} 쫓아갑니다!`, top, by);
  }

  // ---------------------------------------------------------------- 마지막 100미터

  private _finale(dt: number) {
    const sim = this._sim;
    const front = this._front;
    if (!front) return;
    const room = sim.goal - front.x;
    if (this._goofs > 0 && room < this._goofAt && room > 45 && sim.finished === 0 && this._able(front)) {
      this._goofs--;
      this._goof(front);
      return;
    }
    if (!this._started) this._size();
    this._sim.racing().forEach((top) => {
      top.spurt -= dt;
      top.tired -= dt;
      top.fuel = Math.max(0, top.fuel - dt * 0.03);
      const left = sim.goal - top.x;
      if (top.spent || left > (top.aura ? 150 : top.spurtAt) || this._free([top]).length === 0) return;
      top.spent = true;
      top.spurt = rand(0.8, 1.5);
      sim.events.push({ type: 'spurt', top });
    });
    this._hold(room);

    const mark = sim.edge;
    const far = sim.goal - (mark?.x ?? 0);
    if (!mark || this._blade || this._played >= this._cards.length || far > this._cards[this._played]) return;
    // 나란히 결승선에 닿기 직전에는 끼어들지 않는다.
    if (far < 130) this._played = this._cards.length;
    else if (this._play(mark)) this._played++;
  }

  /** 마지막 직선에 들어설 때 큰 승부수를 숨긴 사람을 정한다. 눈빛이 달라져서 보는 사람도 짐작할 수 있다. */
  private _size() {
    this._started = true;
    const rest = this._sim.order.slice(this._sim.finished);
    const third = Math.ceil(rest.length / 3);
    const chosen = [pick(rest.slice(0, third)), pick(rest.slice(third)), pick(rest.slice(third)), pick(rest)];
    chosen.forEach((top) => top && (top.aura = true));
  }

  // 1위는 잡히기 직전에 한 번 버틴다.
  private _hold(room: number) {
    const [first, second] = this._sim.order.slice(this._sim.finished);
    if (!second || first.spent || room > 450 || first.x - second.x > 24 || this._free([first]).length === 0) return;
    first.spent = true;
    first.spurt = rand(0.7, 1.2);
    this._sim.events.push({ type: 'spurt', top: first });
  }

  /** 달리는 힘. 주법과 남은 힘, 스퍼트에서 나온다. */
  effort(top: Runner) {
    if (!this._sim.stretch) return { front: 1.02, stalk: 1, close: 0.985 }[top.style] * (top.tired > 0 ? 0.8 : 1);
    // 막판에는 다 같이 속도를 올린다. 느려지면 긴장되는 게 아니라 답답하다.
    return (1.1 + top.fuel * 0.12) * (top.spurt > 0 ? 1.2 : 1) * (top.tired > 0 ? 0.86 : 1);
  }

  // 큰 승부수. 따라잡을 만큼만 나아가고, 쓰고 나면 숨이 차므로 이긴다는 보장은 없다.
  private _play(mark: Runner): boolean {
    // 멀리서 단숨에 따라잡으면 억지스럽다. 그런 역전은 암전과 안광이 따르는 필살기만 한다.
    const near = (list: Runner[]) => this._free(list).filter((top) => top !== mark && mark.x - top.x < 60);
    const list = this._sim.order.slice(this._sim.finished).filter((top) => top.x < mark.x + 10);
    const blade = this._played === this._bladeAt;
    const top = blade
      ? pick(this._free(list.slice(Math.floor(list.length * 0.6))))
      : (pick(near(list.filter((one) => one.aura && !one.spent))) ?? pick(near(list)));
    if (!top) return false;
    top.spent = true;
    top.aura = false;
    top.act = null;
    top.next = null;
    if (blade) {
      top.mood = { kind: 'draw', left: 9, speed: 0.6 };
      this._blade = { top, step: 'draw', left: 0.1, to: 0, hit: [] };
      this._sim.linger(0.4);
      this._glare(top);
      this._sim.events.push({ type: 'draw', top });
      return true;
    }
    // 있을 법한 승부수는 이를 악문 스퍼트다. 몸이 변하는 것은 _stepWarp 가 따로 맡는다.
    top.spurt = rand(1.2, 1.9);
    this._sim.events.push({ type: 'spurt', top });
    return true;
  }

  // 일섬: 소리가 끊기고, 한 줄기 선이 지나가고, 한 박자 늦게 모두 휘청인다.
  private _stepBlade(dt: number) {
    const blade = this._blade;
    if (!blade) return;
    const sim = this._sim;
    const { top } = blade;
    if (top.state !== 'run') {
      this._blade = null;
      return;
    }
    blade.left -= dt;
    if (blade.left > 0) return;
    if (blade.step === 'draw') {
      Object.assign(blade, { step: 'call', left: 0.02 });
      this._call('blade', top, '벽력일섬!');
      return;
    }
    if (blade.step === 'call') {
      if (this._luck < 0.2) {
        this._blade = null;
        top.mood = { kind: 'cry', left: 1.2, speed: 0 };
        this._say(3, '…장난감 칼이에요!', top);
        return;
      }
      const from = top.x;
      const to = Math.min(sim.goal - 45, Math.max(from + 60, (sim.edge?.x ?? from) + rand(5, 65)));
      // 베기 직전, 모두 멈춘 채 숨을 고른다. 누가 어디까지 벨지 이때 화면에 담긴다.
      Object.assign(blade, { step: 'aim', left: 0.02, to });
      sim.halt(0.55);
      sim.events.push({ type: 'aim', top, from, to });
      return;
    }
    if (blade.step === 'aim') {
      const from = top.x;
      const to = Math.max(from, blade.to);
      const inWay = this._free().filter((one) => one !== top && one.x > from && one.x < to + 12);
      blade.hit = inWay.filter((one) => Math.abs(one.y - top.y) < 48).slice(0, 7);
      top.x = to;
      top.mood = { kind: 'sheath', left: 0.3, speed: 0.3 };
      blade.step = 'cut';
      blade.left = 0.1;
      sim.halt(1.2);
      sim.events.push({ type: 'slash', top, from, to, hit: blade.hit });
      return;
    }
    // 한 박자 늦게, 벤 자리의 사람들이 한꺼번에 튀어 오른다.
    blade.hit.forEach((one) => one.state === 'run' && sim.fling(one, rand(-40, 30), rand(-50, 50), rand(120, 175)));
    top.tired = rand(0.7, 1.4);
    const count = blade.hit.length;
    if (count > 0) this._say(3, `{A이} ${count}명을 베었어요!`, top);
    else this._say(3, '…아무도 안 맞았어요!', top);
    sim.events.push({ type: 'cut', top });
    this._blade = null;
  }

  // 맨 뒤 무리에서 한 명이 비기를 쓴다. 닿을 만큼만 나아가고, 쓰고 나면 지친다.
  private _startArt(front: Runner) {
    const sim = this._sim;
    const room = sim.goal - front.x;
    if (room > this._artAt) return;
    if (sim.finished > 0 || room < (sim.stretch ? 380 : 1080)) this._artAt = 0;
    if (this._artAt === 0 || (!sim.stretch && sim.busy)) return;
    const top = pick(this._free(sim.order.slice(-4)));
    if (!top || top === front) return;
    this._artAt = 0;
    this._goofs = 0;
    top.spent = true;
    top.aura = false;
    top.act = null;
    top.next = null;
    const id = this._artId;
    top.mood = { kind: id === 'blink' ? 'poke' : 'chant', left: 9, speed: 0.3 };
    this.art = { id, top, step: 'chant', left: 0.1 };
    sim.linger(0.4);
    this._glare(top);
    sim.events.push({ type: 'art', id, step: 'chant', top });
  }

  /** 필살기의 시작. 모두 멈춘 어둠 속에서 그 사람의 눈만 번쩍인다. */
  private _glare(top: Runner) {
    this._sim.halt(GLARE);
    this._sim.events.push({ type: 'glare', top });
  }

  /** 필살기 이름이 화면 한가운데를 가른다. 다 지나간 뒤에야 효과가 터진다. */
  private _call(id: ArtId | 'blade', top: Runner, title: string, name = '') {
    this._sim.halt(CUTIN);
    this._sim.events.push({ type: 'title', id, top, title, name });
  }

  private _stepArt(dt: number) {
    const { art } = this;
    if (!art) {
      if (this._artAt > 0 && this._front) this._startArt(this._front);
      return;
    }
    const { id, top } = art;
    if (top.state !== 'run') {
      this.art = null;
      return;
    }
    art.left -= dt;
    if (art.left > 0) return;
    const sim = this._sim;
    if (art.step === 'cast') {
      this.art = null;
      top.mood = null;
      top.tired = rand(0.6, 1.2);
      return;
    }
    if (art.step === 'chant') {
      Object.assign(art, { step: 'call', left: 0.02 });
      this._call(id, top, ARTS[id].title, ARTS[id].name);
      return;
    }
    if (this._luck < (id === 'blink' ? 0.5 : 0.2)) {
      this.art = null;
      top.mood = { kind: 'shy', left: 1.6, speed: 0 };
      this._say(3, '{A이} 외쳤지만 아무 일도 없었습니다!', top);
      sim.events.push({ type: 'art', id, step: 'fail', top });
      return;
    }
    const front = this._front ?? top;
    const others = sim.racing().filter((one) => one !== top && one.state === 'run');
    const time = 2.8;
    Object.assign(art, { step: 'cast', left: time });
    // 다른 사람들이 얼마나 나아가는지에 맞춰 선두 언저리까지만 간다.
    const pace = id === 'domain' || id === 'eyes' ? 0.1 : id === 'lend' ? 0.35 : 1;
    const speed =
      (front.x - top.x + (id === 'golden' ? rand(-20, 120) : id === 'domain' ? rand(-190, 10) : rand(-60, 110))) /
        time /
        108 +
      pace;
    top.mood = { kind: 'art', left: 9, speed: Math.max(0.9, Math.min(5, speed)) };
    if (id === 'domain') for (const one of others) one.mood = { kind: 'stuck', left: time, speed: 0 };
    if (id === 'lend') for (const one of others) one.mood = { kind: 'lend', left: time, speed: 0.35 };
    if (id === 'bloom')
      for (const one of others)
        if (one.x > top.x && Math.random() < 0.6) sim.afflict(one, pick<Effect>(['dizzy', 'dizzy', 'spin', 'back']));
    if (id === 'golden')
      for (const one of others) if (Math.abs(one.x - top.x) < 90) sim.afflict(one, pick<Effect>(['up', 'back']));
    // 환술: 저마다 딴 데를 보고, 춤추고, 비틀거린다.
    if (id === 'eyes')
      for (const one of others)
        one.mood = { kind: pick<Mood>(['watch', 'dance', 'dizzy']), left: time * rand(0.7, 1), speed: 0.1 };
    if (id === 'blink') {
      top.x = Math.min(sim.goal - 45, front.x + rand(20, 60));
      top.mood = { kind: 'art', left: 9, speed: 1.1 };
      art.left = 1.3;
    }
    sim.halt(0.7);
    sim.events.push({ type: 'art', id, step: 'cast', top });
  }

  private _startStir(front: Runner) {
    const sim = this._sim;
    const room = sim.goal - front.x;
    if (room > this._stirAt) return;
    // 다른 사건이 끝나기를 기다리되, 너무 늦으면 접는다.
    if (sim.finished > 0 || room < (sim.stretch ? 230 : 1300)) this._stirAt = 0;
    if (this._stirAt === 0 || this._blade || (!sim.stretch && sim.busy)) return;
    const id = this._stirId;
    const near = this._free().filter((one) => !one.dummy && Math.abs(one.x - front.x) < 350);
    if (near.length < 2) return;
    this._stirAt = 0;
    this._goofs = 0;
    const x = front.x - 10;
    const y = 64;
    this.stir = { id, x, y, age: 0, seats: new Map() };
    this.cash = { x, left: 9 };
    this._say(3, pick(STIRS[id].open));
    sim.events.push({ type: 'stir', id, x, y });
  }

  // 뒤따르던 사람도 앞서 있던 사람도 모두 둘러선다. 누가 어느 쪽에 서는지는 운이라 순위가 섞인다.
  private _stepStir(dt: number) {
    const { stir } = this;
    if (this.cash && (this.cash.left -= dt) <= 0) this.cash = null;
    if (!stir) {
      if (this._stirAt > 0 && this._front) this._startStir(this._front);
      return;
    }
    const { seats } = stir;
    // 돈은 떨어지는 자리가 자꾸 바뀌어, 그때마다 우르르 옮겨 다닌다.
    const pile = Math.floor(stir.age / 0.8) !== Math.floor((stir.age + dt) / 0.8);
    stir.age += dt;
    if (pile) {
      const x = stir.x + rand(-85, 85);
      const y = rand(28, 100);
      [...seats.keys()].forEach((one) => seats.set(one, { x: x + rand(-42, 42), y: y + rand(-26, 26) }));
    }
    for (const one of this._sim.racing()) {
      if (one.state !== 'run' || stir.age < 0.4) continue;
      if (one.x < stir.x - 170) one.boost = Math.max(one.boost, 0.1);
      else if (!seats.has(one)) {
        const angle = rand(0, Math.PI * 2);
        const far = rand(34, 58);
        const y = Math.max(6, Math.min(122, stir.y + 6 + Math.sin(angle) * far));
        seats.set(one, { x: stir.x + Math.cos(angle) * far * 1.3, y });
      }
      const seat = seats.get(one);
      if (!seat) continue;
      one.mood = { kind: 'scoop', left: 9, speed: 0 };
      const step = 190 * dt;
      one.x += Math.max(-step, Math.min(step, seat.x - one.x));
      one.y += Math.max(-step, Math.min(step, seat.y - one.y));
    }
    if (stir.age > 4.1) this._endStir(stir);
  }

  private _endStir({ id, x, y, seats }: Stir) {
    const { ends } = STIRS[id];
    let roll = Math.random() * ends.reduce((sum, one) => sum + one.weight, 0);
    const end = ends.find((one) => (roll -= one.weight) <= 0) ?? ends[0];
    const crowd = [...seats.keys()].filter((one) => one.state === 'run');
    const lucky = pick(crowd.filter((one) => !one.dummy));
    this.stir = null;
    if (this.cash) this.cash.left = 0.5;
    // 제각기 정신을 차린다.
    const all = (kind: Mood, most: number) =>
      crowd.forEach((one) => (one.mood = { kind, left: rand(0.1, most), speed: 0 }));
    all('watch', 0.9);
    if (end.id === 'rich') all('dance', 1.6);
    if (end.id === 'fake') all('cry', 1.6);
    if (end.id === 'bundle' && lucky) this._sim.fall(lucky, 'flat', 1.6);
    if (end.id === 'owner') crowd.forEach((one) => Object.assign(one, { mood: null, boost: rand(0, 1.3) }));
    this._say(3, end.text, undefined, lucky);
    this._sim.events.push({ type: 'stir', id, end: end.id, x, y });
  }

  // 조짐 없이 갑자기 변한다. 모두 멈춘 채 놀라고, 그 뒤로 오래 달리며 한 명씩 제친다. 마지막 직선은 승부의 자리라 그 전에 끝낸다.
  private _stepWarp() {
    const sim = this._sim;
    const front = this._front;
    if (!this._warpAt || !front || sim.goal - front.x > this._warpAt || this._blade) return;
    if (sim.goal - front.x < 1450) this._warpAt = 0;
    if (!this._warpAt || sim.busy) return;
    // 중간보다 뒤에서 달리던 사람들이 앞자리 다툼까지 한 번에 올라온다.
    const rest = sim.order.slice(sim.finished);
    const able = this._free(rest.slice(Math.floor(rest.length * 0.45))).filter(
      (one) => front.x - one.x > 40 && front.x - one.x < 420
    );
    const count = Math.max(1, Math.min(4, Math.floor(rest.length / 5)));
    const tops: Runner[] = [];
    while (tops.length < count && able.length > 0)
      tops.push(...able.splice(Math.floor(Math.random() * able.length), 1));
    if (tops.length === 0) return;
    this._warpAt = 0;
    const left = 4;
    // 저마다 다른 줄로 갈라져 겹치지 않고 달린다.
    tops.sort((a, b) => a.y - b.y);
    for (const [i, top] of tops.entries()) {
      const far = front.x - top.x + rand(20, 110);
      top.mood = { kind: this._fresh(STUNT_LIST), left, speed: 1 + far / left / 104, total: left };
      if (tops.length > 1) {
        top.aimY = ((i + 0.5) / tops.length) * DEPTH;
        top.aimLeft = left;
      }
      top.act = null;
      top.next = null;
      top.spent = true;
      top.aura = false;
    }
    sim.halt(0.55);
    sim.events.push({ type: 'stunt', tops });
    const [top, by] = tops;
    if (!by) this._say(3, STUNTS[top.mood?.kind as Stunt], top);
    else if (tops.length === 2) this._say(3, '{A}, {B}, 둘이 한꺼번에 변신합니다!', top, by);
    else this._say(3, `{A}, {B} 등 ${tops.length}명이 한꺼번에 변신합니다!`, top, by);
  }

  private _goof(top: Runner) {
    const { text, mood, left, next } = pick(GOOFS);
    if (mood) {
      top.mood = { kind: mood, left, speed: MOODS[mood].speed, total: left };
      top.next = next ?? null;
    } else this._sim.fall(top, 'down', left);
    this._say(3, text, top);
    this._sim.events.push({ type: 'goof', top });
  }

  private _stepMoods(dt: number) {
    this._sim.tops.forEach((top) => {
      const { mood } = top;
      if (!mood) return;
      const age = (mood.total ?? mood.left) - mood.left;
      // 팔을 뻗는 동안은 느리다가, 당기는 순간 튕겨 나간다. 풍선도 놓는 순간부터 빠르다.
      if (mood.kind === 'sling' || mood.kind === 'balloon') {
        const pull = age < 0.9 ? 0.45 : 1 + 0.55 / Math.max(0.6, (mood.total ?? 2) - 0.9);
        top.x += (pull - 1) * 108 * mood.speed * dt;
        if (mood.kind === 'balloon' && age > 0.9) top.aimY = 64 + Math.sin(age * 9) * 60;
      }
    });
  }

  // ---------------------------------------------------------------- 무기

  shoot(): boolean {
    const sim = this._sim;
    const list = sim.order.slice(sim.finished);
    if (list.length < 4) return false;
    const by = pick(this._free(list.slice(Math.ceil(list.length / 2))));
    const target = pick(this._free(list.slice(0, Math.max(1, Math.floor(list.length / 4)))));
    if (!by || !target || by === target) return false;
    const kind = this._fresh(SHOT_LIST);
    this.shots.push({
      kind,
      by,
      target,
      x: by.x,
      y: by.y,
      z: 20,
      from: { x: by.x, y: by.y },
      to: { x: target.x, y: target.y },
      age: 0,
      step: 0,
      hit: new Set([by]),
    });
    by.act = { kind: kind === 'wave' || kind === 'cannon' ? 'shove' : 'punch', left: 0.6 };
    if (kind === 'wave' || kind === 'cannon') by.mood = { kind: 'stuck', left: 0.9, speed: 0.4 };
    this._say(2, SHOTS[kind], target, by);
    sim.events.push({ type: 'shot', kind, top: target, by });
    return true;
  }

  private _hitAll(x: number, y: number, reach: number, strike: (top: Runner) => void) {
    const tops = this._sim.tops.filter(
      (top) => top.state === 'run' && this._sim.isOpen(top) && Math.hypot(top.x - x, (top.y - y) * 1.2) < reach
    );
    tops.forEach(strike);
    return tops;
  }

  // 포물선을 그리며 날아간다. 다 날아갔으면 true.
  private _arc(shot: Shot, high: number) {
    const { target, from } = shot;
    const k = Math.min(1, shot.age / FLIGHT);
    // 상대가 달리는 만큼 앞을 노린다.
    if (k < 0.8) shot.to = { x: target.x + target.vx * (FLIGHT - shot.age) * 0.9, y: target.y };
    shot.x = from.x + (shot.to.x - from.x) * k;
    shot.y = from.y + (shot.to.y - from.y) * k;
    shot.z = 20 * (1 - k) + Math.sin(k * Math.PI) * high;
    return k >= 1;
  }

  private _fly(shot: Shot, dt: number): boolean {
    const sim = this._sim;
    const { kind, by, target } = shot;
    shot.age += dt;
    switch (kind) {
      case 'water': {
        if (!this._arc(shot, 90)) return true;
        const tops = this._hitAll(shot.x, shot.y, 54, (top) =>
          sim.afflict(top, pick<Effect>(['back', 'spin', 'dizzy']))
        );
        tops.forEach((top) => this._note('{A}, 물벼락에 떠내려가요!', top));
        sim.events.push({ type: 'splash', x: shot.x, y: shot.y });
        return false;
      }
      case 'net': {
        if (!this._arc(shot, 70)) return true;
        const tops = this._hitAll(shot.x, shot.y, 50, (top) => {
          top.mood = { kind: 'net', left: rand(1.5, 2), speed: 0.15 };
        });
        tops.forEach((top) => this._note('{A}, 그물에 걸렸어요!', top));
        if (tops.length === 0) this._note('그물이 빗나갔어요!');
        return false;
      }
      case 'grenade': {
        if (shot.step === 0) {
          if (this._arc(shot, 60)) Object.assign(shot, { step: 1, age: 0, z: 0 });
          return true;
        }
        if (shot.step === 1) {
          // 바닥에서 똑딱거린다. 누가 도로 던지면 던진 사람에게 간다.
          // 노린 사람 발밑을 따라 구른다. 그래야 뒤로 흘러 보이지 않고 앞에서 터진다.
          shot.x += Math.max(60, Math.min(260, 108 + (target.x - shot.x) * 4)) * dt;
          if (shot.age > 0.55 && !shot.hit.has(target)) {
            shot.hit.add(target);
            const saver = this._free().find((top) => top !== by && Math.hypot(top.x - shot.x, top.y - shot.y) < 40);
            if (saver && Math.random() < 0.2) {
              saver.act = { kind: 'shove', left: 0.4 };
              this._note('{A이} 수류탄을 도로 던졌어요!', saver);
              Object.assign(shot, { step: 2, age: 0, target: by, from: { x: shot.x, y: shot.y } });
              return true;
            }
          }
          if (shot.age < 1) return true;
        } else if (!this._arc(shot, 60)) return true;
        const tops = this._hitAll(shot.x, shot.y, 44, (top) =>
          sim.fling(top, shot.step === 1 ? rand(-230, -40) : rand(-90, 190), rand(-40, 40), rand(160, 240))
        );
        tops.forEach((top) => this._note('{A}, 수류탄에 날아가요!', top));
        sim.events.push({ type: 'bang', x: shot.x, y: shot.y });
        return false;
      }
      case 'boomerang': {
        const back = shot.step === 1;
        const goal = back ? by : target;
        const dx = goal.x - shot.x;
        shot.x += (back ? Math.min(-120, dx * 3) : 430) * dt;
        shot.y += (goal.y - shot.y) * Math.min(1, dt * 5);
        shot.z = 14;
        this._free().forEach((top) => {
          if (shot.hit.has(top) || Math.abs(top.x - shot.x) > 12 || Math.abs(top.y - shot.y) > 12) return;
          shot.hit.add(top);
          sim.afflict(top, pick<Effect>(['spin', 'dizzy', 'up']));
          this._note('{A}, 부메랑에 맞았어요!', top);
        });
        if (!back && (shot.x > target.x + 50 || shot.age > 2.4)) shot.step = 1;
        if (!back || (Math.abs(dx) > 14 && shot.age < 5)) return true;
        if (this._free([by]).length > 0 && Math.random() < 0.5) {
          sim.afflict(by, 'back');
          this._note('던진 {A이} 부메랑에 맞았어요!', by);
        }
        return false;
      }
      case 'hook': {
        if (shot.step === 0) {
          const k = Math.min(1, shot.age / 0.45);
          shot.x = by.x + (target.x - by.x) * k;
          shot.y = by.y + (target.y - by.y) * k;
          if (k < 1) return true;
          if (by.state !== 'run' || this._free([target]).length === 0) return false;
          const pulled = Math.random() < 0.6;
          Object.assign(shot, { step: pulled ? 1 : 2, age: 0 });
          if (pulled) this._note('{A이} 낚싯줄로 날아가요!', by);
          else this._note('{A이} 낚싯줄에 끌려가요!', target);
          return true;
        }
        if (shot.age > 1 || by.state !== 'run' || target.state !== 'run') return false;
        const pull = Math.min(420, Math.abs(target.x - by.x) * 2.6) * dt;
        if (shot.step === 1) by.x = Math.min(target.x + 10, by.x + pull);
        else target.x -= pull * 0.75;
        Object.assign(shot, { x: target.x, y: target.y });
        return true;
      }
      case 'wave': {
        if (shot.age < 0.8) {
          Object.assign(shot, { x: by.x + 14, y: by.y });
          return true;
        }
        if (shot.step === 0) {
          shot.step = 1;
          by.act = { kind: 'shove', left: 0.5 };
          sim.events.push({ type: 'bang', x: by.x + 14, y: by.y });
        }
        shot.x += 480 * dt;
        this._free().forEach((top) => {
          if (shot.hit.has(top) || Math.abs(top.x - shot.x) > 14 || Math.abs(top.y - shot.y) > 26) return;
          shot.hit.add(top);
          sim.fling(top, rand(-30, 60), Math.sign(top.y - shot.y || 1) * rand(30, 70), rand(160, 230));
          this._note('{A}, 장풍에 튕겨 나가요!', top);
        });
        return shot.x < (this._front?.x ?? 0) + 90;
      }
      default: {
        // 대포: 자기를 쏜다. 선두 근처 어디에 떨어질지는 모른다.
        Object.assign(shot, { x: by.x, y: by.y });
        if (shot.age < 0.85) return by.state !== 'out';
        if (by.state !== 'run') return false;
        const far = Math.max(120, target.x - by.x + target.vx * 1.15 + rand(-70, 60));
        sim.fling(by, Math.min(420, far / 1.15), 0, 240);
        this._note('{A이} 대포로 날아가요!', by);
        sim.events.push({ type: 'bang', x: shot.x, y: shot.y });
        return false;
      }
    }
  }

  // ---------------------------------------------------------------- 몸싸움

  // 순위를 크게 흔드는 것은 큰 사건의 몫이라, 몸싸움은 한두 자리만 오가게 둔다.
  // 옆에 붙은 사람끼리 밀고 잡고 던진다. 카메라는 움직이지 않고, 한꺼번에 두 건까지만.
  private _brawl(dt: number) {
    if (this._sim.time < 2.5) return;
    this._brawlLeft -= dt;
    if (this._brawlLeft > 0 || this.links.length >= 2) return;
    const { stretch } = this._sim;
    this._brawlLeft = rand(1, 2) * (stretch ? 1.4 : 1);
    const free = this._fighters();
    const pairs: [Runner, Runner][] = [];
    for (const by of free)
      for (const top of free) {
        const dx = top.x - by.x;
        if (by !== top && dx > -8 && dx < 24 && Math.abs(top.y - by.y) < 15) pairs.push([by, top]);
      }
    if (pairs.length === 0) return;
    const [by, top] = pick(pairs);
    const sim = this._sim;
    const side = Math.sign(top.y - by.y || 1);
    // 마지막 직선에서는 승부를 가리지 않게 밀고 당기기만 한다.
    // 크게 때리고 던지는 것은 누가 그랬는지 말해 주는 clash 가 맡고, 여기서는 잔 몸싸움만 한다.
    const all = ['shove', 'shove', 'shove', 'grab', 'grab', 'punch', 'back'] as const;
    const kind = pick<(typeof all)[number]>(stretch ? ['shove', 'grab'] : [...all]);
    by.immune = Math.max(by.immune, 0.5);
    switch (kind) {
      case 'shove':
        by.act = { kind: 'shove', left: 0.4 };
        sim.knock(top, -40, side * 220);
        top.vx *= 0.6;
        if (Math.random() < 0.5) sim.fall(top, 'down', rand(0.25, 0.45));
        break;
      case 'punch':
        by.act = { kind: 'punch', left: 0.35 };
        sim.fall(top, 'down', rand(0.3, 0.5));
        // 때린 자리에서 둘이 갈라져야 누가 맞았는지 보인다.
        sim.knock(top, 60, side * 170);
        by.kx = -70;
        break;
      default:
        this.links.push({ kind, by, top, left: kind === 'grab' ? 0.8 : 2.4 });
        if (kind === 'grab') by.act = { kind: 'grab', left: 0.8 };
        if (kind === 'back') sim.board(by, 'back');
    }
    sim.events.push({ type: 'scuffle', kind, top, by });
    if (kind === 'shove' || kind === 'punch') {
      sim.bump(top, by, 1);
      sim.shock(top, by, 1);
    }
  }

  private _wrestle(link: Link, dt: number): boolean {
    const sim = this._sim;
    const { kind, by, top } = link;
    link.left -= dt;
    if (kind === 'grab') {
      if ([by, top].some((one) => one.state !== 'run' || one.mood) || Math.abs(top.x - by.x) > 60) return false;
      by.x += (top.x - 13 - by.x) * Math.min(1, dt * 14);
      by.y += (top.y - by.y) * Math.min(1, dt * 10);
      top.vx *= Math.exp(-4.5 * dt);
      if (link.left > 0) return true;
      // 잡아당긴 힘으로 튀어 나간다.
      by.boost = 0.7;
      by.x += 6;
      if (Math.random() < 0.5) sim.fall(top, 'down', rand(0.3, 0.5));
      return false;
    }
    if (kind === 'lift') {
      const held = top.state === 'ride' && top.ride === 'lifted';
      if (!held) return false;
      if (by.state !== 'run') {
        sim.fling(top, 40, 0, 60);
        return false;
      }
      Object.assign(top, { x: by.x, y: by.y, z: sim.ground(by.x, by.y) + 34 });
      by.vx *= Math.exp(-1.2 * dt);
      if (link.left > 0) return true;
      by.act = { kind: 'shove', left: 0.35 };
      // 말과 충격은 던지는 순간에 나온다.
      sim.strike(top, by, rand(-210, -130), rand(-50, 50), rand(150, 190));
      this._say(2, CLASHES.throw.hit, top, by);
      sim.events.push({ type: 'clash', step: 'hit', move: 'throw', top, by });
      return false;
    }
    // 업힌 사람이 by, 업은 사람이 top
    if (by.state !== 'ride' || by.ride !== 'back') return false;
    if (top.state !== 'run' || link.left <= 0) {
      const leap = link.left <= 0 && top.state === 'run';
      sim.fling(by, leap ? rand(210, 280) : 60, rand(-20, 20), leap ? 150 : 80);
      if (leap) this._note('{B이} {A을} 밟고 뛰었어요!', top, by, true);
      return false;
    }
    Object.assign(by, { x: top.x - 4, y: top.y + 0.1, z: top.z + 11 });
    top.vx *= Math.exp(-0.7 * dt);
    return true;
  }

  // 뒷사람이 앞사람을 붙잡고, 그 뒷사람이 또 붙잡는다. 손이 닿는 거리에 있어야 잡히므로 떨어져 달리면 안전하다.
  private _stepTug(dt: number) {
    const sim = this._sim;
    const { tug } = this;
    const reach = (top: Runner) =>
      this._fighters().filter((one) => {
        const dx = top.x - one.x;
        return one !== top && dx > 2 && dx < 34 && Math.abs(top.y - one.y) < 24 && !tug?.hands.includes(one);
      });
    if (!tug) {
      if (sim.act !== 1 || sim.time < 1.2 || sim.busy) return;
      this._tugLeft -= dt;
      if (this._tugLeft > 0) return;
      this._tugLeft = 0.25;
      const top = pick(this._fighters().filter((one) => !one.dummy && reach(one).length > 0));
      const by = top && pick(reach(top));
      if (!top || !by) return;
      this.tug = { top, hands: [by], left: rand(1.5, 2.1), next: 0.4 };
      sim.events.push({ type: 'scuffle', kind: 'hang', top, by });
      return;
    }
    const { top, hands } = tug;
    const held = (one: Runner) => one.state === 'run' && !one.mood;
    const cut = hands.findIndex((one) => !held(one));
    if (cut >= 0) hands.length = cut;
    if (!held(top) || hands.length === 0) {
      this.tug = null;
      this._tugLeft = 0.6;
      return;
    }
    hands.forEach((one, i) => {
      const ahead = hands[i - 1] ?? top;
      one.act = { kind: 'grab', left: 0.1 };
      one.x += (ahead.x - 13 - one.x) * Math.min(1, dt * 12);
      one.y += (ahead.y - one.y) * Math.min(1, dt * 9);
    });
    top.vx *= Math.exp(-2.2 * hands.length * dt);
    tug.left -= dt;
    tug.next -= dt;
    if (tug.next <= 0 && hands.length < 3) {
      tug.next = 0.35;
      const more = pick(reach(hands[hands.length - 1]).filter((one) => one !== top));
      if (more) {
        hands.push(more);
        tug.left = Math.max(tug.left, 0.9);
        sim.events.push({ type: 'scuffle', kind: hands.length === 3 ? 'train' : 'join', top, by: more });
      }
    }
    if (tug.left > 0) return;
    this.tug = null;
    this._tugLeft = rand(1.2, 2.2);
    const [by] = hands;
    const roll = Math.random();
    if (roll < 0.45) {
      // 뿌리친다. 매달렸던 사람들이 줄줄이 넘어진다.
      hands.forEach((one) => sim.fall(one, 'down', rand(0.4, 0.8)));
      top.boost = 0.6;
      sim.bump(by, top, 2);
      this._note('{A이} 뿌리쳤어요!', top, undefined, true);
    } else if (roll < 0.8) {
      // 잡아당긴 힘으로 앞질러 나간다.
      by.boost = 0.8;
      by.x = top.x + 4;
      sim.fall(top, 'down', rand(0.4, 0.8));
      sim.bump(top, by, 2);
      this._note('{B이} {A을} 넘어뜨렸어요!', top, by, true);
    } else {
      for (const one of [top, ...hands]) sim.fall(one, 'down', rand(0.5, 1));
      sim.bump(top, by, 2);
      this._note(hands.length > 1 ? '줄줄이 넘어졌어요!' : '둘 다 넘어졌어요!', top, undefined, true);
    }
  }

  // ---------------------------------------------------------------- 큰 몸싸움

  /** 바로 뒤에 있던 사람이 앞사람에게 달려든다. 길을 막는 것만은 앞에 있는 사람이 뒤로 한다. */
  clash(move: ClashMove = this._fresh(Object.keys(CLASHES) as ClashMove[])): boolean {
    const free = this._fighters();
    const pairs: [Runner, Runner][] = [];
    for (const by of free)
      for (const top of free) {
        const dx = (top.x - by.x) * (move === 'block' ? -1 : 1);
        if (by === top || dx <= 8 || dx >= (move === 'block' ? 80 : REACH) || by.dummy || top.dummy) continue;
        if (move === 'block' || this._next(by, top)) pairs.push([by, top]);
      }
    // 당한 사람이 바로 뒤까지 왔으면 되갚는다. 멀면 화나서 쫓아가는 것(_stepSurge)이 먼저다.
    const { grudge } = this;
    this.grudge = null;
    const far = grudge ? grudge.top.x - grudge.by.x : 0;
    const again = grudge && far > 0 && far < REACH && this._free([grudge.by, grudge.top]).length === 2;
    const ahead = pairs.filter(([, one]) => this._sim.order.indexOf(one) < this._sim.order.length / 2);
    const pair = again ? [grudge.by, grudge.top] : pick(ahead.length > 0 ? ahead : pairs);
    if (!pair) return false;
    const [by, top] = pair;
    if (again && move === 'block') move = pick<ClashMove>(['punch', 'smash', 'throw', 'pull', 'hug']);
    this.fight = { move, by, top, age: 0, left: 1.6 + Math.max(0, far) / 150, struck: false };
    this._sim.events.push({ type: 'clash', step: 'go', move, top, by });
    return true;
  }

  /** 바로 앞에서 달리는 사람인가. 사이에 누가 있는데 건너뛰어 덤비면 까닭 없이 날아든 것처럼 보인다. */
  private _next(by: Runner, top: Runner) {
    if (Math.abs(top.y - by.y) > 50) return false;
    return !this._sim.tops.some((one) => {
      if (one === by || one === top || one.state === 'out' || one.x <= by.x || one.x >= top.x) return false;
      const at = by.y + ((top.y - by.y) * (one.x - by.x)) / (top.x - by.x);
      return Math.abs(one.y - at) < 15;
    });
  }

  private _stepClash(dt: number) {
    const now = this.fight;
    if (!now) return;
    const { move, by, top } = now;
    now.left -= dt;
    now.age += dt;
    if (now.struck) {
      if (now.left <= 0) this.fight = null;
      return;
    }
    // 그사이 다른 일에 휘말리면 없던 일이 된다.
    if (now.left <= 0 || by.state !== 'run' || top.state !== 'run' || this._free([by, top]).length < 2) {
      this.fight = null;
      return;
    }
    if (move === 'block') {
      if (now.age < 0.7) return;
    } else {
      by.act = { kind: move === 'smash' ? 'cock' : move === 'punch' ? 'punch' : 'grab', left: 0.2 };
      // 큰 글러브는 팔 길이만큼 떨어져서 친다. 너무 붙었으면 한 걸음 물러서며 당긴다.
      const reach = move === 'smash' ? 34 : 12;
      by.x += Math.min(210 * dt, Math.max(move === 'smash' ? -70 * dt : 0, top.x - reach - by.x));
      by.y += (top.y - by.y) * Math.min(1, dt * 7);
      // 누가 누구에게 가는지 보이도록, 닿더라도 잠깐은 나란히 뛴다.
      if (now.age < 0.7 || top.x - by.x > reach + 4 || Math.abs(top.y - by.y) > 6) return;
    }
    now.struck = true;
    now.left = 1;
    const sim = this._sim;
    const wide = top.y < DEPTH / 2 ? 1 : -1;
    const hit = Math.random() < (move === 'punch' || move === 'smash' ? 0.96 : 0.75);
    sim.halt(move === 'smash' && hit ? 0.2 : 0.13);
    sim.linger(0.8);
    // 넘어진 사람 바로 뒤에서 오던 사람들
    const behind = (of: Runner, far: number) =>
      this._free().filter((one) => one !== by && one !== top && one.x < of.x && one.x > of.x - far);
    const trips = (list: Runner[], odds: number) =>
      list.forEach((one) => Math.random() < odds && sim.fall(one, 'down', rand(0.6, 1.1)));
    if (move === 'block') {
      by.vx = 40;
      sim.fall(by, 'flat', hit ? rand(0.7, 1) : rand(1.6, 2.1));
      if (hit) trips([top, ...behind(by, 130).slice(0, 3)], 0.85);
      else for (const one of [top, ...behind(by, 90)]) one.boost = Math.max(one.boost, 0.6);
    } else if (!hit) {
      top.boost = 0.7;
      by.vx = 90;
      sim.fall(by, 'down', rand(1.2, 1.7));
    } else if (move === 'punch') {
      // 작은 펀치: 휘청이며 옆이나 뒤로 조금 밀려나 넘어진다.
      const back = Math.random() < 0.4;
      sim.fling(top, back ? rand(-90, -40) : rand(30, 80), back ? rand(-30, 30) : wide * rand(110, 160), rand(70, 95));
      sim.shock(top, by, 2);
    } else if (move === 'smash') {
      // 큰 펀치: 글러브에 맞고 길 끝까지 날아가며, 가는 길에 있는 사람도 쳐 낸다.
      by.act = { kind: 'smash', left: 0.6 };
      if (Math.random() < 0.5) sim.strike(top, by, rand(290, 360), rand(-40, 40), rand(115, 145));
      else sim.strike(top, by, rand(70, 130), wide * rand(260, 330), rand(115, 145));
    } else if (move === 'throw') {
      now.left = 1.9;
      sim.board(top, 'lifted');
      sim.events.push({ type: 'scuffle', kind: 'lifted', top, by });
      by.act = { kind: 'lift', left: 0.85 };
      this.links.push({ kind: 'lift', by, top, left: 0.8 });
      this.grudge = { by: top, top: by };
      this._wronged = { ...this.grudge, at: sim.time, move };
      return;
    } else if (move === 'pull') {
      sim.fling(top, rand(-210, -150), rand(-20, 20), 80);
      by.boost = 1.1;
    } else {
      const left = rand(1.3, 1.9);
      for (const one of [by, top]) {
        one.vx = 130;
        sim.fall(one, 'down', left);
      }
      by.x = top.x - 5;
      by.y = top.y + 1;
    }
    // 맞은 사람만 되갚는다. 헛스윙한 사람은 화낼 까닭이 없다.
    this.grudge = hit && move !== 'block' ? { by: top, top: by } : null;
    if (this.grudge) this._wronged = { ...this.grudge, at: sim.time, move };
    this._say(2, CLASHES[move][hit ? 'hit' : 'miss'], top, by);
    sim.events.push({ type: 'clash', step: hit ? 'hit' : 'miss', move, top, by });
  }

  // ---------------------------------------------------------------- 틀을 깨는 사건

  special(act: Act, id?: string): boolean {
    const sim = this._sim;
    const list = SPECIALS.filter((one) => (act === 2) === (one.land ?? false));
    const chosen = id ?? this._fresh(list.map((one) => one.id));
    const special = SPECIALS.find((item) => item.id === chosen) as Special;
    const people = this._free(sim.order.slice(sim.finished));
    const top = pick(people.filter((one) => one.x > sim.rearLine));
    const front = this._front;
    if (!top || !front) return false;
    let { thing } = special;
    if (special.id === 'gate') {
      if (sim.goal - front.x < 1400 || this.gate) return false;
      this.gate = { x: front.x + 330, age: 0, fooled: 0 };
    } else if (special.id === 'ball') {
      if (this.ball) return false;
      const last = people[people.length - 1];
      this.ball = { x: last.x - 230, y: 64, r: 13, left: 6, riders: [] };
    } else {
      thing ??= pick(THINGS);
      const more = { reach: special.reach, count: special.count };
      sim.bring(special.way as Way, thing, pick(special.effects as Effect[]), top, undefined, more, special.speed);
    }
    this._say(2, special.text, top, undefined, thing);
    sim.events.push({ type: 'special', id: special.id, top });
    if (special.later) this._later.push({ left: special.later[0], event: { type: 'note', text: special.later[1] } });
    return true;
  }

  private _stepGate(dt: number) {
    const { gate } = this;
    if (!gate) return;
    // 네 명이 속으면 종이가 찢어진다.
    if (gate.age === 0)
      this._free().forEach((top) => {
        if (gate.fooled >= 4 || top.x < gate.x || top.x > gate.x + 40) return;
        gate.fooled++;
        const left = rand(1.6, 2);
        top.mood = { kind: 'dance', left, speed: 0, total: left };
        this._note('{A}, 결승선 통과! …가짜예요!', top);
      });
    if (gate.fooled >= 4 || gate.age > 0 || (gate.fooled > 0 && (this._front?.x ?? 0) > gate.x + 60)) gate.age += dt;
    if (gate.age > 1.4) this.gate = null;
  }

  private _stepBall(dt: number) {
    const { ball } = this;
    if (!ball) return;
    const sim = this._sim;
    ball.left -= dt;
    ball.x += (ball.riders.length > 0 ? 200 : 290) * dt;
    this._free().forEach((top) => {
      if (ball.riders.length >= 8 || Math.abs(top.x - ball.x) > ball.r + 8 || Math.abs(top.y - ball.y) > 30) return;
      sim.board(top, 'ball');
      ball.riders.push(top);
      ball.r = Math.min(38, ball.r + 3.5);
      this._note('{A}, 눈덩이에 붙었어요!', top);
    });
    ball.riders = ball.riders.filter((top) => top.state === 'ride' && top.ride === 'ball');
    // 굴러가는 눈덩이의 겉에 붙어 함께 돈다.
    ball.riders.forEach((top, i) => {
      const at = (i / ball.riders.length) * Math.PI * 2 - ball.x / ball.r / 1.6;
      const z = Math.max(0, ball.r - Math.sin(at) * ball.r - 10);
      Object.assign(top, { x: ball.x + Math.cos(at) * ball.r, y: ball.y + 0.2, z: sim.ground(ball.x, ball.y) + z });
    });
    if (ball.left > 0 && ball.x < sim.goal - 200 && ball.x < (this._front?.x ?? 0) + 60) return;
    ball.riders.forEach((top) => sim.fling(top, rand(-60, 270), rand(-60, 60), rand(150, 250)));
    if (ball.riders.length > 0) this._note('눈덩이가 터졌어요!');
    sim.events.push({ type: 'splash', x: ball.x, y: ball.y });
    this.ball = null;
  }
}
