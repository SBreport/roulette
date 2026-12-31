// 음원 파일 없이 Web Audio 로 합성한다. 타격음은 저음(쿵)·잡음(탁)·금속음(챙)을 겹친다.
export class BattleSfx {
  enabled = true;
  private _ctx: AudioContext | null = null;
  private _out!: AudioNode;
  private _noise!: AudioBuffer;
  private _lastHit = 0;
  private _lastBump = 0;
  private _lastTing = 0;
  private _lastCatch = 0;
  private _master!: AudioNode;

  /** 브라우저는 사용자가 누른 뒤에만 소리를 허락한다. 시작 버튼에서 부른다. */
  unlock() {
    if (!this.enabled) return;
    if (!this._ctx) {
      const ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      const volume = ctx.createGain();
      volume.gain.value = 0.5;
      volume.connect(limiter).connect(ctx.destination);
      this._out = volume;
      this._master = limiter;
      this._noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this._noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this._ctx = ctx;
    }
    this._ctx.resume();
  }

  /** 쫄리는 순간에는 다른 소리를 낮추고 심장 소리만 남긴다. */
  hush(on: boolean) {
    if (!this._ctx) return;
    (this._out as GainNode).gain.setTargetAtTime(on ? 0.08 : 0.5, this._ctx.currentTime, on ? 0.05 : 0.02);
  }

  heart() {
    this._tone('sine', 78, 42, 0.16, 0.95, 0, this._master);
    this._tone('sine', 66, 38, 0.2, 0.7, 0.17, this._master);
  }

