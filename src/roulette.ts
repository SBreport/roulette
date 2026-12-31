import { BombSim } from './battle/bomb';
import { BombView } from './battle/bombView';
import { HoleSim } from './battle/hole';
import { HoleView } from './battle/holeView';
import { PachinkoSim } from './battle/pachinko';
import { PachinkoView } from './battle/pachinkoView';
import { RaceSim } from './battle/race';
import { RaceView } from './battle/raceView';
import { BattleSfx } from './battle/sfx';
import { BattleSim } from './battle/sim';
import { BattleView, type BattleWinner } from './battle/view';
import { Camera } from './camera';
import { canvasHeight, canvasWidth, initialZoom, Skills, Themes, zoomThreshold } from './data/constants';
import { type StageDef, stages } from './data/maps';
import { FastForwader } from './fastForwader';
import type { GameObject } from './gameObject';
import type { IPhysics } from './IPhysics';
import { Marble } from './marble';
import { Minimap } from './minimap';
import options from './options';
import { ParticleManager } from './particleManager';
import { Box2dPhysics } from './physics-box2d';
import { RankRenderer } from './rankRenderer';
import { type AdHit, RouletteRenderer } from './rouletteRenderer';
import { SkillEffect } from './skillEffect';
import type { RoundAd } from './types/Ad.type';
import type { ColorTheme } from './types/ColorTheme';
import type { MouseEventHandlerName, MouseEventName } from './types/mouseEvents.type';
import type { UIObject } from './UIObject';
import { bound } from './utils/bound.decorator';
import { parseName, shuffle } from './utils/utils';
import { VideoRecorder } from './utils/videoRecorder';

type Game = 'marble' | 'battle' | 'hole' | 'race' | 'bomb' | 'pachinko';

// 핀볼이 아닌 게임의 진행과 화면. 사건 종류는 게임마다 다르고, 여기서는 순위(out)와 끝(done)만 본다.
type BattleStage = {
  tops: { id: number; dummy: boolean; state: string }[];
  events: any[];
  step(realDt: number): void;
  /** 앞 above 명은 당첨이 아니고, last 위까지 가려지면 끝난다. */
  start(above: number, last: number): void;
};
type BattleScreen = {
  handle(event: any): void;
  update(dt: number): void;
  setPrize(first: number, last: number): void;
  render: BattleView['render'];
  faces: BattleView['faces'];
};

export class Roulette extends EventTarget {
  private _marbles: Marble[] = [];

  private _lastTime: number = 0;
  private _elapsed: number = 0;
  private _gap = 0; // 고르게 편 프레임 간격(ms)

  private _updateInterval = 10;
  private _timeScale = 1;
  private _speed = 1;

  private _winners: Marble[] = [];
  private _particleManager = new ParticleManager();
  private _stage: StageDef | null = null;

  protected _camera: Camera = new Camera();
  protected _renderer: RouletteRenderer;

  private _effects: GameObject[] = [];

  private _winnerRank = 0;
  // 당첨 인원. 당첨자는 _winnerRank 에서 이 수만큼 거슬러 올라간 연속 구간이다.
  // 앞에서 3명이면 rank=2(0-based)/count=3, 뒤에서 3명이면 rank=total-1/count=3.
  private _winnerCount = 1;
  // 카메라·줌·막판 슬로모션이 따라갈 구슬. 기본은 목표 순위를 가져갈 구슬(1등 뽑기면 선두,
  // 전원 순위면 꼴찌). 매칭·듀얼처럼 전원 순위지만 선두를 보고 싶을 때 선두로 바꾼다.
  private _followLeader = false;
  // 당첨 표시를 구석 패널로 그릴지, 판 전체를 덮어 크게 그릴지.
  private _resultStyle: 'corner' | 'full' = 'corner';
  private _totalMarbleCount = 0;
  private _goalDist: number = Infinity;
  private _isRunning: boolean = false;
  private _paused: boolean = false;
  private _winner: Marble | null = null;
  private _winnerList: Marble[] = [];

