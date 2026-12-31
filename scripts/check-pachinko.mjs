// 구슬 받기 규칙 검사: node scripts/check-pachinko.mjs [판수]
// 반드시 끝나는지, 순위가 빠짐없는지, 공개한 수가 받은 수와 같은지, 동점이 갈리는지, 자리에 따라 유불리가 없는지, 얼마나 걸리는지 본다.
import assert from 'node:assert';
import { registerHooks } from 'node:module';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

// 소스는 확장자 없이 서로를 부르므로 node 에서만 .ts 를 붙여 준다.
registerHooks({ resolve: (path, context, next) => next(/^\.\/\w+$/.test(path) ? `${path}.ts` : path, context) });
const { PachinkoSim, pegStep, fold, PEG_ROWS, LOW, TOP_W, TOP_H, GOLD_WORTH, scoreOf } = await import('../src/battle/pachinko.ts');

const DT = 1 / 60;

function play(total, dummies, above, last) {
  const sim = new PachinkoSim(
    Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    dummies
  );
  const n = total + dummies;
  // 사다리는 start 전에도 내려온다.
  for (let i = 0; i < 250; i++) sim.step(DT);
  assert.equal(sim.phase, 'ready', '사다리가 안 끝난다');
  assert.deepEqual(sim.ladder.paths.map((path) => path[path.length - 1] + 1), sim.tops.map((top) => top.number));
  for (const [who, path] of sim.ladder.paths.entries()) {
    for (let layer = 0; layer < sim.ladder.layers; layer++) {
      const step = path[layer + 1] - path[layer];
      const at = Math.min(path[layer], path[layer + 1]);
      const rung = sim.ladder.rungs.some((r) => r.layer === layer && r.at === at);
      assert(step === 0 ? true : Math.abs(step) === 1 && rung, `사다리 길이 틀림 ${who}`);
    }
  }
  assert.deepEqual(sim.tops.map((top) => top.number).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1));
  sim.events.length = 0;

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
      if (event.type === 'catch') caught.set(event.top, caught.get(event.top) + 1);
      if (event.type === 'hush') {
        hushes++;
        assert.equal(event.golds, goldCount, '금구슬 수');
      }
      if (event.type === 'jackpot') {
        golds.set(event.top, golds.get(event.top) + 1);
        assert.equal(golds.get(event.top), 1, '한 바구니에 금구슬 둘');
        assert(Math.abs(event.gold.x - event.top.x) < 1e-6, '바구니 가운데가 아니다');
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
      }
      if (event.type === 'extra') {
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
        ranks[event.rank] = event.top.number;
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
      const [w, h] = ball.state === 'top' ? [TOP_W, TOP_H + 5] : [sim.width, LOW];
      if (ball.state !== 'wave' && !(ball.x >= -1e-6 && ball.x <= w + 1e-6 && ball.y <= h)) assert.fail(`구슬이 밖 ${ball.state}`);
    }
    for (const gold of sim.golds) {
      assert(Number.isFinite(gold.x + gold.y + gold.vx + gold.vy), 'NaN 금구슬');
      assert(gold.x >= -1e-6 && gold.x <= sim.width + 1e-6, '금구슬이 밖');
    }
    for (const top of sim.tops) {
      assert(Number.isFinite(top.x + top.vx + top.hope), 'NaN 바구니');
      assert(top.x >= top.slot * sim.pitch && top.x <= (top.slot + 1) * sim.pitch, 'x 가 자기 칸 밖');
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
    people.forEach((top) => assert.equal(scoreOf(top), scores[Object.values(ranks).indexOf(top.number)], '순위가 합계 순이 아니다'));
    for (const cut of [above, last])
      if (cut > 0 && cut < total) assert(scores[cut - 1] > scores[cut], '경계 동점이 남았다');
  }
  const first = people.find((top) => top.number === ranks[1]);
  return {
    seconds,
    ranks,
    most,
    picks,
    caught: [...sim.tops].sort((a, b) => a.number - b.number).map((top) => caught.get(top)),
    tie: picks.length > 0,
    bare: first ? first.gold === 0 : false,
  };
}

