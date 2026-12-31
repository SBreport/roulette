import type { RaceEvent, RaceSim, Runner } from './race';
import { EFFECTS, type Effect } from './raceWild';
import { josa } from './view';

// 경주 중계. 한 사건에 한 줄만 짧게 말한다. 몸싸움·필살기처럼 보면 아는 일은 말하지 않는다. 화면에는 바로 앞의 말이 흐리게 위에 남는다.
// level 0 은 한가할 때만 하는 말, 3 은 가장 급한 말이다.
export type Line = { text: string; level: 0 | 1 | 2 | 3 };

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const i = (top: Runner) => josa(top.name, '이', '가');
const eul = (top: Runner) => josa(top.name, '을', '를');

// 사건 목록의 {A이} {T을} 같은 자리를 이름으로 채운다.
function fill(text: string, words: Record<string, string>) {
  return text.replace(/\{([ABT])([이을은로의]|에게)?\}/g, (_, who: string, tail?: string) => {
    const word = words[who] ?? '';
    if (tail === '이') return josa(word, '이', '가');
    if (tail === '을') return josa(word, '을', '를');
    if (tail === '은') return josa(word, '은', '는');
    // ㄹ 받침 뒤에는 '으로'가 아니라 '로'가 온다.
    if (tail === '로')
      return (word.charCodeAt(word.length - 1) - 0xac00) % 28 === 8 ? `${word}로` : josa(word, '으로', '로');
    return word + (tail ?? '');
  });
}

export function talk(event: RaceEvent, prize: (rank: number) => boolean): Line | null {
  const say = (level: Line['level'], ...lines: string[]): Line => ({ text: pick(lines), level });
  switch (event.type) {
    case 'count':
      return null; // 화면 한가운데의 3, 2, 1, START 가 대신한다.
    case 'say':
      return say(
        event.level,
        fill(event.text, { A: event.top?.name ?? '', B: event.by?.name ?? '', T: event.thing ?? '' })
      );
    case 'bog':
      return say(2, fill('1위 {A의} 발밑이 늪이 됐습니다!', { A: event.top.name }));
    case 'mines':
      return say(1, '길에 지뢰가 깔렸습니다!');
    case 'hill':
      return say(1, '언덕이 솟았습니다!');
    case 'rough':
      return say(1, `${event.top.name}, 앞에 언덕입니다!`, `${event.top.name}, 언덕에서 느려져요!`);
    case 'tunnel':
      if (event.step === 'dark') return null; // 웃음소리만 들린다
      return event.step === 'come'
        ? say(2, '다 같이 터널로 들어갑니다!')
        : say(3, '우르르 뛰쳐나옵니다!', '방금 누가 웃었어요?');
    case 'cloud':
      return say(1, `${event.top.name} 머리 위에 먹구름이 떴어요!`);
    case 'call':
      return event.kind === 'dino'
        ? say(2, `${i(event.top)} 공룡을 불렀습니다!`)
        : say(2, `${event.top.name} 뒤에서 기차가 옵니다!`);
    case 'planet':
      return say(2, '행성이 떨어집니다!');
    case 'scene': {
      const { scene } = event;
      const words = { A: event.top?.name ?? '', B: event.by?.name ?? '' };
      // 물건은 날아오는 것이 보인다. 맞은 뒤에 한 번만 말한다.
      if (scene.kind === 'thing') return null;
      return say(2, fill(scene.kind === 'skit' ? scene.skit.text : scene.world.text, words));
    }
    case 'stretch':
      return say(3, '100미터 남았습니다!');
    case 'half':
      if (event.by) return say(2, `50미터! ${event.top.name}, ${event.by.name} 붙었습니다!`);
      return say(2, `50미터! ${i(event.top)} 앞서고 있어요!`);
    case 'lead':
      if (event.level === 3) return say(3, `역전! ${i(event.top)} ${eul(event.prev)} 제칩니다!`);
      // 경주니까, 조용할 때는 1위가 바뀐 것부터 말한다.
      return event.level === 2 ? say(1, `${i(event.top)} 1위로 올라섰어요!`) : null;
    case 'out':
      if (prize(event.rank)) return say(3, `${event.top.name}, ${event.rank}위! 당첨입니다!`);
      return null;
    default:
      return null;
  }
}

/** 사건 뒤에 따라오는 결과. 같은 일을 여럿이 당하면 한 줄로 묶는다. */
export type Note = { key: string; event: RaceEvent; tops: Runner[] };

/** 결과라면 묶을 때 쓰는 이름표를, 새로 벌어진 일이라면 null 을 돌려준다. */
export function noteKey(event: RaceEvent, sim: RaceSim): string | null {
  switch (event.type) {
    case 'note':
      return `note|${event.text}|${event.by?.name ?? ''}`;
    case 'struck':
      return `struck|${event.effect}|${event.thing}|${event.cause ?? event.top.id}`;
    case 'trip':
      return sim.time < 4 ? null : 'trip';
    case 'stomp':
    case 'crash':
    case 'blast':
    case 'impact':
      return event.type;
    case 'zap':
    case 'charged':
    case 'mount':
    case 'board':
    case 'thrown':
    case 'bonk':
    case 'steal':
      return `${event.type}|${event.top.id}`;
    default:
      return null;
  }
}