  private _uiObjects: UIObject[] = [];

  // 팽이 배틀(battle), 구슬치기(hole), 경주(race), 폭탄 돌리기(bomb), 구슬 받기(pachinko). 이름·색·가중치·당첨 규칙·배속·결과 이벤트는 구슬과 같이 쓰고, 한 판의 진행과
  // 화면만 바꿔 끼운다. 배틀일 때 _marbles 는 화면에 나오지 않고 참가자 명단 역할만 한다.
  private _game: Game = 'marble';
  private _dummies = 0;
  private _still = false;
  private _battle: BattleStage | null = null;
  private _battleView: BattleScreen | null = null;
  private _battleRanks: Marble[] = [];
  private _battleWinners: BattleWinner[] = [];
  private _sfx = new BattleSfx();

  private _autoRecording: boolean = false;
  private _recorder!: VideoRecorder;

  private physics!: IPhysics;

  private _isReady: boolean = false;
  protected fastForwarder!: FastForwader;
  protected _theme: ColorTheme = Themes.dark;

  get isReady() {
    return this._isReady;
  }

  protected createRenderer(): RouletteRenderer {
    return new RouletteRenderer();
  }

  protected createFastForwader(): FastForwader {
    return new FastForwader();
  }

  constructor() {
    super();
    this._renderer = this.createRenderer();
    this._renderer.init().then(() => {
      this._init().then(() => {
        this._isReady = true;
        this._update();
      });
    });
  }

  public getZoom() {
    return initialZoom * this._camera.zoom;
  }

  private addUiObject(obj: UIObject) {
    this._uiObjects.push(obj);
    if (obj.onWheel) {
      this._renderer.canvas.addEventListener('wheel', obj.onWheel);
    }
    if (obj.onMessage) {
      obj.onMessage((msg) => {
        console.log('onMessage', msg);
        this.dispatchEvent(new CustomEvent('message', { detail: msg }));
      });
    }
  }

  @bound
  private _update(currentTime = performance.now()) {
    if (!this._lastTime) this._lastTime = currentTime;

    if (this._paused) {
      // 멈춘 동안 흐른 시간이 재개할 때 한꺼번에 밀려들지 않도록 기준을 당겨 둔다.
      this._lastTime = currentTime;
      this._render();
      window.requestAnimationFrame(this._update);
      return;
    }

    const multiplier = this._speed * this.fastForwarder.speed;
    const gap = Math.max(0, currentTime - this._lastTime);
    this._elapsed += gap * multiplier;
    // 프레임이 밀렸을 때 한 번에 따라잡을 시간의 상한. 예전에는 % 100 으로 나머지를 취했는데,
    // 프레임이 느린 기기에서 4배속이면 133ms 가 33ms 로 접혀 1배속보다 느려졌고, 정확히
    // 100ms 면 0 이 되어 그 프레임에는 아예 멈췄다. 배속만큼 상한을 두고 최댓값으로 자른다.
    const cap = 100 * multiplier;
    if (this._elapsed > cap) {
      this._elapsed = cap;
    }
    this._lastTime = currentTime;

    if (this._battle) {
      // 10ms 씩 끊으면 한 프레임에 한 번이나 두 번 나아가 배경이 덜컥거린다. 흐른 시간을 남김없이 고르게 나눈다.
      // 화면은 고르게 바뀌는데 재는 시각은 몇 ms 씩 흔들리므로 간격을 펴서 쓴다. 더한 값은 흐른 시간과 같아진다.
      this._gap += (Math.min(100, gap) - this._gap) * 0.15;
      this._elapsed = this._gap * multiplier;
      const steps = Math.ceil(this._elapsed / this._updateInterval);
      const slice = this._elapsed / steps;
      for (let i = 0; i < steps; i++) this._stepBattle(slice);
      this._elapsed = 0;
      this._render();
      window.requestAnimationFrame(this._update);
      return;
    }

    const interval = (this._updateInterval / 1000) * this._timeScale;

    while (this._elapsed >= this._updateInterval) {
      this.physics.step(interval);
      this._updateMarbles(this._updateInterval);
      this._particleManager.update(this._updateInterval);
      this._updateEffects(this._updateInterval);
      this._elapsed -= this._updateInterval;
      this._uiObjects.forEach((obj) => obj.update(this._updateInterval));
    }

    if (this._marbles.length > 1) {
      this._marbles.sort((a, b) => b.y - a.y);
    }

    if (this._stage) {
      this._camera.update({
        marbles: this._marbles,
        stage: this._stage,
        needToZoom: this._goalDist < zoomThreshold,
        targetIndex: this._followLeader || this._winners.length === 0 ? 0 : this._winnerRank - this._winners.length,
      });
    }

    this._render();
    window.requestAnimationFrame(this._update);
  }

