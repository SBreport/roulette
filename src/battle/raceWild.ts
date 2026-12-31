// 경주의 사건 목록. 자료와 뽑기만 있고, 실제로 벌이는 일은 race.ts, 그림은 raceThings.ts, 연출은 raceView.ts 가 한다.
// 사건을 늘리려면 여기에 줄을 더하면 된다.
//
// 글의 {A} 는 겪는 사람, {B} 는 저지른 사람, {T} 는 물건. 뒤에 이·을·은·로를 붙이면 받침에 맞춰 바뀐다.

/** 막판 필살기. 설명은 raceShow.ts 에 있다. */
export type Stunt =
  | 'neck'
  | 'long'
  | 'legs'
  | 'paws'
  | 'hands'
  | 'rotor'
  | 'head'
  | 'halves'
  | 'mole'
  | 'swim'
  | 'nap'
  | 'rocket'
  | 'windup'
  | 'wheels'
  | 'clones'
  | 'plane'
  | 'balloon'
  | 'sling'
  | 'moonwalk'
  | 'disco';
/** 사건 목록에서 쓰는 상태 */
type State =
  | 'sleep'
  | 'freeze'
  | 'giant'
  | 'tiny'
  | 'reverse'
  | 'float'
  | 'dizzy'
  | 'dance'
  | 'ghost'
  | 'turtle'
  | 'stuck'
  | 'morph';
/** 뒤처진 사람이 치고 올라오는 모습: 구르기, 뛰기, 도파민, 분노, 쫓기기 */
/** 맞고 열받아 때린 사람을 쫓아갈 때 */
export type Surge = 'angry';
export type Mood = State | Stunt | Surge | 'draw' | 'sheath' | 'yield' | 'selfie' | 'shoe' | 'speech' | 'net' | Stirred;
/** 소동에 나오는 몸짓: 고백하기, 듣기, 구경, 울기, 손잡기. 그리고 비기 외우기, 쓰기, 기운 빼앗기기 */
type Stirred = 'scoop' | 'shy' | 'watch' | 'cry' | 'chant' | 'poke' | 'art' | 'lend';
export type Effect =
  | Exclude<State, 'morph'>
  | 'rush'
  | 'up'
  | 'fore'
  | 'back'
  | 'flat'
  | 'spin'
  | 'shock'
  | 'swap'
  | 'last'
  | 'first';
export type Way =
  | 'fall'
  | 'rain'
  | 'dash'
  | 'herd'
  | 'oncoming'
  | 'cross'
  | 'ride'
  | 'snatch'
  | 'block'
  | 'morph'
  | 'throw'
  | 'eat';

export const rand = (min: number, max: number) => min + Math.random() * (max - min);
export const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** 얼마나 오래, 얼마나 빠르게 달리나(1 이 보통) */
const FAST = { time: 3, speed: 1.8 };
export const MOODS: Record<Mood, { time: number; speed: number }> = {
  sleep: { time: 2.6, speed: 0 },
  freeze: { time: 2.2, speed: 1.7 },
  giant: { time: 4, speed: 1.5 },
  tiny: { time: 4, speed: 0.55 },
  reverse: { time: 1.6, speed: -0.7 },
  float: { time: 2.8, speed: 1.6 },
  dizzy: { time: 2.6, speed: 0.45 },
  dance: { time: 2.6, speed: 0 },
  ghost: { time: 3, speed: 1.6 },
  turtle: { time: 3, speed: 0.3 },
  stuck: { time: 2, speed: 0 },
  morph: { time: 3.6, speed: 1 },
  yield: { time: 3, speed: 0 },
  selfie: { time: 2.2, speed: 0 },
  shoe: { time: 2.1, speed: 0 },
  speech: { time: 2.3, speed: 0 },
  net: { time: 1.8, speed: 0.15 },
  draw: { time: 0.3, speed: 0.5 },
  sheath: { time: 0.45, speed: 0.12 },
  scoop: { time: 9, speed: 0 },
  shy: { time: 9, speed: 0 },
  watch: { time: 9, speed: 0 },
  cry: { time: 9, speed: 0 },
  poke: { time: 9, speed: 0.3 },
  chant: { time: 9, speed: 0.3 },
  art: { time: 9, speed: 2 },
  lend: { time: 9, speed: 0.35 },
  angry: FAST,
  neck: FAST,
  long: FAST,
  legs: FAST,
  paws: FAST,
  hands: FAST,
  rotor: FAST,
  head: FAST,
  halves: FAST,
  mole: FAST,
  swim: FAST,
  nap: FAST,
  rocket: FAST,
  windup: FAST,
  wheels: FAST,
  clones: FAST,
  plane: FAST,
  balloon: FAST,
  sling: FAST,
  moonwalk: FAST,
  disco: FAST,
};

