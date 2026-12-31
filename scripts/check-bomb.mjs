// 폭탄 돌리기 규칙 검사: node scripts/check-bomb.mjs [판수]
// 반드시 끝나는지, 부딪혀야만 넘어가는지, 모두 판 안에 있는지, 정한 때 전에 터지지 않는지, 순번이 공평한지, 얼마나 걸리는지 본다.
import assert from 'node:assert';
import { registerHooks } from 'node:module';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

// 소스는 확장자 없이 서로를 부르므로 node 에서만 .ts 를 붙여 준다.
registerHooks({ resolve: (path, context, next) => next(/^\.\/\w+$/.test(path) ? `${path}.ts` : path, context) });
const { BombSim, BODY } = await import('../src/battle/bomb.ts');

const DT = 1 / 60;

function play(total, dummies, above) {
  const sim = new BombSim(
    Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    dummies
  );
  const stat = { seconds: 0, passes: 0, bombs: 0, smug: 0, stuck: 0, back: 0, oops: 0, hit: [], walked: 0, walking: 0 };
  const ranks = {};
  const gone = new Set();
  const counts = [];
  let dones = 0;
  const target = Math.max(1, above);
  sim.start(above, total);
  // 혼자면 start 에서 이미 끝나 있으므로 한 번은 돌며 사건을 걷는다.
  do {
    const was = sim.tops.map((top) => [top.x, top.y]);
    sim.step(DT);
    stat.seconds += DT;
    assert(stat.seconds < 400, `끝나지 않음: ${total}명/꽝 ${dummies}/위 ${above}`);
    const busy = sim.bombs.flatMap((bomb) => (bomb.to ? [bomb.holder, bomb.to] : [bomb.holder]));
    assert.equal(new Set(busy).size, busy.length, '한 사람이 폭탄 둘에 얽혔다');
    assert(busy.every((top) => top.state === 'in'), '빠진 사람에게 폭탄이 있다');
    sim.tops.forEach((top, i) => {
      assert([top.x, top.y, top.vx, top.vy, top.fear, top.press.x, top.press.y].every(Number.isFinite), 'NaN');
      if (top.state !== 'in') return;
      assert(Math.hypot(top.x, top.y) <= sim.radius - BODY + 1e-6, '판 밖으로 나갔다');
      // 폭탄 없는 사람이 play 중에 얼마나 움직이는지. 정적과 연기는 뺀다.
      if (sim.phase !== 'play' || sim.frozen > 0 || sim.smoke > 0 || busy.includes(top)) return;
      stat.walked += Math.hypot(top.x - was[i][0], top.y - was[i][1]);
      stat.walking += DT;
    });
    for (const event of sim.events.splice(0)) {
      if (event.type === 'pass' || event.type === 'stuck') {
        const { holder, to } = event.bomb;
        const gap = Math.hypot(holder.x - to.x, holder.y - to.y);
        assert(gap <= BODY * 2 + 1e-9, `부딪히지 않고 넘겼다: ${gap}`);
      }
      if (event.type === 'count') counts.push(event.n);
      if (event.type === 'drop') stat.bombs++;
      if (event.type === 'smug') stat.smug++;
      if (event.type === 'stuck') stat.stuck++;
      if (event.type === 'heat' && event.oops) stat.oops++;
      if (event.type === 'pass') {
        stat.passes++;
        if (event.back) stat.back++;
      }
      if (event.type === 'boom') assert(event.bomb.burn >= event.bomb.safe, 'danger 전에 터졌다');
      if (event.type === 'done') dones++;
      if (event.type !== 'out') continue;
      assert(!gone.has(event.top), '한 사람이 두 번 탈락했다');
      gone.add(event.top);
      if (event.top.dummy) {
        assert.equal(event.rank, 0);
        continue;
      }
      assert(!(event.rank in ranks), `${event.rank}위가 두 번 나왔다`);
      ranks[event.rank] = event.top.id;
    }
  } while (!sim.done);
  for (let i = 0; i < 300; i++) sim.step(DT); // 끝난 뒤에 더 불러도 조용해야 한다
  assert.equal(sim.events.length, 0);
  assert.equal(dones, 1);
  assert.equal(sim.alive, Math.min(target, total));
  for (let rank = total; rank > sim.alive; rank--) assert(rank in ranks, `${rank}위가 비었다`);
  assert.equal(Object.keys(ranks).length, total - sim.alive);
  if (total > target) assert.deepEqual(counts, [3, 2, 1, 0]);
  const survivor = sim.tops.find((top) => !top.dummy && top.state === 'in');
  return { ...stat, ranks, survivor: survivor?.id };
}