  private _updateMarbles(deltaTime: number) {
    if (!this._stage) return;

    for (let i = 0; i < this._marbles.length; i++) {
      const marble = this._marbles[i];
      marble.update(deltaTime);
      if (marble.skill === Skills.Impact) {
        this._effects.push(new SkillEffect(marble.x, marble.y));
        this.physics.impact(marble.id);
      }
      if (marble.y > this._stage.goalY) {
        this._winners.push(marble);
        // 자리 배치처럼 도착 순서를 실시간으로 보여주는 UI 를 위해 통과마다 알린다.
        this.dispatchEvent(
          new CustomEvent('finish', { detail: { rank: this._winners.length, name: marble.name, hue: marble.hue } })
        );
        if (this._isRunning && this._winners.length === this._winnerRank + 1) {
          // 목표 순위까지 통과했다. 당첨자는 그 순위에서 인원수만큼 거슬러 올라간 구간.
          this._finishRace(this._winners.slice(this._winnerRank + 1 - this._winnerCount, this._winnerRank + 1));
        } else if (
          this._isRunning &&
          this._winnerRank === this._winners.length &&
          this._winnerRank === this._totalMarbleCount - 1
        ) {
          // 꼴찌가 목표면 마지막 하나는 결승선을 통과하지 않아도 순위가 확정된다.
          // 이 구슬은 _winners 에 없으므로 직접 붙인다.
          // _marbles 는 프레임마다 y 내림차순으로 정렬되므로 통과한 구슬 뒤에 남은 구슬이 온다.
          // 한 프레임에서 여러 번 갱신되는 동안 순서가 어긋날 수 있어 없으면 다음 스텝으로 미룬다.
          const lastMarble = this._marbles[i + 1];
          if (lastMarble) {
            this._finishRace([...this._winners.slice(this._winners.length - (this._winnerCount - 1)), lastMarble]);
          }
        }
        setTimeout(() => {
          // 그 사이 정지하고 새 판을 만들었으면 같은 번호의 새 구슬을 지우게 된다.
          if (!this._winners.includes(marble)) return;
          this.physics.removeMarble(marble.id);
        }, 500);
      }
    }

    const targetIndex = this._followLeader ? 0 : this._winnerRank - this._winners.length;
    const topY = this._marbles[targetIndex] ? this._marbles[targetIndex].y : 0;
    this._goalDist = Math.abs(this._stage.zoomY - topY);
    this._timeScale = this._calcTimeScale();

    this._marbles = this._marbles.filter((marble) => marble.y <= this._stage?.goalY);
  }