// ---------------------------------------------------------------- 물건

// 이름과 먹을 수 있는가. 그림은 raceThings.ts 에 같은 이름으로 있다.
export const FOODS = [
  '수박',
  '피자',
  '도넛',
  '붕어빵',
  '김밥',
  '아이스크림',
  '삶은 달걀',
  '닭다리',
  '바나나',
  '햄버거',
  '떡볶이',
  '두부',
  '대파',
  '고등어',
];
export const THINGS = [
  ...FOODS,
  '냉장고',
  '세탁기',
  '변기',
  '소파',
  '피아노',
  '우산',
  '택배 상자',
  '자명종',
  '선풍기',
  '칫솔',
  '지우개',
  '노트북',
  '사무실 의자',
  '프린터',
  '결재 도장',
  '볼링공',
  '주사위',
  '로켓',
  '우체통',
  '화분',
  '오리',
  '고양이',
  '돼지',
  '문어',
  '닭',
  '고래',
  '펭귄',
  '거북이',
  '소',
  '말',
  '코끼리',
  '토끼',
  '꿀벌',
  '달팽이',
  '유령',
  '비행접시',
  '눈사람',
  '로봇',
  '석상',
  '부장님',
  '버스',
  '잠수함',
  '쇼핑카트',
  '욕조',
];

export const WAYS: Record<Way, { effects: Effect[]; lines: string[] }> = {
  fall: {
    effects: ['up', 'flat', 'back', 'fore', 'sleep', 'giant', 'tiny', 'dance', 'freeze'],
    lines: ['{T이} 떨어집니다!', '하늘에서 {T이} 떨어집니다!'],
  },
  rain: {
    effects: ['flat', 'back', 'dizzy', 'rush', 'tiny', 'dance', 'spin'],
    lines: ['{T} 비가 내립니다!', '하늘에서 {T이} 쏟아집니다!'],
  },
  dash: {
    effects: ['up', 'fore', 'flat', 'spin', 'dizzy', 'reverse'],
    lines: ['뒤에서 {T이} 달려옵니다!', '{T이} 끼어들었습니다!'],
  },
  herd: {
    effects: ['up', 'fore', 'flat', 'spin', 'dizzy', 'rush'],
    lines: ['{T} 떼가 몰려옵니다!', '{T이} 너무 많습니다!'],
  },
  oncoming: {
    effects: ['up', 'back', 'flat', 'spin', 'reverse'],
    lines: ['{T이} 거꾸로 달려옵니다!', '{T이} 역주행합니다!'],
  },
  cross: {
    effects: ['up', 'spin', 'dizzy', 'dance', 'freeze', 'sleep'],
    lines: ['{T이} 길을 건넙니다!', '{T이} 뛰어들었습니다!'],
  },
  ride: {
    effects: ['rush', 'turtle', 'dizzy'],
    lines: ['{A} 앞에 {T이} 멈췄습니다!', '{A이} {T을} 불렀습니다!'],
  },
  snatch: {
    effects: ['fore', 'back', 'up'],
    lines: ['{T이} {A을} 노립니다!', '{T이} {A을} 데리러 왔습니다!'],
  },
  block: {
    effects: ['back', 'up', 'flat', 'swap', 'sleep', 'giant', 'dance', 'rush'],
    lines: ['길에 {T이} 있습니다!', '누가 길에 {T을} 두고 갔습니다!'],
  },
  morph: {
    effects: ['rush', 'turtle', 'dizzy'],
    lines: ['{A이} {T로} 변했습니다!', '{A이} {T이} 됐습니다!'],
  },
  throw: {
    effects: ['sleep', 'freeze', 'tiny', 'giant', 'back', 'dizzy', 'reverse', 'float', 'dance', 'spin', 'flat'],
    lines: ['{B이} {A에게} {T을} 던집니다!', '{B}, 주머니에서 {T을} 꺼내 던집니다!'],
  },
  eat: {
    effects: ['giant', 'tiny', 'rush', 'float', 'ghost', 'sleep', 'dance', 'turtle', 'reverse', 'shock'],
    lines: ['{A이} {T을} 먹습니다!', '{A이} {T을} 주워 먹었습니다!'],
  },
};