// 무엇 때문에 그렇게 됐는지. 결과만 말하면 보는 사람은 영문을 모른다.
function because(event: RaceEvent & { type: 'struck' }) {
  const { cause, thing } = event;
  if (cause === 'giant') return '거인에게 밟힌 ';
  if (cause === 'near') return '옆에 있던 ';
  if (cause === 'slip') return '미끄러진 ';
  if (cause === 'moved') return '몰래 움직인 ';
  if (!thing) return '';
  if (cause === 'fall' || cause === 'rain' || cause === 'throw') return `${thing}에 맞은 `;
  return cause === 'block' ? `${thing}에 부딪힌 ` : `${thing}에 치인 `;
}

export function tell({ event, tops }: Note): Line {
  const first = tops.find((top) => !top.dummy) ?? tops[0];
  const name = first ? first.name + (tops.length > 1 ? ` 외 ${tops.length - 1}명` : '') : '';
  const say = (level: Line['level'], text: string, more: Record<string, string> = {}): Line => ({
    text: fill(text, { A: name, ...more }),
    level,
  });
  switch (event.type) {
    case 'note':
      return say(event.minor ? 0 : 2, event.text, { B: event.by?.name ?? '' });
    case 'struck':
      return say(event.thing ? 2 : 0, EFFECTS[event.effect][0], { A: because(event) + name });
    case 'trip':
      return say(1, '{A}, 언덕에서 굴러요!');
    case 'stomp':
      return say(1, '{A}, 공룡에 밟혔어요!');
    case 'crash':
      return say(1, '{A}, 기차에 치였어요!');
    case 'blast':
      return first ? say(2, '{A}, 지뢰를 밟았어요!') : say(2, '블랙홀이 모두 뱉어 냈어요!');
    case 'impact':
      return first ? say(2, '{A}, 행성에 맞았어요!') : say(2, '행성이 빗나갔어요!');
    case 'zap':
      return say(1, '{A}, 벼락을 맞았어요!');
    case 'charged':
      return say(2, '{A}, 벼락 맞고 빨라졌어요!');
    case 'mount':
      return say(2, event.kind === 'dino' ? '{A}, 공룡에 올라탔어요!' : '{A}, 기차 지붕에 탔어요!');
    case 'thrown':
      return say(1, '{A}, 기차에서 뛰어내려요!');
    case 'bonk':
      return say(1, '날아가던 {B이} {A} 위로 떨어졌어요!', { B: event.by.name });
    case 'steal':
      return say(3, '{A이} {B}의 공룡을 뺏었습니다!', { B: event.by.name });
    case 'board': {
      if (event.thing === '젓가락') return say(2, '{A을} 휙 던졌어요!');
      const lines =
        event.way === 'ride'
          ? { rush: '{A}, {T을} 타고 달려요!', turtle: '{A}, {T을} 탔는데 너무 느려요!' }
          : { fore: '{T이} {A을} 앞으로 실어 날라요!', back: '{T이} {A을} 뒤로 끌고 가요!' };
      const rest = event.way === 'ride' ? '{A}, {T을} 타고 비틀거려요!' : '{T이} {A을} 들어 올려요!';
      return say(2, (lines as Partial<Record<Effect, string>>)[event.effect] ?? rest, { T: event.thing });
    }
    default:
      return say(0, '');
  }
}

/** 조용할 때 하는 말 */
export function chatter(sim: RaceSim): Line | null {
  const list = sim.order.slice(sim.finished);
  if (list.length < 2 || sim.done || (sim.stretch && sim.left < 150)) return null;
  const [first, second] = list;
  const last = list[list.length - 1];
  const gap = first.x - second.x;
  if (sim.stretch) {
    if (gap < 40) return { text: `${first.name}, ${second.name}! 거의 붙었습니다!`, level: 0 };
    return { text: `${i(first)} 앞서고 있어요!`, level: 0 };
  }
  // 뒤에서 달리는 까닭을 알려 두면 마지막 직선이 기다려진다.
  const saver = list.find((top, at) => at > list.length / 2 && top.style === 'close');
  const near = list.find((top) => top.draft > 0.8 && !top.dummy);
  const lines = [
    ...(near ? [`${near.name}, 앞사람 뒤에서 슬립스트림!`] : []),
    ...(saver ? [`${saver.name}, 뒤에서 힘을 아껴요!`] : []),
    ...(first.style === 'front' ? [`${i(first)} 앞에서 이끌어요!`] : []),
    gap < 25
      ? `${first.name}, ${second.name} 나란히 달립니다!`
      : `1위 ${first.name}, 2위 ${second.name}${list[2] ? `, 3위 ${list[2].name}` : ''}!`,
    `꼴찌는 ${last.name}!`,
  ];
  return { text: pick(lines), level: 0 };
}
