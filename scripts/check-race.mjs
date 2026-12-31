// 경주 규칙 검사: node scripts/check-race.mjs [판수]
// 반드시 끝나는지, 순위가 빠짐없이 매겨지는지, 어떤 순번도 유리하지 않은지, 얼마나 걸리고 얼마나 뒤집히는지 본다.
import assert from 'node:assert';
import { registerHooks } from 'node:module';

// 소스는 확장자 없이 서로를 부르므로 node 에서만 .ts 를 붙여 준다.
registerHooks({ resolve: (path, context, next) => next(/^\.\/\w+$/.test(path) ? `${path}.ts` : path, context) });

const { RaceSim, LENGTH } = await import('../src/battle/race.ts');
const { SCENES, actOf } = await import('../src/battle/raceWild.ts');
const DT = 1 / 120; // 앱이 60·120Hz 화면에서 실제로 나아가는 간격
const games = Number(process.argv[2] ?? 300);

// 사람마다 다른 색을 받고, 받은 숫자로 다시 찾은 색도 서로 다르다.
{
  const { colorOf, hueAt } = await import('../src/colors.ts');
  for (const total of [2, 13, 20, 30]) {
    const hues = Array.from({ length: total }, (_, i) => hueAt(i, total));
    assert.equal(new Set(hues.map((hue) => colorOf(hue, 100, 60))).size, total, `${total}명 색이 겹친다`);
  }
}

function play(total, dummies, above, last, force = null) {
  const sim = new RaceSim(
    Array.from({ length: total }, (_, i) => ({ name: `P${i}`, hue: 0 })),
    dummies
  );
  sim.start(above, last);
  if (force) Object.assign(sim.show, { _bladeAt: -1, _artAt: 0, _stirAt: 0, _luck: 1, ...force });
  const ranks = {};
  const seen = {};
  const scenes = [];
  const acts = { clash: [0, 0, 0], land: [0, 0, 0], odd: [0, 0, 0] };
  let seconds = 0;
  let half = null;
  let master = null;
  let duel = false;
  while (!sim.done) {
    sim.step(DT);
    seconds += DT;
    assert(seconds < 200, `끝나지 않음: ${total}명/꽝 ${dummies}/${above}~${last}`);
    duel ||= sim.duel !== null;
    if (!half && sim.progress > 0.5) half = sim.order[0];
    for (const top of sim.tops) assert(Number.isFinite(top.x + top.y + top.z), '위치가 깨졌다');
    for (const event of sim.events.splice(0)) {
      const key = event.type === 'lead' ? `lead${event.level}` : event.type === 'call' ? event.kind : event.type;
      seen[key] = (seen[key] ?? 0) + 1;
      if (event.type === 'scene') scenes.push(event.scene.id);
      if (!sim.stretch) {
        const kind =
          event.type === 'clash'
            ? event.step === 'go' && 'clash'
            : event.type === 'scene'
              ? event.scene.way === 'throw'
                ? 'clash'
                : [null, 'clash', 'land', 'odd'][actOf(event.scene)]
              : ['planet', 'mines', 'bog', 'hill', 'cloud'].includes(event.type)
                ? 'land'
                : ['stunt', 'shot'].includes(event.type) && 'odd';
        if (kind) acts[kind][sim.act - 1]++;
      }
      if (event.type === 'art' && event.step === 'cast') master = event.top.id;
      if (event.type !== 'out') continue;
      assert(!(event.rank in ranks), `${event.rank}위가 두 번 나왔다`);
      ranks[event.rank] = event.top.id;
    }
  }
  for (let rank = 1; rank <= Math.min(last, total); rank++) assert(rank in ranks, `${rank}위가 비었다`);
  assert.deepEqual([seen.brink, seen.goal], [1, 1], `골 앞 멈춤과 골인은 한 번씩: ${total}명 ${above}~${last}`);
  assert.equal(new Set(Object.values(ranks)).size, Object.keys(ranks).length, '한 사람이 두 번 들어왔다');
  const spread = sim.order[0].x - sim.order[sim.order.length - 1].x;
  return { acts, master, ranks, seen, scenes, seconds, spread, duel, held: half?.id === ranks[1] };
}