export const EFFECTS: Record<Effect, string[]> = {
  sleep: ['{A}, 잠들었어요!', '{A}, 코를 골아요!'],
  freeze: ['{A}, 꽁꽁 얼었어요!'],
  giant: ['{A이} 거인이 됐어요!', '{A}, 자꾸 커져요!'],
  tiny: ['{A이} 콩알만 해졌어요!', '{A}, 너무 작아졌어요!'],
  reverse: ['{A}, 반대로 뛰어요!'],
  float: ['{A이} 떠올랐어요!'],
  dizzy: ['{A}, 눈이 핑핑 돌아요!'],
  dance: ['{A}, 춤을 춰요!', '{A}, 갑자기 춤춰요!'],
  ghost: ['{A}, 투명해졌어요!'],
  turtle: ['{A}, 느려졌어요!'],
  stuck: ['{A}, 발이 붙었어요!'],
  rush: ['{A}, 폭주해요!', '{A}, 엄청 빨라졌어요!'],
  up: ['{A}, 하늘로 날아가요!'],
  fore: ['{A}, 앞으로 날아가요!'],
  back: ['{A}, 뒤로 튕겨 나가요!'],
  flat: ['{A}, 납작해졌어요!'],
  spin: ['{A}, 데굴데굴 굴러가요!'],
  shock: ['{A}, 찌릿찌릿해요!'],
  swap: ['{A}, 자리가 바뀌었어요!'],
  last: ['{A}, 맨 뒤로 갔어요!'],
  first: ['{A}, 맨 앞으로 갔어요!'],
};

// ---------------------------------------------------------------- 혼자 겪는 일

export type Skit = {
  text: string;
  effect: Effect;
  /** 첫 효과가 끝나면 이어지는 일 */
  after?: Effect;
  /** 바로 뒤에서 따라오던 사람들이 겪는 일 */
  near?: Effect;
  /** 머리 위에 뜨는 물건 */
  icon?: string;
  /** 나올 확률. 1 이 보통, 작을수록 드물다 */
  odds?: number;
};

