// 팽이 배틀·구슬치기 규칙 검사: node scripts/check-battle.mjs [판수] [top|hole]
// 반드시 끝나는지, 순위가 빠짐없이 매겨지는지, 누구도(어떤 기술도) 유리하지 않은지, 얼마나 걸리는지,
// 그리고 막판에 얼마나 아슬아슬한지 본다.
import assert from 'node:assert';
import { registerHooks } from 'node:module';

// 소스는 확장자 없이 서로를 부르므로 node 에서만 .ts 를 붙여 준다.
registerHooks({ resolve: (path, context, next) => next(/^\.\/\w+$/.test(path) ? `${path}.ts` : path, context) });
const { BattleSim } = await import('../src/battle/sim.ts');
const { HoleSim } = await import('../src/battle/hole.ts');

function play(Sim, total, dummies, endAlive) {
  const sim = new Sim(Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0, weight: 0.1 })), dummies);
  sim.start(endAlive);
  const ranks = {};
  const stat = { seconds: 0, zoom: 0, zoomLived: 0, saves: 0, outs: 0, pushed: 0, thing: 0, multi: 0, first: 0 };
  Object.assign(stat, { late: 0, lateEdge: 0, lateEdge2: 0, lateSaves: 0, zoomTime: 0, flew: 0 });
  let shown = null;
  let burst = 0;
  let lastOut = -9;
  while (!sim.done) {
    sim.step(DT);
    stat.seconds += DT;
    assert(stat.seconds < 200, `끝나지 않음: ${total}명/방해 ${dummies}/남길 ${endAlive}, 반지름 ${sim.radius}`);
    const late = sim.phase === 'clash' && sim.left <= 3;
    if (sim.focus) stat.zoomTime += DT;
    if (late) {
      const edge = sim.tops.filter((top) => !top.dummy && top.state !== 'out' && (sim.hole === undefined ? Math.hypot(top.x, top.y) > sim.radius * 0.8 : Math.hypot(top.x, top.y - sim.mouthY) < 4)).length;
      stat.late += DT;
      if (edge > 0) stat.lateEdge += DT;
      if (edge > 1) stat.lateEdge2 += DT;
    }
    for (const event of sim.events.splice(0)) {
      if (event.type === 'danger') {
        stat.zoom++;
        stat.zoomLived++;
        shown = event.top;
      }
      if (event.type === 'save') {
        stat.saves++;
        if (late) stat.lateSaves++;
      }
      if (event.type !== 'out' || event.top.dummy) continue;
      assert(!(event.rank in ranks), `${event.rank}위가 두 번 나왔다`);
      ranks[event.rank] = event.top.id;
      stat.outs++;
      if (event.top === shown && sim.verdict === shown) stat.zoomLived--;
      if (Sim === HoleSim && event.top.y < 0) stat.flew++;
      if (event.by) stat.pushed++;
      else if (event.kind !== 'none') stat.thing++;
      if (!stat.first) stat.first = stat.seconds;
      burst = stat.seconds - lastOut < 1 ? burst + 1 : 1;
      stat.multi = Math.max(stat.multi, burst);
      lastOut = stat.seconds;
    }
  }
  assert.equal(sim.alive, Math.max(1, Math.min(endAlive, total)));
  for (let rank = total; rank > sim.alive; rank--) assert(rank in ranks, `${rank}위가 비었다`);
  assert.equal(new Set(Object.values(ranks)).size, total - sim.alive, '한 사람이 두 번 탈락했다');
  return { ...stat, ranks, tops: sim.tops, survivor: sim.tops.find((top) => !top.dummy && top.state !== 'out') };
}