// 작업 프로세스는 받은 경우를 돌려 결과만 돌려준다.
if (!isMainThread) {
  parentPort.on('message', ({ at, args, count }) => {
    parentPort.postMessage({ at, runs: Array.from({ length: count }, () => play(...args)) });
  });
} else {
  await main();
}

async function main() {
const games = Number(process.argv[2] ?? 300);
// [사람, 꽝, above, 이름, 시간 중간값 목표]
const CASES = [
  [0, 0, 0, '0명'],
  [1, 0, 0, '1명'],
  [2, 0, 0, '2명', [8, 13]],
  [3, 0, 0, '3명 1등'],
  [10, 0, 0, '10명 1등', [34, 48]],
  [10, 0, 9, '10명 뒤에서 1명', [22, 30]],
  [10, 0, 7, '10명 뒤에서 3명', [26, 42]],
  [15, 0, 0, '15명 1등', [44, 58]],
  [20, 0, 0, '20명 1등', [0, 85]],
  [20, 0, 17, '20명 뒤에서 3명'],
  [40, 0, 0, '40명 1등'],
  [10, 4, 0, '10명+꽝4 1등'],
  [10, 4, 7, '10명+꽝4 뒤에서 3명'],
  [3, 20, 0, '3명+꽝20 1등'],
];
const pct = (list, p) => list[Math.floor((list.length - 1) * p)];
// 경우마다 잘게 나눠 작업 프로세스들이 동시에 가져간다. 판 수는 그대로다.
const CHUNK = 25;
const results = CASES.map(() => []);
const jobs = CASES.flatMap(([total, dummies, above], at) =>
  Array.from({ length: Math.ceil(games / CHUNK) }, (_, i) => ({
    at,
    args: [total, dummies, above],
    count: Math.min(CHUNK, games - i * CHUNK),
  }))
).sort((a, b) => b.args[0] + b.args[1] - a.args[0] - a.args[1]);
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
        worker.on('message', ({ at, runs }) => {
          results[at].push(...runs);
          next();
        });
        next();
      })
  )
);
const missed = [];
for (const [at, [total, dummies, above, label, goal]] of CASES.entries()) {
  const runs = results[at];
  assert.equal(runs.length, games);
  const times = runs.map((run) => run.seconds).sort((a, b) => a - b);
  const sum = (key) => runs.reduce((acc, run) => acc + run[key], 0);
  const mean = (key) => (sum(key) / games).toFixed(1);
  const mid = pct(times, 0.5);
  console.log(
    `${label}: 시간 10%=${pct(times, 0.1).toFixed(1)}s 중간=${mid.toFixed(1)}s 90%=${pct(times, 0.9).toFixed(1)}s${goal ? ` (목표 ${goal.join('~')})` : ''}, 폭탄당 넘김 ${(sum('passes') / Math.max(1, sum('bombs'))).toFixed(1)}번, 판당 smug ${mean('smug')} oops ${mean('oops')} stuck ${mean('stuck')} back ${mean('back')}`
  );
  if (goal && (mid < goal[0] || mid > goal[1])) missed.push(`${label} ${mid.toFixed(1)}s`);
  const perBomb = sum('passes') / Math.max(1, sum('bombs'));
  if (['2명', '10명 1등', '15명 1등'].includes(label) && perBomb < 2) missed.push(`${label} 폭탄당 넘김 ${perBomb.toFixed(2)}번`);
  if (sum('walking') > 0) {
    const speed = sum('walked') / sum('walking');
    console.log(`  폭탄 없는 사람의 평균 속도 ${speed.toFixed(1)}`);
    if (speed < 12) missed.push(`${label} 평균 속도 ${speed.toFixed(1)}`);
  }
  if (total !== 10 || dummies) continue;
  // 1등 뽑기는 살아남은 사람, 뒤에서 뽑기는 먼저 빠진 사람이 당첨
  const hits = Array(total).fill(0);
  for (const run of runs) {
    if (above === 0) hits[run.survivor]++;
    else for (let rank = total; rank > above; rank--) hits[run.ranks[rank]]++;
  }
  const expected = hits.reduce((a, b) => a + b) / total;
  const chi = hits.reduce((acc, hit) => acc + (hit - expected) ** 2 / expected, 0);
  console.log(`  당첨 분포 ${hits.join(' ')} (카이제곱 ${chi.toFixed(1)}, 27.9 미만이면 고름)`);
  assert(chi < 27.9, '특정 순번이 유리하다');
}
assert.deepEqual(missed, [], '목표 시간을 벗어났다');
console.log('모두 통과');
}