export const SKITS: Skit[] = [
  { text: '{A}, 자기 신발끈을 밟았어요!', effect: 'spin' },
  { text: '{A}, 방귀로 가속합니다!', effect: 'rush', near: 'flat' },
  { text: '{A}, 화장실이 급합니다!', effect: 'rush' },
  { text: '{A이} 셀카를 찍어요!', effect: 'stuck' },
  { text: '{A}, 택배 상자에서 튕겨 나가요!', effect: 'fore', icon: '택배 상자' },
  { text: '{A}, 고양이를 쓰다듬어요!', effect: 'stuck', after: 'dance', icon: '고양이' },
  { text: '{A}, 고양이에게 간택당했습니다!', effect: 'turtle', icon: '고양이' },
  { text: '{A이} 재채기로 날아가요!', effect: 'fore', near: 'back' },
  { text: '{A이} 하품을 옮겼습니다!', effect: 'sleep', near: 'sleep' },
  { text: '{A}, 웃음이 터졌어요!', effect: 'dance', near: 'dance' },
  { text: '{A}, 바지가 흘러내렸습니다!', effect: 'stuck', near: 'spin' },
  { text: '{A}, 아재 개그로 주변을 얼렸어요!', effect: 'rush', near: 'freeze' },
  { text: '{A}, 노래로 뒷사람을 쓰러뜨립니다!', effect: 'dance', near: 'flat' },
  { text: '{A}, 왜 뛰는지 잊었어요!', effect: 'stuck', after: 'reverse' },
  { text: '{A}, 지름길을 찾았습니다!', effect: 'first', odds: 0.25 },
  { text: '{A}, 지름길이 아니었어요!', effect: 'last', odds: 0.4 },
  { text: '{A이} 길을 물어봐요!', effect: 'stuck' },
  { text: '{A}, 운동화에 로켓이 달렸어요!', effect: 'rush', after: 'up', icon: '로켓' },
  { text: '{A}, 안전띠를 안 맸습니다!', effect: 'up' },
  { text: '{A}, 과속 카메라에 찍혔어요!', effect: 'turtle' },
  { text: '{A이} 벌써 만세를 부릅니다!', effect: 'dance' },
  { text: '{A}, 벌써 우승 소감을 말해요!', effect: 'stuck', near: 'rush' },
  { text: '{A}, 이제야 준비 운동을 합니다!', effect: 'stuck', after: 'giant' },
  { text: '{A이} 숨겨 둔 근육을 꺼냈어요!', effect: 'giant' },
  { text: '{A}, 다이어트에 성공했습니다!', effect: 'tiny' },
  { text: '{A}, 세탁기에 돌려 줄었어요!', effect: 'tiny', icon: '세탁기' },
  { text: '{A}, 비누를 밟았습니다!', effect: 'freeze' },
  { text: '{A}, 껌을 밟았어요!', effect: 'stuck', after: 'back' },
  { text: '{A}, 다시마를 밟았습니다!', effect: 'freeze', after: 'spin' },
  { text: '{A이} 텔레파시로 자리를 바꿔요!', effect: 'swap' },
  { text: '{A}, 전부 꿈이었습니다!', effect: 'sleep', after: 'rush' },
  { text: '{A}, 유체 이탈을 했어요!', effect: 'ghost', icon: '유령' },
  { text: '{A}, 영혼이 먼저 갑니다!', effect: 'ghost', after: 'sleep', icon: '유령' },
  { text: '오리가 {A을} 따라와요!', effect: 'turtle', near: 'dizzy', icon: '오리' },
  { text: '{A}, 삶은 달걀에 목이 메요!', effect: 'stuck', after: 'up', icon: '삶은 달걀' },
  { text: '{A}, 떡볶이가 매워서 불을 뿜습니다!', effect: 'rush', near: 'shock', icon: '떡볶이' },
  { text: '{A이} 냉장고에 들어가요!', effect: 'freeze', icon: '냉장고' },
  { text: '{A이} 우산으로 날아갑니다!', effect: 'float', icon: '우산' },
  { text: '{A이} 선풍기를 달았어요!', effect: 'rush', near: 'back', icon: '선풍기' },
  { text: '{A이} 볼링공이 됐습니다!', effect: 'spin', near: 'up', icon: '볼링공' },
  { text: '{A이} 명상을 시작해요!', effect: 'stuck', after: 'ghost' },
  { text: '{A}, 사실 쌍둥이였습니다!', effect: 'swap', odds: 0.4 },
  { text: '미래의 {A이} {A을} 밀었어요!', effect: 'fore', after: 'rush', odds: 0.2 },
  { text: '{A이} 전설의 샌들을 신었습니다!', effect: 'rush', after: 'rush', near: 'up', odds: 0.12 },
  { text: '{A}, 대본을 잃어버렸어요!', effect: 'dizzy', after: 'first', odds: 0.08 },
  { text: '{A}, 주인공 버프를 받았습니다!', effect: 'giant', after: 'rush', near: 'flat', odds: 0.08 },
  { text: '{A이} 화면 밖으로 나갔어요!', effect: 'last', after: 'rush', odds: 0.15 },
  { text: '{A이} 퇴화했습니다!', effect: 'tiny', after: 'reverse', odds: 0.3 },
];