for (const [total, dummies, above, last, label] of [
  [10, 0, 0, 1, '10명 1등'],
  [10, 0, 7, 10, '10명 뒤에서 3명'],
  [15, 5, 0, 1, '15명+꽝5 1등'],
  [20, 0, 0, 1, '20명 1등'],
  [20, 0, 0, 20, '20명 모두 순위'],
  [2, 0, 0, 1, '2명'],
  [2, 0, 1, 2, '2명 뒤에서 1명'],
  [1, 0, 0, 1, '1명'],
  [40, 0, 0, 1, '40명'],
]) {
  const runs = Array.from({ length: games }, () => play(total, dummies, above, last));
  const times = runs.map((run) => run.seconds).sort((a, b) => a - b);
  const mean = (pick) => (runs.reduce((acc, run) => acc + (pick(run) ?? 0), 0) / games).toFixed(1);
  console.log(
    `${label}: 시간 10%=${times[Math.floor(games * 0.1)].toFixed(0)} 중간=${times[Math.floor(games / 2)].toFixed(0)} 90%=${times[Math.floor(games * 0.9)].toFixed(0)}초, 앞뒤 간격 ${mean((run) => run.spread)}(전체 ${LENGTH}), 절반 때 1등이 그대로 우승 ${((100 * runs.filter((run) => run.held).length) / games).toFixed(0)}%, 결승선 접전 ${((100 * runs.filter((run) => run.duel).length) / games).toFixed(0)}%`
  );
  const keys = [...new Set(runs.flatMap((run) => Object.keys(run.seen)))].filter((key) => !['count', 'out', 'done'].includes(key));
  if (total === 20 && last === 1) console.log(`  한 판 평균: ${keys.map((key) => `${key} ${mean((run) => run.seen[key])}`).join(', ')}`);
  if (total === 20 && last === 1) {
    // 백 판을 봐도 못 본 장면이 남나
    const hundred = new Set(runs.slice(0, 100).flatMap((run) => run.scenes));
    const of = (kind) => [...hundred].filter((id) => (kind === 'thing' ? !/^(skit|world):/.test(id) : id.startsWith(kind))).length;
    console.log(
      `  장면 한 판 ${mean((run) => run.scenes.length)}개, ${Math.min(100, games)}판에 물건 ${of('thing')}/${SCENES.thing}, 혼자 겪는 일 ${of('skit')}/${SCENES.skit}, 판 전체 ${of('world')}/${SCENES.world}`
    );
  }
  if (total < 10) continue;
  const hits = Array(total).fill(0);
  runs.forEach((run) => {
    for (let rank = above + 1; rank <= Math.min(last, above + 3); rank++) hits[run.ranks[rank]]++;
  });
  const expected = hits.reduce((a, b) => a + b) / total;
  const chi = hits.reduce((acc, hit) => acc + (hit - expected) ** 2 / expected, 0);
  // 천 번에 한 번 넘을까 말까 한 값(자유도 total-1, 어림)
  const k = total - 1;
  const limit = k * (1 - 2 / (9 * k) + 3.09 * Math.sqrt(2 / (9 * k))) ** 3;
  console.log(`  당첨 쏠림 ${chi.toFixed(1)} (${limit.toFixed(1)} 미만이면 고름)`);
  assert(chi < limit, '특정 순번이 유리하다');
}

// 소동: 골 앞에서든 한참 앞에서든 모두 멈춰 섰다가 빠짐없이 다시 뛰어 끝난다.
for (const id of ['cash'])
  for (const [total, above, last, at] of [
    [18, 0, 1, 400],
    [18, 0, 1, 2500],
    [12, 9, 12, 400],
    [5, 0, 5, 400],
  ]) {
    const runs = Array.from({ length: Math.ceil(games / 2) }, () => play(total, 1, above, last, { _stirId: id, _stirAt: at }));
    const held = runs.filter((run) => run.seen.stir === 2).length;
    assert(held > runs.length * 0.6, '소동이 거의 안 난다');
    console.log(`소동 ${id} ${total}명 ${above + 1}~${last}위, 골 앞 ${at / 10}m: ${held}/${runs.length}판`);
  }

// 비기: 어느 것을 써도 끝까지 가고, 쓴 사람이 반드시 이기지는 않는다.
for (const id of ['domain', 'bloom', 'eyes', 'blink', 'golden', 'lend']) {
  const casts = (count) =>
    Array.from({ length: count }, () => play(18, 2, 0, 1, { _artId: id, _artAt: 640 })).filter((run) => run.master !== null);
  const rate = (runs) => runs.filter((run) => run.master === run.ranks[1]).length / runs.length;
  const cast = casts(games);
  assert(cast.length > games * 0.6, `${id}: 비기가 거의 안 나온다`);
  // 판수가 적으면 우연히도 넘는다. 넘었을 때만 120판을 새로 돌려 가린다.
  const won = rate(cast) < 0.75 ? rate(cast) : rate(casts(120));
  assert(won < 0.75, `${id}: 쓰면 거의 이긴다`);
  console.log(`비기 ${id}: ${cast.length}/${games}판, 쓴 사람 우승 ${Math.round(won * 100)}%`);
}

// 몸싸움은 내내 나오고 가장 많다. 환경은 중반, 어이없는 일은 후반에만 끼어든다.
{
  const runs = Array.from({ length: games }, () => play(18, 2, 0, 1));
  const sums = ['clash', 'land', 'odd'].map((kind) =>
    [0, 1, 2].map((act) => runs.reduce((acc, run) => acc + run.acts[kind][act], 0) / games)
  );
  const total = (list) => list.reduce((acc, one) => acc + one, 0);
  ['몸싸움', '환경', '어이없는 일'].forEach((name, i) =>
    console.log(`순서 ${name}: 초반·중반·후반 ${sums[i].map((sum) => sum.toFixed(1)).join(' · ')}`)
  );
  const [clash, land, odd] = sums;
  assert(
    clash.every((sum) => sum > 0.7),
    '몸싸움이 없는 막이 있다'
  );
  assert(total(clash) > total(land) + total(odd), '몸싸움보다 다른 일이 많다');
  assert(land[1] > 0.85 * total(land), 'land: 제 막이 아닌 데서 나온다');
  assert(odd[2] > 0.85 * total(odd), 'odd: 제 막이 아닌 데서 나온다');
}
