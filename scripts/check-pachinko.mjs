// 구슬 받기 규칙 검사: node scripts/check-pachinko.mjs [판수] [still]   still 을 붙이면 고정 모드
// 반드시 끝나는지, 순위가 빠짐없는지, 공개한 수가 받은 수와 같은지, 동점이 갈리는지, 자리에 따라 유불리가 없는지, 얼마나 걸리는지 본다.
import assert from 'node:assert';
import { registerHooks } from 'node:module';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

// 소스는 확장자 없이 서로를 부르므로 node 에서만 .ts 를 붙여 준다.
registerHooks({ resolve: (path, context, next) => next(/^\.\/\w+$/.test(path) ? `${path}.ts` : path, context) });
const { PachinkoSim, PITCH, GOLD_WORTH, scoreOf } = await import('../src/battle/pachinko.ts');

const DT = 1 / 60;
const STILL = process.argv[3] === 'still';
// 화면마다 못판 모양이 다르다: 넓은 PC, 폰, 눕힌 폰
const SHAPES = [
  [1.5, () => 350],
  [1, (width) => Math.min(1100, Math.max(390, width * 1.47))],
  [1.5, () => 230],
];

function play(total, dummies, above, last, shape) {
  const sim = new PachinkoSim(
    Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    dummies,
    STILL
  );
  const n = total + dummies;
  assert.deepEqual(sim.tops.map((top) => top.slot).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
  const least = Math.max(5, n) * PITCH;
  sim.fit(least * SHAPES[shape][0], SHAPES[shape][1](least));
  sim.events.length = 0;
  const seat = new Map(sim.tops.map((top) => [top, top.slot])); // 시작 자리. 끝에 줄 설 때 slot 이 바뀐다
  let missed = 0;
  let close = 0;
  let looks = 0;

  const people = sim.tops.filter((top) => !top.dummy);
  const goldCount = Math.min(4, Math.max(1, Math.round(n / 5)));
  const ranks = {};
  const gone = new Set();
  const caught = new Map(sim.tops.map((top) => [top, 0]));
  const golds = new Map(sim.tops.map((top) => [top, 0]));
  const extras = new Map(sim.tops.map((top) => [top, 0]));
  const stops = new Set();
  const counts = [];
  const picks = []; // 동점 추가 구슬: 뽑힌 사람이 자리 순, 명단 순으로 어디쯤인지
  let tied = null;
  let hops = 0;
  let seconds = 0;
  let dones = 0;
  let hushes = 0;
  let reveals = 0;
  let step = 0;
  let most = 0;
  sim.start(above, last);
  const drain = () => {
    for (const event of sim.events.splice(0)) {
      if (event.type === 'count') counts.push(event.n);
      if (event.type === 'miss') missed++;
      if (event.type === 'catch') caught.set(event.top, caught.get(event.top) + 1);
      if (event.type === 'hush') {
        hushes++;
        assert.equal(event.golds, goldCount, '금구슬 수');
      }
      if (event.type === 'jackpot') {
        golds.set(event.top, golds.get(event.top) + 1);
        assert.equal(golds.get(event.top), 1, '한 바구니에 금구슬 둘');
        assert(Math.abs(event.gold.x - event.top.x) < 4, '바구니 가운데가 아니다');
      }
      if (event.type === 'reveal') {
        reveals++;
        assert(sim.tops.every((top) => top.shown === 0), '공개 전에 shown');
        for (const top of sim.tops) assert.equal(top.count, caught.get(top), '받은 수와 count 가 다르다');
      }
      if (event.type === 'tally') {
        assert.equal(event.step, ++step, 'tally 가 이어지지 않는다');
        for (const top of sim.tops) assert.equal(top.shown, Math.min(step, top.count), 'tally 뒤 shown');
      }
      if (event.type === 'stop') {
        assert(!stops.has(event.top), 'stop 두 번');
        assert.equal(step, event.top.count, 'stop 이 count 에서 나오지 않았다');
        stops.add(event.top);
      }
      if (event.type === 'bonus') assert.equal(event.top.shown, scoreOf(event.top), 'bonus 뒤 shown');
      if (event.type === 'tie') {
        assert(tied === null && event.tops.length > 1, '동점 알림이 이상하다');
        assert(event.tops.every((top) => !top.dummy && scoreOf(top) === scoreOf(event.tops[0])), '동점이 아니다');
        tied = event.tops;
        hops = 0;
      }
      if (event.type === 'hop') {
        assert(tied?.includes(event.top), '동점자가 아닌 사람 위에서 튀었다');
        assert.equal(event.step, ++hops, 'hop 이 이어지지 않는다');
      }
      if (event.type === 'extra') {
        assert(hops > 0, '튀지 않고 들어갔다');
        assert(tied?.includes(event.top), '동점자가 아닌 사람에게 추가 구슬');
        for (const key of ['slot', 'id']) {
          const order = [...tied].sort((a, b) => a[key] - b[key]);
          picks.push({ key, x: (order.indexOf(event.top) + 0.5) / order.length - 0.5, v: (1 - 1 / order.length ** 2) / 12 });
        }
        extras.set(event.top, extras.get(event.top) + 1);
        tied = null;
      }
      if (event.type === 'done') dones++;
      if (event.type !== 'out') continue;
      assert(!gone.has(event.top), '한 사람이 두 번 out');
      gone.add(event.top);
      if (event.top.dummy) assert.equal(event.rank, 0);
      else {
        assert.equal(event.rank, Object.keys(ranks).length + 1, '1위부터 차례가 아니다');
        ranks[event.rank] = seat.get(event.top);
      }
    }
  };
  do {
    drain();
    if (sim.done) break;
    sim.step(DT);
    seconds += DT;
    assert(seconds < 300, `끝나지 않음: ${total}명/꽝 ${dummies}/${above}~${last}`);
    most = Math.max(most, sim.balls.filter((ball) => ball.state !== 'miss').length);
    if (most > 300) assert.fail('구슬이 300 을 넘었다');
    for (const ball of sim.balls) {
      if (!Number.isFinite(ball.x + ball.y + ball.vx + ball.vy)) assert.fail('NaN 구슬');
      if (!(ball.x >= -1e-6 && ball.x <= sim.width + 1e-6 && ball.y >= 0 && ball.y <= sim.tall)) assert.fail(`구슬이 밖 ${ball.state}`);
    }
    for (const gold of sim.golds) {
      assert(Number.isFinite(gold.x + gold.y + gold.vx + gold.vy), 'NaN 금구슬');
      assert(gold.x >= -1e-6 && gold.x <= sim.width + 1e-6, '금구슬이 밖');
    }
    for (const top of sim.tops) {
      assert(Number.isFinite(top.x + top.vx + top.hope), 'NaN 바구니');
      if (STILL && sim.phase === 'pour') assert(Math.abs(top.x - (top.slot + 0.5) * sim.pitch) <= sim.pitch / 2, '제 칸 밖');
      assert(top.x >= 0 && top.x <= sim.width, '사람이 밖');
      if (sim.phase === 'reveal') assert(Math.abs(top.x - (top.slot + 0.5) * sim.pitch) < 1e-6, '줄을 안 섰다');
    }
    if (sim.phase === 'pour') {
      const xs = sim.tops.map((top) => top.x).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] < 9) close++;
      looks += xs.length;
    }
    if (sim.extra) assert(sim.extra.t >= 0 && sim.extra.t <= 1);
    drain();
  } while (!sim.done);
  for (let i = 0; i < 300; i++) sim.step(DT); // 끝난 뒤에 더 불러도 조용해야 한다
  assert.equal(sim.events.filter((e) => e.type !== 'ting').length, 0);
  assert.equal(dones, 1);
  assert(sim.tops.every((top) => top.state === 'out' && gone.has(top)), 'out 이 빠졌다');
  assert.equal(Object.keys(ranks).length, total, '순위가 빠졌다');
  const played = total > 1;
  assert.equal(hushes, played ? 1 : 0);
  assert.equal(reveals, played ? 1 : 0);
  if (played) {
    assert.deepEqual(counts, [3, 2, 1, 0]);
    assert.equal(stops.size, n, 'stop 이 빠졌다');
    assert.equal(step, Math.max(...[...caught.values()]), 'tally 가 덜 갔다');
    assert.equal([...golds.values()].reduce((a, b) => a + b), goldCount, '금구슬이 다 안 들어갔다');
    for (const top of sim.tops) {
      assert.equal(top.count, caught.get(top) + extras.get(top), 'count');
      assert.equal(top.gold, golds.get(top), 'gold');
      assert.equal(top.shown, scoreOf(top), 'shown');
      assert.equal(scoreOf(top), caught.get(top) + extras.get(top) + golds.get(top) * GOLD_WORTH, '합계');
    }
    const scores = people.map(scoreOf).sort((a, b) => b - a);
    people.forEach((top) => assert.equal(scoreOf(top), scores[Object.values(ranks).indexOf(seat.get(top))], '순위가 합계 순이 아니다'));
    for (const cut of [above, last])
      if (cut > 0 && cut < total) assert(scores[cut - 1] > scores[cut], '경계 동점이 남았다');
  }
  const first = people.find((top) => seat.get(top) === ranks[1]);
  return {
    seconds,
    ranks,
    most,
    picks,
    missed,
    close: close / Math.max(1, looks),
    caught: [...sim.tops].sort((a, b) => seat.get(a) - seat.get(b)).map((top) => caught.get(top)),
    tie: picks.length > 0,
    bare: first ? first.gold === 0 : false,
  };
}