  private _stepBattle(deltaTime: number) {
    const sim = this._battle;
    const view = this._battleView;
    if (!sim || !view) return;
    sim.step(deltaTime / 1000);
    this._particleManager.update(deltaTime);
    for (const event of sim.events.splice(0)) {
      view.handle(event);
      if (event.type === 'out' && !event.top.dummy) {
        const marble = this._marbles[event.top.id];
        this._battleRanks[event.rank - 1] = marble;
        this.dispatchEvent(
          new CustomEvent('finish', { detail: { rank: event.rank, name: marble.name, hue: marble.hue } })
        );
      }
      if (event.type === 'done') {
        const last = sim.tops.filter((top) => !top.dummy && top.state !== 'out');
        if (last.length === 1) this._battleRanks[0] = this._marbles[last[0].id];
        const first = this._winnerRank + 1 - this._winnerCount;
        const winners = this._battleRanks.slice(first, this._winnerRank + 1);
        this._battleWinners = winners.map((marble, i) => ({ name: marble.name, hue: marble.hue, rank: first + i + 1 }));
        this._finishRace(winners);
      }
    }
    view.update(deltaTime / 1000);
  }

  private _finishRace(winners: Marble[]) {
    this._winnerList = winners;
    this._winner = winners[winners.length - 1] ?? null;
    this._isRunning = false;
    this.dispatchEvent(
      new CustomEvent('goal', {
        detail: {
          winner: this._winner?.name,
          winners: winners.map((marble) => marble.name),
          entries: winners.map((marble) => ({ name: marble.name, hue: marble.hue })),
        },
      })
    );
    this._particleManager.shot(this._renderer.width, this._renderer.height);
    setTimeout(() => {
      this._recorder.stop();
    }, 1000);
  }

  private _calcTimeScale(): number {
    if (!this._stage) return 1;
    // 원본 규칙 그대로: 당첨 순위를 가를 구슬이 결승 근처에 있고 다툴 상대가 있으면 느려진다.
    // 카메라가 선두를 따라가더라도 거리는 이 구슬 기준으로 잰다.
    const targetIndex = this._winnerRank - this._winners.length;
    const target = this._marbles[targetIndex];
    if (!target || this._winners.length >= this._winnerRank + 1) return 1;
    const goalDist = Math.abs(this._stage.zoomY - target.y);
    if (
      goalDist < zoomThreshold &&
      target.y > this._stage.zoomY - zoomThreshold * 1.2 &&
      (this._marbles[targetIndex - 1] || this._marbles[targetIndex + 1])
    ) {
      return Math.max(0.2, goalDist / zoomThreshold);
    }
    return 1;
  }

  private _updateEffects(deltaTime: number) {
    this._effects.forEach((effect) => effect.update(deltaTime));
    this._effects = this._effects.filter((effect) => !effect.isDestroy);
  }

  private _render() {
    if (!this._stage) return;
    const battleView = this._battleView;
    if (battleView) {
      this._renderer.renderBattle((ctx, width, height) => {
        const uiScale = Math.max(1, this._renderer.sizeFactor);
        battleView.render(ctx, width, height, uiScale, this._theme, this._battleWinners);
        this._particleManager.render(ctx);
      });
      return;
    }
    const renderParams = {
      camera: this._camera,
      stage: this._stage,
      entities: this.physics.getEntities(),
      marbles: this._marbles,
      winners: this._winners,
      particleManager: this._particleManager,
      effects: this._effects,
      winnerRank: this._winnerRank,
      winnerCount: this._winnerCount,
      resultStyle: this._resultStyle,
      // 좁은 화면에서는 씬 캔버스(최소 640px)가 축소돼 붙으므로, 글자 UI 는 그만큼 키워 그린다.
      uiScale: Math.max(1, this._renderer.sizeFactor),
      winner: this._winner,
      winnerList: this._winnerList,
      size: { x: this._renderer.width, y: this._renderer.height },
      theme: this._theme,
    };
    this._renderer.render(renderParams, this._uiObjects);
  }

  private async _init() {
    this._recorder = new VideoRecorder(this._renderer.canvas);

    this.physics = new Box2dPhysics();
    await this.physics.init();

    this.addUiObject(new RankRenderer());
    this.attachEvent();
    const minimap = new Minimap();
    minimap.onViewportChange((pos) => {
      if (pos) {
        this._camera.setPosition(pos, false);
        this._camera.lock(true);
      } else {
        this._camera.lock(false);
      }
    });
    this.addUiObject(minimap);
    this.fastForwarder = this.createFastForwader();
    this.addUiObject(this.fastForwarder);
    this._stage = stages[0];
    this._loadMap();
  }