// ---------------------------------------------------------------- 판 전체가 겪는 일

export type Screen =
  | 'dark'
  | 'flip'
  | 'tilt'
  | 'mono'
  | 'invert'
  | 'snow'
  | 'rain'
  | 'fog'
  | 'disco'
  | 'pixel'
  | 'credits'
  | 'ad'
  | 'lag'
  | 'space';
export type World = {
  text: string;
  time: number;
  /** 누구에게. front·back 은 앞 절반·뒤 절반, one 은 아무나 한 사람, rest 는 그 사람만 빼고 */
  who?: 'all' | 'front' | 'back' | 'odd' | 'even' | 'blank' | 'rest';
  effect?: Effect;
  /** 화면이 먼저 바뀌고 이만큼 뒤에 사람들이 겪는다 */
  wait?: number;
  screen?: Screen;
  /** 뒤에서 미는 바람. 음수는 맞바람 */
  wind?: number;
  gravity?: number;
  trick?: 'mirror' | 'shuffle' | 'ends' | 'hole' | 'redlight' | 'away' | 'near' | 'king' | 'only' | 'slip';
  odds?: number;
  /** 날씨와 땅처럼 환경이 벌이는 일. 중반에 나오고, 나머지는 후반에 나온다 */
  land?: boolean;
};