  private _tone(
    type: OscillatorType,
    from: number,
    to: number,
    length: number,
    volume: number,
    delay = 0,
    out = this._out
  ) {
    const ctx = this._ctx;
    if (!ctx || !this.enabled) return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length);
  }

  private _burst(freq: number, length: number, volume: number, type: BiquadFilterType = 'bandpass', to = freq) {
    const ctx = this._ctx;
    if (!ctx || !this.enabled) return;
    const at = ctx.currentTime;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = this._noise;
    filter.type = type;
    filter.frequency.setValueAtTime(freq, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(filter).connect(gain).connect(this._out);
    src.start(at, Math.random() * 0.5, length);
  }

  hit(power: number) {
    if (!this._ctx) return;
    // 여럿이 한꺼번에 부딪히면 소리가 뭉개지므로 약한 소리는 간격을 둔다.
    const now = this._ctx.currentTime;
    if (now - this._lastHit < (power > 7 ? 0.03 : 0.07)) return;
    this._lastHit = now;
    const v = Math.min(1, power / 11);
    this._tone('sine', 120 + v * 90, 42, 0.1 + v * 0.18, 0.25 + v * 0.75);
    this._burst(1800 + Math.random() * 900, 0.04 + v * 0.05, 0.15 + v * 0.45);
    this._tone('triangle', 1500 + Math.random() * 900, 900, 0.08 + v * 0.16, 0.04 + v * 0.12);
  }

  boom() {
    this._tone('sine', 150, 28, 0.55, 1);
    this._burst(900, 0.4, 0.8, 'lowpass', 80);
  }

  count(n: number) {
    this._tone('square', n > 0 ? 440 : 880, n > 0 ? 440 : 880, n > 0 ? 0.12 : 0.4, 0.18);
  }

  crumble() {
    this._burst(500, 0.6, 0.7, 'lowpass', 90);
    this._tone('sine', 90, 35, 0.5, 0.6);
  }

  save() {
    [523, 659, 784, 1047].forEach((freq, i) => this._tone('triangle', freq, freq, 0.16, 0.25, i * 0.06));
  }

  fall() {
    this._tone('sawtooth', 700, 70, 0.55, 0.16);
    this._tone('sine', 110, 40, 0.25, 0.8, 0.5);
  }

  /** 여럿이 우르르 빠질 때. 하나하나는 작게. */
  plop() {
    this._tone('sine', 420, 130, 0.12, 0.22);
  }

  /** 구슬치기 벽: 통 하고 튕겨 낸다. */
  spring(power: number) {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    if (now - this._lastHit < 0.05) return;
    this._lastHit = now;
    const v = Math.min(1, power / 15);
    this._tone('triangle', 260 + v * 260, 150, 0.1 + v * 0.1, 0.12 + v * 0.3);
  }

  /** 게임 문이 열리는 소리: 띠링~ */
  chime() {
    this._tone('triangle', 1319, 1319, 0.5, 0.3);
    this._tone('triangle', 1760, 1760, 1.3, 0.35, 0.13);
    this._tone('sine', 3520, 3520, 0.9, 0.08, 0.13);
  }

  /** 줄지어 떨 때: 잘게 달그락. level 0~1 */
  tick(level: number) {
    const freq = 1700 + Math.random() * 1500;
    this._tone('triangle', freq, freq * 0.8, 0.03, 0.02 + level * 0.06);
  }

  /** 어둠 속의 웃음소리. 으, 하하하하 */
  laugh() {
    this._tone('sawtooth', 105, 150, 0.4, 0.4);
    for (let i = 0; i < 6; i++) {
      this._tone('sawtooth', 235 - i * 14, 120 - i * 6, 0.19, 0.42, 0.42 + i * 0.21);
      this._tone('sine', 118 - i * 7, 60, 0.2, 0.6, 0.42 + i * 0.21);
    }
  }

  /** 컵 속에서 와르르 */
  rattle() {
    this._burst(2200 + Math.random() * 2200, 0.05, 0.45);
    this._tone('triangle', 900 + Math.random() * 900, 600, 0.05, 0.14);
  }

  /** 컵을 들어 올리며 숨을 참는다: 위이잉 */
  lift() {
    this._tone('sine', 130, 620, 0.72, 0.28);
    this._tone('triangle', 65, 310, 0.72, 0.22);
  }

  /** 출발 신호총: 땅- */
  bang() {
    this._burst(4000, 0.5, 1, 'lowpass', 200);
    this._tone('square', 700, 60, 0.12, 0.5);
    this._tone('sine', 180, 40, 0.4, 0.9);
  }

  /** 아래 구멍이 열릴 때: 드르르륵 */
  rumble() {
    this._burst(160, 1.4, 0.9, 'lowpass', 60);
    for (let i = 0; i < 9; i++) this._tone('square', 95, 60, 0.07, 0.16, i * 0.13);
  }

  /** 불빛이 위아래를 오갈 때: 띡. 급해질수록 높게 */
  blink(level: number) {
    this._tone('square', 330 + level * 330, 330 + level * 330, 0.05, 0.1);
  }

  /** 구멍이 닫힐 때: 철컹 */
  shut() {
    this._tone('sine', 140, 45, 0.25, 0.9);
    this._burst(1400, 0.12, 0.5, 'bandpass', 500);
    this._tone('triangle', 620, 380, 0.18, 0.2);
  }

  /** 발사대: 뿅 */
  launch() {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    if (now - this._lastHit < 0.05) return;
    this._lastHit = now;
    this._tone('sine', 220, 950, 0.16, 0.3);
  }

  /** 위로 튀어나가 버릴 때: 휘이익 올라갔다가 힘없이 떨어진다. */
  fly() {
    // 확대 중에 다른 소리를 낮춰도 이것은 들려야 한다.
    this._tone('sine', 450, 1900, 0.4, 0.16, 0, this._master);
    this._tone('sine', 1900, 160, 0.9, 0.16, 0.4, this._master);
  }

  /** 경주 배경 음악의 한 박. 오락실처럼 네모난 소리로 달린다. */
  beat(step: number, hot: boolean) {
    const root = [110, 110, 87.3, 98][Math.floor(step / 16) % 4] * (hot ? 1.122 : 1);
    if (step % 2 === 0) this._tone('square', step % 4 ? root * 2 : root, step % 4 ? root * 2 : root, 0.1, 0.1);
    const tune = [4, 0, 5, 6, 0, 5, 4, 0, 6, 0, 8, 6, 5, 0, 4, 5][step % 16];
    if (tune) this._tone('square', root * tune, root * tune, 0.08, 0.045);
    if (step % 4 === 2) this._burst(6000, 0.03, 0.12, 'highpass');
  }

  /** 중계 글자가 찍힐 때: 톡톡톡 */
  blip() {
    this._tone('square', 520 + Math.random() * 120, 480, 0.025, 0.035);
  }

  /** 1위가 바뀔 때. 단계가 높을수록 화려하다. */
  crown(level: number) {
    [660, 880, 1175, 1568]
      .slice(0, level + 1)
      .forEach((freq, i) => this._tone('square', freq, freq, 0.1, 0.09, i * 0.07));
  }

  /** 번개: 찌지직 */
  zap() {
    this._burst(5200, 0.3, 0.9, 'highpass', 900);
    this._tone('sawtooth', 1900, 60, 0.3, 0.3);
  }

  /** 공룡: 크아앙 */
  roar() {
    this._tone('sawtooth', 210, 62, 0.75, 0.45);
    this._tone('square', 148, 48, 0.8, 0.22);
    this._burst(700, 0.7, 0.5, 'lowpass', 160);
  }

  /** 기차: 빠아앙 */
  horn() {
    [311, 370, 466].forEach((freq) => {
      this._tone('sawtooth', freq, freq, 0.28, 0.13);
      this._tone('sawtooth', freq, freq * 0.98, 0.7, 0.13, 0.34);
    });
  }

  /** 행성이 떨어진다: 슈우우 */
  whistle() {
    this._tone('sine', 1900, 180, 1.6, 0.25);
  }

  /** 넘어질 때: 삐끗 */
  slip() {
    this._tone('square', 680, 210, 0.16, 0.08);
  }

  /** 관중: 와아아 */
  cheer(volume = 0.35) {
    this._burst(1100, 1.5, volume, 'bandpass', 1700);
  }

  banner() {
    this._burst(500, 0.35, 0.35, 'bandpass', 3500);
  }

  /** 칼을 쥐는 소리 */
  sheen() {
    this._tone('triangle', 1900, 2700, 0.5, 0.16, 0, this._master);
    this._tone('sine', 3800, 4100, 0.7, 0.07, 0.05, this._master);
  }

  /** 한 번에 베고 지나가는 소리. 다른 소리가 죽어 있어도 들려야 한다. */
  slash() {
    this._tone('sawtooth', 2600, 180, 0.16, 0.22, 0, this._master);
    this._tone('triangle', 3100, 2950, 0.9, 0.16, 0.05, this._master);
    this._tone('sine', 4650, 4500, 1.1, 0.08, 0.06, this._master);
  }

  /** 터지기 직전의 정적. 이미 울리던 것까지 끊는다. false 로 반드시 되돌린다. */
  cut(on: boolean) {
    if (!this._ctx) return;
    this._master.disconnect();
    if (!on) this._master.connect(this._ctx.destination);
  }

  /** 붙은 몸이 떡처럼 늘어난다: 쭈욱. pitch 는 1 부터 급해질수록 커진다. */
  stretch(pitch: number, length: number) {
    this._tone('sine', 190 * pitch, 560 * pitch, length, 0.34);
  }

  /** 늘어난 떡이 끊긴다: 뽁 */
  pop(pitch: number) {
    this._tone('sine', 420 * pitch, 1100 * pitch, 0.05, 0.4);
    this._tone('sine', 1000 * pitch, 240 * pitch, 0.1, 0.3, 0.04);
  }

  /** 사람끼리 말랑하게 부딪힌다: 톡 */
  bump() {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    if (now - this._lastBump < 0.08) return;
    this._lastBump = now;
    this._tone('sine', 230 + Math.random() * 60, 110, 0.06, 0.1);
  }

  /** 판 테두리가 무너진다: 우르르 */
  shrink() {
    this._burst(150, 0.8, 0.6, 'lowpass', 55);
    this._tone('sine', 70, 34, 0.7, 0.5);
  }

  /** 얄밉게 버틴다: 으흥~ */
  smug() {
    this._tone('triangle', 390, 350, 0.16, 0.26);
    this._tone('triangle', 490, 660, 0.34, 0.3, 0.17);
  }

  /** 심지 타는 소리. 작게 */
  fizz() {
    this._burst(5000 + Math.random() * 3000, 0.04, 0.05, 'highpass');
  }

  /** 폭탄은 타격음에 낮은 울림을 겹친다. */
  blast() {
    // 짧고 굵게. 꼬리가 길면 터지는 순간이 늘어진다.
    this._tone('sine', 170, 30, 0.28, 1);
    this._burst(1400, 0.24, 1, 'lowpass', 90);
    this._tone('sine', 80, 26, 0.4, 1, 0, this._master);
  }

  /** 못: 팅. 촘촘하므로 솎는다 */
  ting(volume: number) {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    if (now - this._lastTing < 0.03) return;
    this._lastTing = now;
    const freq = 2300 + Math.random() * 1400;
    this._tone('triangle', freq, freq * 0.9, 0.04, volume);
  }

  /** 범퍼: 통 */
  thunk() {
    this._tone('sine', 330, 170, 0.09, 0.2);
  }

  /** 물결 속에서 자글자글. level 0~1 */
  sizzle(level: number) {
    this._burst(500 + Math.random() * 700, 0.1, 0.03 + level * 0.12, 'bandpass');
  }

  /** 바구니에 톡. 개수가 들리면 안 되므로 높이는 살짝 무작위 */
  catchNote() {
    if (!this._ctx) return;
    const now = this._ctx.currentTime;
    if (now - this._lastCatch < 0.04) return;
    this._lastCatch = now;
    const freq = 520 + Math.random() * 180;
    this._tone('sine', freq, freq * 1.25, 0.08, 0.16);
  }

  /** 사다리를 타고 또로로. at 0~1 */
  trickle(at: number) {
    const freq = 1500 - at * 900;
    this._tone('triangle', freq, freq * 0.85, 0.07, 0.09);
  }

  /** 나무 뚜껑: 탁. 정적 속에서도 들린다 */
  clack() {
    this._tone('square', 240, 90, 0.07, 0.25, 0, this._master);
    this._tone('triangle', 720, 300, 0.05, 0.2, 0, this._master);
  }

  /** 금구슬이 튕길 때마다 한 음씩 올라간다 */
  goldPing(step: number) {
    const freq = 880 * 2 ** (Math.min(step, 24) / 12);
    this._tone('sine', freq, freq, 0.35, 0.3, 0, this._master);
    this._tone('triangle', freq * 2, freq * 2, 0.15, 0.08, 0, this._master);
  }

  /** 금구슬이 들어갔다: 짠짠짠 */
  fanfare() {
    [784, 988, 1175, 1568].forEach((freq, i) =>
      this._tone('triangle', freq, freq, i === 3 ? 0.5 : 0.12, 0.3, i * 0.07, this._master)
    );
  }

  /** 숫자가 오를 때마다 도레미. slow 면 띵 하고 길게 */
  tally(step: number, slow: boolean) {
    const n = Math.min(step - 1, 21);
    const freq = 523 * 2 ** (Math.floor(n / 7) * 0.75 + [0, 2, 4, 5, 7, 9, 11][n % 7] / 12);
    this._tone('triangle', freq, freq, slow ? 0.45 : 0.09, 0.26, 0, this._master);
    if (slow) this._tone('sine', freq * 2, freq * 2, 0.6, 0.12, 0, this._master);
  }

  /** 그 사람의 구슬이 다 나왔다: 톡 */
  stop() {
    this._tone('sine', 260, 130, 0.06, 0.16, 0, this._master);
  }

  /** 금구슬이 탑에 얹힌다: 쿵 + 땡. 얹히는 시간(0.35초)에 맞춘다 */
  bonus() {
    this._tone('sine', 150, 40, 0.3, 0.9, 0.35, this._master);
    this._tone('sine', 1568, 1550, 0.7, 0.26, 0.35, this._master);
    this._tone('triangle', 2349, 2349, 0.25, 0.1, 0.35, this._master);
  }

  win() {
    [523, 659, 784, 1047, 1319].forEach((freq, i) => {
      this._tone('triangle', freq, freq, i === 4 ? 0.9 : 0.22, 0.3, 0.25 + i * 0.13);
      this._tone('square', freq / 2, freq / 2, i === 4 ? 0.9 : 0.2, 0.07, 0.25 + i * 0.13);
    });
  }
}