const pct = (list, p) => list.sort((a, b) => a - b)[Math.floor((list.length - 1) * p)].toFixed(0);
const DT = 1 / 120; // 앱이 60·120Hz 화면에서 실제로 나아가는 간격
const games = Number(process.argv[2] ?? 600);
const TOP = [
  [10, 0, 1, '10명 1등'],
  [10, 4, 1, '10명+방해4 1등'],
  [10, 4, 7, '10명+방해4 뒤에서 3명'],
  [2, 0, 1, '2명'],
  [1, 0, 1, '1명'],
  [3, 30, 1, '3명+방해30'],
  [30, 10, 1, '30명+방해10'],
  [80, 0, 1, '80명'],
];
const HOLE = [
  [10, 0, 1, '10명 1등'],
  [10, 0, 7, '10명 뒤에서 3명'],
  [2, 0, 1, '2명'],
  [1, 0, 1, '1명'],
  [30, 10, 1, '30명+방해10'],
  [50, 0, 1, '50명 1등'],
  [50, 0, 47, '50명 뒤에서 3명'],
  [100, 0, 1, '100명 1등'],
];
const cases = [...TOP.map((item) => [BattleSim, '팽이', ...item]), ...HOLE.map((item) => [HoleSim, '구슬치기', ...item])];
const only = { top: BattleSim, hole: HoleSim }[process.argv[3]];
for (const [Sim, game, total, dummies, endAlive, label] of cases.filter(([Sim]) => !only || Sim === only)) {
  const count = total + dummies > 20 ? Math.ceil(games / 12) : games;
  const runs = Array.from({ length: count }, () => play(Sim, total, dummies, endAlive));
  const times = runs.map((run) => run.seconds);
  const sum = (key) => runs.reduce((acc, run) => acc + run[key], 0);
  const mean = (key) => (sum(key) / count).toFixed(1);
  const share = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`;
  console.log(
    `[${game}] ${label}: ${count}판, 시간 10%=${pct(times, 0.1)}s 중간=${pct(times, 0.5)}s 90%=${pct(times, 0.9)}s, 첫 탈락 ${mean('first')}s, 막판(셋 남음) ${mean('late')}s`
  );
  console.log(
    `  확대 ${mean('zoom')}번 ${mean('zoomTime')}s(생존 ${share(sum('zoomLived'), sum('zoom'))}), 기어오름 ${mean('saves')}번(막판 ${mean('lateSaves')}), 막판에 끝에 몰린 시간 1명+ ${share(sum('lateEdge'), sum('late'))} 2명+ ${share(sum('lateEdge2'), sum('late'))}, 팽이가 밈 ${share(sum('pushed'), sum('outs'))}, 변수 ${share(sum('thing'), sum('outs'))}, 1초 안에 함께 탈락 최다 평균 ${mean('multi')}${Sim === HoleSim ? `, 위로 나감 ${share(sum('flew'), sum('outs'))}` : ''}`
  );
  if (total === 10) {
    const hits = Array(10).fill(0);
    runs.forEach((run) => {
      if (endAlive === 1) hits[run.survivor.id]++;
      else [8, 9, 10].forEach((rank) => hits[run.ranks[rank]]++);
    });
    const expected = hits.reduce((a, b) => a + b) / 10;
    const chi = hits.reduce((acc, hit) => acc + (hit - expected) ** 2 / expected, 0);
    console.log(`  당첨 분포 ${hits.join(' ')} (카이제곱 ${chi.toFixed(1)}, 27.9 미만이면 고름)`);
    assert(chi < 27.9, '특정 순번이 유리하다');
    if (endAlive === 1 && Sim === BattleSim) {
      const rate = ['dash', 'blast', 'wall'].map((skill) => {
        const had = runs.reduce((acc, run) => acc + run.tops.filter((top) => !top.dummy && top.skill === skill).length, 0);
        return `${skill} ${share(runs.filter((run) => run.survivor.skill === skill).length, had)}`;
      });
      const strong = runs.filter((run) => run.survivor.torque > 1.025).length;
      console.log(`  기술별 우승률 ${rate.join(', ')} (10%면 같음), 토크 센 절반의 우승 ${share(strong, count)}`);
    }
  }
}