export const WORLDS: World[] = [
  {
    text: '중력이 사라졌습니다!',
    land: true,
    time: 3.4,
    who: 'all',
    effect: 'up',
    gravity: 0.35,
    screen: 'space',
  },
  { text: '태풍이 등을 밉니다!', land: true, time: 3, wind: 60, odds: 0.4 },
  { text: '맞바람이 붑니다!', land: true, time: 2.6, wind: -62, odds: 0.4 },
  { text: '길이 얼었습니다!', land: true, time: 3, trick: 'slip', screen: 'snow' },
  { text: '지진입니다!', land: true, time: 1.2, who: 'all', effect: 'up' },
  { text: '정전입니다!', land: true, time: 3, screen: 'dark', odds: 0.3 },
  { text: '카메라가 뒤집혔습니다!', time: 2.6, screen: 'flip', odds: 0.3 },
  { text: '옛날 영화가 됐습니다!', time: 3.4, screen: 'mono', odds: 0.3 },
  { text: '화면 색이 뒤집혔습니다!', time: 2.4, screen: 'invert', odds: 0.3 },
  { text: '눈보라가 몰아칩니다!', land: true, time: 4, screen: 'snow', wind: -30 },
  { text: '소나기예요! 미끄럽습니다!', land: true, time: 4, screen: 'rain', trick: 'slip' },
  { text: '안개 때문에 안 보입니다!', land: true, time: 3, screen: 'fog', odds: 0.3 },
  { text: '다 같이 춤을 춥니다!', time: 2, who: 'all', effect: 'dance', screen: 'disco' },
  { text: '화질이 나빠졌습니다!', time: 2.6, screen: 'pixel', odds: 0.3 },
  { text: '오늘 경주 끝! …아니래요!', time: 3.2, screen: 'credits', odds: 0.3 },
  { text: '모두 거인이 됐습니다!', time: 4, who: 'all', effect: 'giant', odds: 0.5 },
  { text: '모두 콩알만 해졌습니다!', time: 4, who: 'all', effect: 'tiny', odds: 0.5 },
  { text: '모두 잠들었습니다!', time: 1.6, who: 'all', effect: 'sleep' },
  { text: '시간이 되감겨요!', time: 1.3, who: 'all', effect: 'reverse', screen: 'mono' },
  { text: '모두 떠오릅니다!', time: 2.8, who: 'all', effect: 'float', odds: 0.6 },
  { text: '모두 유령이 됐습니다!', time: 3, who: 'all', effect: 'ghost', odds: 0.5 },
  { text: '모두 어지럽습니다!', time: 2.6, who: 'all', effect: 'dizzy' },
  { text: '모두 느려졌습니다!', time: 2.4, who: 'all', effect: 'turtle', odds: 0.4 },
  { text: '모두 폭주합니다!', time: 2.4, who: 'all', effect: 'rush' },
  { text: '길이 기울었습니다!', land: true, time: 2.7, wait: 0.55, who: 'all', effect: 'spin', screen: 'tilt' },
  { text: '모두 납작해졌습니다!', time: 1.2, who: 'all', effect: 'flat' },
  { text: '앞 절반이 잠들었습니다!', time: 1.6, who: 'front', effect: 'sleep' },
  { text: '앞 절반이 반대로 뜁니다!', time: 1.3, who: 'front', effect: 'reverse', odds: 1 },
  { text: '뒤 절반이 폭주합니다!', time: 2.4, who: 'back', effect: 'rush' },
  { text: '뒤 절반이 날아옵니다!', time: 1.5, who: 'back', effect: 'fore', odds: 1 },
  { text: '홀수 번호가 춤을 춥니다!', time: 1.8, who: 'odd', effect: 'dance', screen: 'disco', odds: 1 },
  { text: '짝수 번호가 날아오릅니다!', time: 1.5, who: 'even', effect: 'up', odds: 1 },
  { text: '짝수 번호가 작아졌습니다!', time: 4, who: 'even', effect: 'tiny', odds: 0.5 },
  { text: '무궁화 꽃이 피었습니다! 움직이면 벼락입니다!', time: 1.8, trick: 'redlight' },
  { text: '블랙홀입니다!', land: true, time: 2, trick: 'hole', screen: 'space', odds: 0.6 },
  { text: '{A이} 왕이 됐어요! 모두 절합니다!', time: 1.8, who: 'rest', effect: 'stuck', trick: 'king', odds: 0.5 },
  {
    text: '시간이 멈췄어요! {A}만 움직여요!',
    time: 2,
    who: 'rest',
    effect: 'stuck',
    trick: 'only',
    screen: 'mono',
    odds: 0.4,
  },
  { text: '1위와 꼴찌가 바뀌었습니다!', time: 1, trick: 'ends', odds: 1 },
  { text: '결승선이 도망갑니다!', time: 2.5, trick: 'away', odds: 0.35 },
  { text: '결승선이 다가옵니다!', time: 2.5, trick: 'near', odds: 0.35 },
  {
    text: '광고 보고 올게요!',
    time: 2.2,
    who: 'all',
    effect: 'stuck',
    screen: 'ad',
    odds: 0.4,
  },
  { text: '인터넷이 끊겼습니다!', time: 1.8, who: 'all', effect: 'stuck', screen: 'lag', odds: 0.5 },
  { text: '순위가 통째로 뒤집혔습니다!', time: 1.2, trick: 'mirror', screen: 'invert', odds: 0.5 },
  { text: '순위가 전부 섞였습니다!', time: 1.2, trick: 'shuffle', odds: 0.5 },
  { text: '중계석이 졸았습니다!', time: 2, trick: 'shuffle', screen: 'dark', odds: 0.3 },
  {
    text: '여기는 달입니다!',
    time: 6,
    who: 'all',
    effect: 'up',
    gravity: 0.22,
    screen: 'space',
    odds: 0.05,
  },
  {
    text: '세상이 다시 시작됐습니다!',
    time: 2.4,
    who: 'all',
    effect: 'up',
    screen: 'invert',
    trick: 'shuffle',
    odds: 0.03,
  },
  {
    text: '{A}의 꿈속이에요! {A}만 뜁니다!',
    time: 3,
    who: 'rest',
    effect: 'sleep',
    trick: 'only',
    screen: 'fog',
    odds: 0.05,
  },
];

// ---------------------------------------------------------------- 뽑기