  @bound
  private mouseHandler(eventName: MouseEventName, e: MouseEvent) {
    const handlerName = `on${eventName}` as MouseEventHandlerName;

    const sizeFactor = this._renderer.sizeFactor;
    const pos = { x: e.offsetX * sizeFactor, y: e.offsetY * sizeFactor };
    this._uiObjects.forEach((obj) => {
      if (!obj[handlerName]) return;
      const bounds = obj.getBoundingBox();
      if (!bounds) {
        obj[handlerName]({ ...pos, button: e.button });
      } else if (
        bounds &&
        pos.x >= bounds.x &&
        pos.y >= bounds.y &&
        pos.x <= bounds.x + bounds.w &&
        pos.y <= bounds.y + bounds.h
      ) {
        obj[handlerName]({ x: pos.x - bounds.x, y: pos.y - bounds.y, button: e.button });
      } else {
        obj[handlerName](undefined);
      }
    });
  }

  private attachEvent() {
    const canvas = this._renderer.canvas;
    const onPointerRelease = (e: Event) => {
      this.mouseHandler('MouseUp', e as MouseEvent);
      window.removeEventListener('pointerup', onPointerRelease);
      window.removeEventListener('pointercancel', onPointerRelease);
    };

    canvas.addEventListener('pointerdown', (e: Event) => {
      this.mouseHandler('MouseDown', e as MouseEvent);
      window.addEventListener('pointerup', onPointerRelease);
      window.addEventListener('pointercancel', onPointerRelease);
    });

    ['MouseMove', 'DblClick'].forEach((ev) => {
      // @ts-expect-error
      canvas.addEventListener(ev.toLowerCase().replace('mouse', 'pointer'), this.mouseHandler.bind(this, ev));
    });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    canvas.addEventListener('click', (e) => {
      const hit = this.adHitAt(e);
      if (!hit) return;
      if (hit.type === 'close') {
        this.hideAdOverlay();
      } else {
        window.open(hit.url, '_blank', 'noopener');
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      canvas.style.cursor = this.adHitAt(e) ? 'pointer' : '';
    });
  }

  private _loadMap() {
    if (!this._stage) {
      throw new Error('No map has been selected');
    }

    this.physics.createStage(this._stage);
    this._camera.initializePosition();
  }

  public clearMarbles() {
    this.physics.clearMarbles();
    this._winner = null;
    this._winnerList = [];
    this._winners = [];
    this._marbles = [];
    // 확대 중에 정지하면 낮춰 둔 소리가 다음 판까지 이어진다.
    this._sfx.hush(false);
    this._sfx.cut(false);
    this._battle = null;
    this._battleView = null;
    this._battleRanks = [];
    this._battleWinners = [];
  }

  public get game() {
    return this._game;
  }

  /** 옆 메뉴 명단에 붙일 얼굴들. 구슬 추첨에서는 비어 있다. */
  public getFaces() {
    return this._battleView?.faces() ?? [];
  }

  /** 다음 setMarbles 부터 적용된다. dummies 는 순위에 들지 않는 방해꾼(꽝) 수, still 은 구슬 받기의 고정 모드. */
  public setGame(game: Game, dummies = 0, still = false) {
    this._game = game;
    this._still = still;
    this._dummies = Math.max(0, Math.min(30, Math.floor(dummies) || 0));
  }

  public setSound(value: boolean) {
    this._sfx.enabled = value;
  }

  public setAvatar(name: string, image: CanvasImageSource) {
    this._renderer.setMarbleImage(name, image);
  }

  public async startRecording() {
    if (!this._autoRecording) return;
    try {
      await this._recorder.start();
    } catch (e) {
      console.error('recording failed to start', e);
    }
  }

  public start() {
    this._isRunning = true;
    this._paused = false;
    this._winnerRank = options.winningRank;
    if (this._winnerRank >= this._marbles.length) {
      this._winnerRank = this._marbles.length - 1;
    }
    // 당첨 인원은 1명 이상, 목표 순위까지의 인원을 넘을 수 없다.
    this._winnerCount = Math.max(1, Math.min(options.winnerCount, this._winnerRank + 1));
    this._camera.startFollowingMarbles();

    if (this._battle) {
      this._sfx.unlock();
      if (this._autoRecording) this._recorder.start();
      // 당첨 구간의 맨 앞 순위까지만 가려지면 된다. 1등이 들어가면 한 명 남을 때까지.
      const last = this._winnerRank + 1;
      const above = last - this._winnerCount;
      this._battle.start(above, last);
      this._battleView?.setPrize(above + 1, last);
      return;
    }

    if (this._autoRecording) {
      this._recorder.start().then(() => {
        this.physics.start();
        this._marbles.forEach((marble) => (marble.isActive = true));
      });
    } else {
      this.physics.start();
      this._marbles.forEach((marble) => (marble.isActive = true));
    }
  }

  public get isRunning(): boolean {
    return this._isRunning;
  }

  public get isPaused(): boolean {
    return this._paused;
  }

  /** 진행 중인 레이스를 세우거나 다시 굴린다. 시작 전이거나 끝난 뒤에는 무시한다. */
  public setPaused(value: boolean) {
    if (!this._isRunning) return;
    this._paused = value;
    this._lastTime = performance.now();
    this._elapsed = 0;
  }

  /** 레이스를 중단하고 결과 표시까지 지운다. 구슬 배치는 호출한 쪽에서 다시 만든다. */
  public stopRace() {
    this._isRunning = false;
    this._paused = false;
    this._winner = null;
    this._winnerList = [];
    this._winners = [];
    this._goalDist = Infinity;
    this._timeScale = 1;
    this._elapsed = 0;
    this._recorder?.stop();
  }

  public setSpeed(value: number) {
    if (!(value > 0)) {
      throw new Error('Speed multiplier must larger than 0');
    }
    this._speed = value;
  }

  public setAd(ad: RoundAd | null) {
    this._renderer.setAd(ad);
  }

  public preloadAdImages(srcs: (string | undefined)[]) {
    this._renderer.preloadAdImages(srcs);
  }

  public showAdOverlay(mode: 'preroll' | 'result') {
    this._renderer.showAdOverlay(mode);
  }

  public hideAdOverlay() {
    this._renderer.hideAdOverlay();
  }

  private adHitAt(e: MouseEvent): AdHit | null {
    const sizeFactor = this._renderer.sizeFactor;
    return this._renderer.getAdHitAt(e.offsetX * sizeFactor, e.offsetY * sizeFactor);
  }

  public setTheme(themeName: keyof typeof Themes) {
    this._theme = Themes[themeName];
  }

  public getSpeed() {
    return this._speed;
  }

  public setWinningRank(rank: number) {
    this._winnerRank = rank;
  }

  public setFollowLeader(value: boolean) {
    this._followLeader = value;
  }

  public setResultStyle(style: 'corner' | 'full') {
    this._resultStyle = style;
  }

  public setWinnerCount(count: number) {
    this._winnerCount = Math.max(1, count);
  }

  public setAutoRecording(value: boolean) {
    this._autoRecording = value;
  }

  // hues 를 주면 만들어지는 순서대로 구슬 색을 그 값으로 정한다. 주지 않으면 예전처럼
  // 그 판의 구슬 수로 색상환을 나눈다 — 나눠 굴릴 때 판마다 같은 색이 다시 나오는 원인이다.
  public setMarbles(names: string[], hues?: number[]) {
    this.reset();
    const arr = names.slice();

    let maxWeight = -Infinity;
    let minWeight = Infinity;

    const members = arr
      .map((nameString) => {
        const result = parseName(nameString);
        if (!result) return null;
        const { name, weight, count } = result;
        if (weight > maxWeight) maxWeight = weight;
        if (weight < minWeight) minWeight = weight;
        return { name, weight, count };
      })
      .filter((member) => !!member);

    const gap = maxWeight - minWeight;

    let totalCount = 0;
    members.forEach((member) => {
      if (member) {
        member.weight = 0.1 + (gap ? (member.weight - minWeight) / gap : 0);
        totalCount += member.count;
      }
    });

    const orders = shuffle(
      Array(totalCount)
        .fill(0)
        .map((_, i) => i)
    );
    let created = 0;
    members.forEach((member) => {
      if (member) {
        for (let j = 0; j < member.count; j++) {
          const order = orders.pop() || 0;
          const marble = new Marble(this.physics, order, totalCount, member.name, member.weight);
          const hue = hues?.[created];
          if (hue !== undefined) marble.setHue(hue);
          this._marbles.push(marble);
          created++;
        }
      }
    });
    this._totalMarbleCount = totalCount;

    // 굴릴 사람이 없어도 빈 판을 보여 준다. 만들지 않으면 핀볼 화면이 드러난다.
    if (this._game !== 'marble') {
      const dummies = totalCount > 0 ? this._dummies : 0;
      const image = (name: string) => this._renderer.getMarbleImage(name);
      if (this._game === 'hole') {
        const sim = new HoleSim(this._marbles, dummies);
        this._battle = sim;
        this._battleView = new HoleView(sim, this._sfx, image);
      } else if (this._game === 'race') {
        const sim = new RaceSim(this._marbles, dummies);
        this._battle = sim;
        this._battleView = new RaceView(sim, this._sfx, image);
      } else if (this._game === 'bomb') {
        const sim = new BombSim(this._marbles, dummies);
        this._battle = sim;
        this._battleView = new BombView(sim, this._sfx, image);
      } else if (this._game === 'pachinko') {
        const sim = new PachinkoSim(this._marbles, dummies, this._still);
        this._battle = sim;
        this._battleView = new PachinkoView(sim, this._sfx, image);
      } else {
        const sim = new BattleSim(this._marbles, dummies);
        this._battle = sim;
        this._battleView = new BattleView(sim, this._sfx, image);
      }
      return;
    }

    // 카메라를 구슬 생성 위치 중앙으로 이동 + 줌인
    if (totalCount > 0) {
      const cols = Math.min(totalCount, 10);
      const rows = Math.ceil(totalCount / 10);
      const lineDelta = -Math.max(0, Math.ceil(rows - 5));
      const centerX = 10.25 + (cols - 1) * 0.3;
      const centerY = (1 + rows) / 2 + lineDelta;

      const spawnWidth = Math.max((cols - 1) * 0.6, 1);
      const spawnHeight = Math.max(rows - 1, 1);
      const margin = 3;
      const viewW = canvasWidth / initialZoom;
      const viewH = canvasHeight / initialZoom;
      const zoom = Math.max(
        1.5,
        Math.min(Math.min(viewW / (spawnWidth + margin * 2), viewH / (spawnHeight + margin * 2)), 3)
      );

      this._camera.initializePosition({ x: centerX, y: centerY }, zoom);
    }
  }

  private _clearMap() {
    this.physics.clear();
    this._marbles = [];
  }

  public reset() {
    this.clearMarbles();
    this._clearMap();
    this._loadMap();
    this._goalDist = Infinity;
  }

  public getCount() {
    return this._marbles.length;
  }

  public getMaps() {
    return stages.map((stage, index) => {
      return {
        index,
        title: stage.title,
      };
    });
  }

  public getCurrentMap() {
    if (!this._stage) return null;
    return {
      index: stages.indexOf(this._stage),
      title: this._stage.title,
    };
  }

  public setMap(index: number) {
    if (index < 0 || index > stages.length - 1) {
      throw new Error('Incorrect map number');
    }
    const names = this._marbles.map((marble) => marble.name);
    this._stage = stages[index];
    this.setMarbles(names);
    this._camera.initializePosition();
  }
}