/** 사다리가 다 내려오기 전에 시작한 판들에서, 명단 몇 번째 사람이 target 위를 했는지 */
function playOrder(above, last, target) {
  const sim = new PachinkoSim(
    Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    0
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

/** 아래 못만 여러 번: 떨어질 자리가 고르면 거꾸로 올라간 물결의 나올 자리도 고른가 */
function walk() {
  const cells = 40;
  const M = 20;
  const width = 260;
  const d = width / M;
  const hits = Array(cells).fill(0);
  const N = 1_000_000;
  for (let i = 0; i < N; i++) {
    let u = 2 * Math.floor((Math.random() * width) / d) + 1;
    for (let row = 1; row < PEG_ROWS; row++) u = pegStep(u, M);
    const x = fold((u * d) / 2 + (Math.random() - 0.5) * d, width);
    hits[Math.min(cells - 1, Math.floor((x / width) * cells))]++;
  }
  return chiOf(hits);
}

const chiOf = (hits) => {
  const expected = hits.reduce((a, b) => a + b) / hits.length;
  return hits.reduce((acc, hit) => acc + (hit - expected) ** 2 / expected, 0);
};

// 작업 프로세스는 받은 경우를 돌려 결과만 돌려준다.
if (!isMainThread) {
  parentPort.on('message', ({ at, args, count, order }) => {
    parentPort.postMessage({ at, order, runs: Array.from({ length: count }, () => (order ? playOrder : play)(...args)) });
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
  // 명단 순번별: 사다리 번호와 따로, 이름 순서로 당첨이 고른지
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
          const worker = new Worker(new URL(import.meta.url));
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

  // 사다리가 내려오기 전에 시작해도 다 선 뒤 이어 간다. 긴 프레임도 함께 본다.
  for (const total of [0, 1, 2, 10]) {
    const sim = new PachinkoSim(Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })), 0);
    sim.start(0, Math.min(1, total));
    for (let i = 0; !sim.done; i++) {
      assert(i < 1000, '먼저 시작하면 끝나지 않음');
      sim.step(0.25);
    }
    assert.equal(sim.events.filter((e) => e.type === 'done').length, 1);
    assert.equal(sim.events.filter((e) => e.type === 'out').length, total);
  }

  const missed = [];
  const chi = walk();
  console.log(`아래 못 100만 개, 40토막 카이제곱 ${chi.toFixed(1)} (72 미만이면 고름)`);
  if (chi >= 72) missed.push('아래 못이 치우침');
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
    console.log(
      `${label}: 시간 10%=${pct(times, 0.1).toFixed(1)}s 중간=${mid.toFixed(1)}s 90%=${high.toFixed(1)}s, 한 칸 구슬 ${average.toFixed(1)}±${spread.toFixed(1)}, 금구슬 없이 1등 ${share('bare')}%, 동점 추가 ${share('tie')}%, 최대 구슬 ${Math.max(...runs.map((r) => r.most))} (${runs.length}판)`
    );
    picks.push(...runs.flatMap((run) => run.picks));
    if (total < 2) continue;
    if (mid < 28 || mid > 42 || high > 45) missed.push(`${label} 시간 ${mid.toFixed(1)}/${high.toFixed(1)}s`);
    if (average < 15 || average > 24) missed.push(`${label} 한 칸 구슬 ${average.toFixed(1)}`);
    if ((total === 10 || total === 15) && !dummies && above === 0 && last === 1) {
      const bare = Number(share('bare'));
      if (bare < 15 || bare > 35) missed.push(`${label} 금구슬 없이 1등 ${bare}%`);
    }
    if (total !== 10 || dummies) continue;
    // 1등 뽑기는 1등, 뒤에서 1명은 꼴찌가 당첨. 명단 순번과 사다리 번호 둘 다 본다.
    const target = above === 9 ? 10 : above === 0 && last === 1 ? 1 : 0;
    if (!target) continue;
    const byNumber = Array(total).fill(0);
    for (const run of runs) byNumber[run.ranks[target] - 1]++;
    const a = chiOf(byNumber);
    console.log(`  번호별 당첨 ${byNumber.join(' ')} (카이제곱 ${a.toFixed(1)}, ${runs.length}판)`);
    if (a >= 27.9) missed.push(`${label} 번호별 당첨 ${a.toFixed(1)}`);
    // 받은 은구슬 수의 번호별 평균. 평균마다의 분산으로 나눈 제곱합이 카이제곱(9)을 따른다.
    const means = byNumber.map((_, i) => runs.reduce((acc, r) => acc + r.caught[i], 0) / runs.length);
    const grand = means.reduce((x, y) => x + y) / total;
    const b = means.reduce((acc, m, i) => {
      const v = runs.reduce((s, r) => s + (r.caught[i] - m) ** 2, 0) / (runs.length - 1);
      return acc + (m - grand) ** 2 / (v / runs.length);
    }, 0);
    console.log(`  번호별 받은 구슬 ${means.map((m) => m.toFixed(2)).join(' ')} (카이제곱 ${b.toFixed(1)})`);
    if (b >= 27.9) missed.push(`${label} 번호별 받은 구슬 ${b.toFixed(1)}`);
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