export type Scene =
  | { id: string; kind: 'thing'; way: Way; thing: string; effect: Effect }
  | { id: string; kind: 'skit'; skit: Skit }
  | { id: string; kind: 'world'; world: World };

const WAY_LIST = Object.keys(WAYS) as Way[];

export const SCENES = {
  thing: WAY_LIST.reduce((sum, way) => sum + WAYS[way].effects.length * (way === 'eat' ? FOODS : THINGS).length, 0),
  skit: SKITS.length,
  world: WORLDS.length,
};

// 최근에 나온 것은 한동안 안 나온다. 판이 바뀌어도 이어진다.
// shortcut: 앱을 껐다 켜면 잊는다. 그래도 겹친다는 말이 나오면 localStorage 에 남긴다.
const recent = { thing: [] as string[], skit: [] as string[], world: [] as string[] };

function draw(): Scene {
  const roll = Math.random();
  if (roll < 0.18) {
    const skit = weighted(SKITS);
    return { id: `skit:${SKITS.indexOf(skit)}`, kind: 'skit', skit };
  }
  if (roll < 0.32) {
    const world = weighted(WORLDS);
    return { id: `world:${WORLDS.indexOf(world)}`, kind: 'world', world };
  }
  const way = pick(WAY_LIST);
  const thing = pick(way === 'eat' ? FOODS : THINGS);
  const effect = pick(WAYS[way].effects);
  return { id: `${way}:${thing}:${effect}`, kind: 'thing', way, thing, effect };
}

function weighted<T extends { odds?: number }>(list: T[]) {
  let roll = Math.random() * list.reduce((sum, item) => sum + (item.odds ?? 1), 0);
  return list.find((item) => (roll -= item.odds ?? 1) <= 0) ?? list[0];
}

/** 초반은 몸으로 부딪치는 일, 중반은 환경, 후반은 어이없는 일. 격투 레이싱이 된 뒤로 경주에서는 중반 것만 뽑는다. */
export type Act = 1 | 2 | 3;

const PLAIN: Effect[] = ['stuck', 'rush', 'spin', 'reverse', 'sleep', 'dance', 'turtle', 'dizzy'];
const FORCE: Effect[] = ['up', 'fore', 'back', 'flat', 'spin', 'dizzy', 'freeze', 'shock', 'rush'];
/** 물건에 맞았을 때 있을 법한 일 */
const BLOWS: Effect[] = ['up', 'fore', 'back', 'flat', 'spin', 'dizzy'];
const NATURE: Way[] = ['fall', 'rain', 'dash', 'herd', 'oncoming', 'cross', 'block'];

export function actOf(scene: Scene): Act {
  if (scene.kind === 'world') return scene.world.land ? 2 : 3;
  if (scene.kind === 'thing') return NATURE.includes(scene.way) && FORCE.includes(scene.effect) ? 2 : 3;
  const { effect, after, near } = scene.skit;
  return [effect, after ?? effect, near ?? effect].every((one) => PLAIN.includes(one)) ? 1 : 3;
}

export function drawScene(act: Act): Scene {
  let scene = draw();
  for (let i = 0; i < 400 && (actOf(scene) !== act || (i < 200 && recent[scene.kind].includes(scene.id))); i++)
    scene = draw();
  return scene;
}

/** 누가 누구에게 물건을 던지는 일. 맞은 까닭이 보이도록 얻어맞는 효과만 고른다. */
export function drawHurl(): Scene {
  const one = (): Scene => {
    const thing = pick(THINGS);
    const effect = pick(WAYS.throw.effects.filter((kind) => BLOWS.includes(kind)));
    return { id: `throw:${thing}:${effect}`, kind: 'thing', way: 'throw', thing, effect };
  };
  let scene = one();
  // 다 나온 뒤에는 되풀이한다.
  for (let i = 0; i < 50 && recent.thing.includes(scene.id); i++) scene = one();
  return scene;
}

export function remember(scene: Scene) {
  const list = recent[scene.kind];
  list.push(scene.id);
  if (list.length > SCENES[scene.kind] / 3) list.shift();
}