/** 명단 몇 번째 사람이 target 위를 했는지 */
function playOrder(above, last, target) {
  const sim = new PachinkoSim(
    Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    0,
    STILL
  );
  let who = -1;
  sim.start(above, last);
  for (let i = 0; !sim.done; i++) {
    assert(i < 20000);
    sim.step(DT);
    for (const e of sim.events.splice(0)) if (e.type === 'out' && e.rank === target) who = e.top.id;
  }
  assert(who >= 0);
  return who;
}

const chiOf = (hits) => {
  const expected = hits.reduce((a, b) => a + b) / hits.length;
  return hits.reduce((acc, hit) => acc + (hit - expected) ** 2 / expected, 0);
};

// 작업 프로세스는 받은 경우를 돌려 결과만 돌려준다.
if (!isMainThread) {
  parentPort.on('message', ({ at, args, count, order }) => {
    parentPort.postMessage({ at, order, runs: Array.from({ length: count }, () => (order ? playOrder(...args) : play(...args, Math.floor(Math.random() * SHAPES.length)))) });
  });
} else {
  await main();
}

async function main() {
  const games = Number(process.argv[2] ?? 300);
  // [사람, 꽝, above, last, 이름, 공평 검사 판수 배수]
  const CASES = [
    [0, 0, 0, 0, '0명'],
    [1, 0, 0, 1, '1명'],
    [2, 0, 0, 1, '2명'],
    [3, 0, 0, 1, '3명 1등'],
    [7, 0, 0, 1, '7명 1등'],
    [10, 0, 0, 1, '10명 1등', 10],
    [10, 0, 9, 10, '10명 뒤에서 1명', 10],
    [10, 0, 7, 10, '10명 뒤에서 3명'],
    [10, 0, 0, 10, '10명 전원 순위'],
    [15, 0, 0, 1, '15명 1등'],
    [15, 0, 14, 15, '15명 뒤에서 1명'],
    [15, 0, 0, 3, '15명 앞에서 3명'],
    [20, 0, 0, 1, '20명 1등'],
    [20, 0, 19, 20, '20명 뒤에서 1명'],
    [40, 0, 0, 1, '40명 1등'],
    [10, 4, 0, 1, '10명+꽝4 1등'],
    [10, 4, 7, 10, '10명+꽝4 뒤에서 3명'],
    [3, 17, 0, 1, '3명+꽝17 1등'],
    [1, 5, 0, 1, '1명+꽝5'],
    [2, 3, 1, 2, '2명+꽝3 뒤에서 1명'],
  ];
  const pct = (list, p) => list[Math.floor((list.length - 1) * p)];
  const CHUNK = 25;
  const results = CASES.map(() => []);
  const sizes = CASES.map((c) => games * (c[5] ?? 1));
  const jobs = CASES.flatMap(([total, dummies, above, last], at) =>
    Array.from({ length: Math.ceil(sizes[at] / CHUNK) }, (_, i) => ({
      at,
      args: [total, dummies, above, last],
      count: Math.min(CHUNK, sizes[at] - i * CHUNK),
    }))
  );
  // 명단 순번별: 자리와 따로, 이름 순서로 당첨이 고른지
  const ORDERS = [
    [0, 1, 1, '1등'],
    [9, 10, 10, '뒤에서 1명'],
  ];
  const orderRuns = ORDERS.map(() => []);
  for (const [at, [above, last, target]] of ORDERS.entries())
    for (let i = 0; i < Math.ceil((games * 10) / CHUNK); i++)
      jobs.push({ at, args: [above, last, target], count: CHUNK, order: true });
  await Promise.all(
    Array.from(
      { length: Math.min(availableParallelism(), jobs.length) },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
          const next = () => {
            const job = jobs.shift();
            if (job) worker.postMessage(job);
            else worker.terminate().then(resolve);
          };
          worker.on('error', reject);
          worker.on('message', ({ at, order, runs }) => {
            (order ? orderRuns : results)[at].push(...runs);
            next();
          });
          next();
        })
    )
  );

  // 사람이 없거나 적어도, 프레임이 길어도 끝난다.
  for (const total of [0, 1, 2, 10]) {
    const sim = new PachinkoSim(Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })), 0, STILL);
    sim.start(0, Math.min(1, total));
    for (let i = 0; !sim.done; i++) {
      assert(i < 1000, '긴 프레임에서 끝나지 않음');
      sim.step(0.25);
    }
    assert.equal(sim.events.filter((e) => e.type === 'done').length, 1);
    assert.equal(sim.events.filter((e) => e.type === 'out').length, total);
  }

  const missed = [];
  const picks = [];
  for (const [at, [total, dummies, above, last, label]] of CASES.entries()) {
    const runs = results[at];
    assert.equal(runs.length, sizes[at]);
    const times = runs.map((run) => run.seconds).sort((a, b) => a - b);
    const share = (key) => ((100 * runs.filter((run) => run[key]).length) / runs.length).toFixed(1);
    const mid = pct(times, 0.5);
    const high = pct(times, 0.9);
    const all = runs.flatMap((run) => run.caught);
    const average = all.reduce((a, b) => a + b, 0) / (all.length || 1);
    const spread = Math.sqrt(all.reduce((a, b) => a + (b - average) ** 2, 0) / (all.length || 1));
    const fallen = runs.reduce((a, run) => a + run.missed, 0);
    const lost = (100 * fallen) / (fallen + all.reduce((a, b) => a + b, 0) || 1);
    const tight = (100 * runs.reduce((a, run) => a + run.close, 0)) / runs.length; // 몸이 반 넘게 겹친 사이
    console.log(
      `${label}: 시간 10%=${pct(times, 0.1).toFixed(1)}s 중간=${mid.toFixed(1)}s 90%=${high.toFixed(1)}s, 한 사람 구슬 ${average.toFixed(1)}±${spread.toFixed(1)}, 놓침 ${lost.toFixed(0)}%, 겹침 ${tight.toFixed(0)}%, 금구슬 없이 1등 ${share('bare')}%, 동점 추가 ${share('tie')}%, 최대 구슬 ${Math.max(...runs.map((r) => r.most))} (${runs.length}판)`
    );
    picks.push(...runs.flatMap((run) => run.picks));
    if (total < 2) continue;
    if (mid < 28 || mid > 42 || high > 45) missed.push(`${label} 시간 ${mid.toFixed(1)}/${high.toFixed(1)}s`);
    if (average < (total + dummies > 20 ? 11 : 14) || average > 24) missed.push(`${label} 한 사람 구슬 ${average.toFixed(1)}`);
    if ((total === 10 || total === 15) && !dummies && above === 0 && last === 1) {
      const bare = Number(share('bare'));
      if (bare < 10 || bare > 40) missed.push(`${label} 금구슬 없이 1등 ${bare}%`);
    }
    if (total !== 10 || dummies) continue;
    // 1등 뽑기는 1등, 뒤에서 1명은 꼴찌가 당첨. 명단 순번과 자리 번호 둘 다 본다.
    const target = above === 9 ? 10 : above === 0 && last === 1 ? 1 : 0;
    if (!target) continue;
    const byNumber = Array(total).fill(0);
    for (const run of runs) byNumber[run.ranks[target]]++;
    const a = chiOf(byNumber);
    console.log(`  시작 자리별 당첨 ${byNumber.join(' ')} (카이제곱 ${a.toFixed(1)}, ${runs.length}판)`);
    if (a >= 27.9) missed.push(`${label} 시작 자리별 당첨 ${a.toFixed(1)}`);
    // 받은 은구슬이 그 판의 평균보다 얼마나 많은지를 자리마다 본다. 이웃 자리는 함께 오르내려 카이제곱을 쓸 수 없다.
    const over = byNumber.map((_, i) => runs.map((r) => r.caught[i] - r.caught.reduce((x, y) => x + y) / total));
    const means = over.map((list) => list.reduce((x, y) => x + y) / list.length);
    const z = over.map((list, i) => means[i] / Math.sqrt(list.reduce((s, v) => s + (v - means[i]) ** 2, 0) / list.length ** 2));
    const worst = Math.max(...z.map(Math.abs));
    console.log(`  시작 자리별 평균과의 차이 ${means.map((m) => m.toFixed(2)).join(' ')} (가장 큰 z ${worst.toFixed(1)}, 4.2 미만이면 고름)`);
    if (worst >= 4.2) missed.push(`${label} 시작 자리별 받은 구슬 z=${worst.toFixed(1)}`);
  }
  for (const [at, [, , , label]] of ORDERS.entries()) {
    const hits = Array(10).fill(0);
    for (const who of orderRuns[at]) hits[who]++;
    const c = chiOf(hits);
    console.log(`명단 순번별 ${label} ${hits.join(' ')} (카이제곱 ${c.toFixed(1)}, ${orderRuns[at].length}판)`);
    if (c >= 27.9) missed.push(`명단 순번별 ${label} ${c.toFixed(1)}`);
  }
  for (const key of ['slot', 'id']) {
    const own = picks.filter((pick) => pick.key === key);
    const z = own.reduce((a, p) => a + p.x, 0) / Math.sqrt(own.reduce((a, p) => a + p.v, 0));
    console.log(`동점 추가 구슬 ${own.length}개, ${key === 'slot' ? '자리' : '명단'} 순 치우침 z=${z.toFixed(2)} (4 미만이면 고름)`);
    if (!(Math.abs(z) < 4)) missed.push(`동점 가르기 치우침 ${key} ${z.toFixed(2)}`);
  }
  assert.deepEqual(missed, [], '기준을 벗어났다');
  console.log('모두 통과');
}
