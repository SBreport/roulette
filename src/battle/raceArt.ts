// 경주의 그림. 그림 파일 없이 원과 둥근 상자로 그린다. 길이 단위는 경주 세계의 한 칸이다.

import type { Mood } from './raceWild';

export type Pose =
  | 'run'
  | 'stand'
  | 'air'
  | 'down'
  | 'flat'
  | 'shock'
  | 'ride'
  | 'punch'
  | 'cock'
  | 'smash'
  | 'cheer'
  | 'shove'
  | 'lift'
  | 'grab';

export const INK = '#33262b';
const SKIN = '#ffe0bd';
const FINE = 6; // 미리 그려 두는 그림의 곱기. 크게 다가가도 흐려지지 않을 만큼.

type Ctx = CanvasRenderingContext2D;
/** 미리 그려 둔 그림. width·height 는 세계의 칸 수다. */
export type Art = { image: HTMLCanvasElement; width: number; height: number };

export function canvasOf(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return [canvas, canvas.getContext('2d') as Ctx];
}

export function artOf(width: number, height: number): [Art, Ctx] {
  const [image, ctx] = canvasOf(width * FINE, height * FINE);
  ctx.scale(FINE, FINE);
  return [{ image, width, height }, ctx];
}

export function put(ctx: Ctx, art: Art, x: number, y: number) {
  ctx.drawImage(art.image, x, y, art.width, art.height);
}

/** 원. 가운데가 (cx, cy) 칸이고 반지름은 r 칸 반. */
export function disc(ctx: Ctx, cx: number, cy: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx + 0.5, cy + 0.5, Math.max(0, r + 0.5), 0, Math.PI * 2);
  ctx.fill();
}

/** 모서리가 둥근 상자 */
export function slab(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, round = 1.8) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(round, w / 2, h / 2));
  ctx.fill();
}

export function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 끝이 둥근 선. 팔다리와 꼬리에 쓴다. */
export function line(ctx: Ctx, points: number[], width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

function limb(ctx: Ctx, points: number[], color: string, width = 3.4) {
  line(ctx, points, width + 1.8, INK);
  line(ctx, points, width, color);
}

/** 표정. 미소, 화남, 아픔, 겁먹음, 신남, 지침, 엉엉 욺, 새빨개짐, 얄미움 */
export type Face = 'smile' | 'angry' | 'hurt' | 'scared' | 'joy' | 'worn' | 'cry' | 'blush' | 'smug';

/** 두 눈에서 흐르는 눈물 줄기 */
function drawTears(ctx: Ctx, x: number, eye: number, r: number) {
  for (const [width, color] of [
    [0.3, INK],
    [0.2, '#7fd4ff'],
  ] as const)
    for (const side of [-1, 1])
      line(ctx, [x + side * r * 0.4, eye + r * 0.14, x + side * r * 0.5, eye + r * 0.62], r * width, color);
}

/** 부끄러워 달아오른 얼굴 */
function drawFlush(ctx: Ctx, x: number, y: number, r: number) {
  oval(ctx, x, y, r, r, 'rgba(255, 32, 32, 0.6)');
}

/** 사진은 표정을 바꿀 수 없으므로 만화처럼 기호를 얹는다. */
function drawSign(ctx: Ctx, x: number, y: number, r: number, face: Face) {
  const mark = (points: number[], width: number, color: string) => {
    const at = points.map((v, i) => (i % 2 ? y : x) + v * r);
    line(ctx, at, (width + 0.12) * r, INK);
    line(ctx, at, width * r, color);
  };
  if (face === 'angry') {
    // 이마의 핏대
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      mark(
        [0.62 + sx * 0.3, -0.66 + sy * 0.1, 0.62 + sx * 0.1, -0.66 + sy * 0.1, 0.62 + sx * 0.1, -0.66 + sy * 0.3],
        0.1,
        '#ff3b2f'
      );
  } else if (face === 'hurt') {
    // 부딪힌 별
    for (let i = 0; i < 3; i++) {
      const turn = (i * Math.PI) / 3;
      mark(
        [
          -0.6 - Math.cos(turn) * 0.3,
          -0.62 - Math.sin(turn) * 0.3,
          -0.6 + Math.cos(turn) * 0.3,
          -0.62 + Math.sin(turn) * 0.3,
        ],
        0.1,
        '#ffd23f'
      );
    }
  } else if (face === 'joy') {
    for (const [sx, sy, size] of [
      [0.74, -0.6, 0.26],
      [-0.8, -0.42, 0.18],
    ]) {
      mark([sx - size, sy, sx + size, sy], 0.09, '#fff27a');
      mark([sx, sy - size, sx, sy + size], 0.09, '#fff27a');
    }
  } else if (face === 'cry') drawTears(ctx, x, y, r);
  else if (face === 'smug') {
    // 흥얼거리는 음표
    mark([0.98, -0.5, 0.98, -1.12, 1.26, -0.98], 0.11, '#fff27a');
    oval(ctx, x + r * 0.88, y - r * 0.48, r * 0.18, r * 0.14, INK);
    oval(ctx, x + r * 0.88, y - r * 0.48, r * 0.12, r * 0.09, '#fff27a');
  } else if (face === 'blush') drawFlush(ctx, x, y, r * 0.8);
  else if (face !== 'smile') {
    // 식은땀. 겁먹으면 두 방울
    for (const sx of face === 'scared' ? [0.72, -0.72] : [0.72]) {
      oval(ctx, x + sx * r, y - r * 0.42, r * 0.2, r * 0.27, INK);
      oval(ctx, x + sx * r, y - r * 0.42, r * 0.14, r * 0.21, '#7cc4ff');
    }
  }
}

/** 그려 넣는 얼굴의 눈과 입. 달리는 쪽을 본다. */
function drawFeatures(ctx: Ctx, x: number, eye: number, r: number, face: Face) {
  const at = (...points: number[]) => points.map((v, i) => (i % 2 ? eye : x) + v * r);
  const mouth = (rx: number, ry: number, my: number) => {
    oval(ctx, x, eye + my * r, rx * r, ry * r, INK);
    oval(ctx, x, eye + (my + ry * 0.4) * r, rx * 0.6 * r, ry * 0.45 * r, '#ff7a7a');
  };
  for (const side of [-1, 1]) {
    const ex = side * 0.36;
    if (face === 'hurt')
      line(ctx, at(ex + side * 0.13, -0.13, ex - side * 0.11, 0, ex + side * 0.13, 0.13), r * 0.1, INK);
    else if (face === 'joy') line(ctx, at(ex - 0.14, 0.05, ex, -0.11, ex + 0.14, 0.05), r * 0.1, INK);
    else if (face === 'cry') line(ctx, at(ex - 0.15, -0.02, ex, 0.09, ex + 0.15, -0.02), r * 0.1, INK);
    else if (face === 'worn') line(ctx, at(ex - 0.14, 0, ex + 0.14, 0), r * 0.1, INK);
    else if (face === 'smug') {
      // 반쯤 감은 눈. 눈동자는 옆으로 흘긴다.
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(x + ex * r, eye - r * 0.02, r * 0.15, 0, Math.PI);
      ctx.fill();
      line(ctx, at(ex - 0.19, -0.02, ex + 0.19, -0.02), r * 0.09, INK);
      oval(ctx, x + (ex + 0.07) * r, eye + r * 0.04, r * 0.035, r * 0.035, '#ffffff');
      // 한쪽 눈썹만 치켜뜬다.
      if (side > 0) line(ctx, at(ex - 0.15, -0.29, ex + 0.02, -0.44, ex + 0.18, -0.36), r * 0.09, INK);
      else line(ctx, at(ex - 0.16, -0.19, ex + 0.15, -0.17), r * 0.09, INK);
    } else if (face === 'scared') {
      oval(ctx, x + ex * r, eye - r * 0.04, r * 0.22, r * 0.26, INK);
      oval(ctx, x + ex * r, eye - r * 0.04, r * 0.16, r * 0.2, '#ffffff');
      oval(ctx, x + ex * r, eye - r * 0.02, r * 0.06, r * 0.07, INK);
    } else {
      oval(ctx, x + ex * r, eye, r * 0.115, r * 0.14, INK);
      oval(ctx, x + (ex + 0.03) * r, eye - r * 0.05, r * 0.04, r * 0.05, '#ffffff');
    }
    if (face === 'angry') line(ctx, at(ex + side * 0.2, -0.36, ex - side * 0.16, -0.17), r * 0.12, INK);
    else if (face === 'worn') line(ctx, at(ex + side * 0.16, -0.16, ex - side * 0.12, -0.27), r * 0.07, INK);
    if (face !== 'scared') oval(ctx, x + side * r * 0.52, eye + r * 0.24, r * 0.13, r * 0.08, '#ffab9e');
  }
  if (face === 'cry') {
    drawTears(ctx, x, eye, r);
    mouth(0.22, 0.2, 0.38);
  } else if (face === 'angry') {
    // 악문 이
    slab(ctx, x - r * 0.25, eye + r * 0.2, r * 0.5, r * 0.25, INK, r * 0.08);
    slab(ctx, x - r * 0.19, eye + r * 0.26, r * 0.38, r * 0.13, '#ffffff', r * 0.04);
    line(ctx, at(0, 0.27, 0, 0.38), r * 0.04, INK);
  } else if (face === 'smug') {
    // 한쪽만 올라간 입꼬리
    line(ctx, at(-0.19, 0.33, -0.04, 0.39, 0.12, 0.35, 0.25, 0.2), r * 0.1, INK);
    line(ctx, at(0.2, 0.17, 0.31, 0.24), r * 0.06, INK);
  } else if (face === 'hurt') line(ctx, at(-0.2, 0.36, -0.1, 0.27, 0, 0.36, 0.1, 0.27, 0.2, 0.36), r * 0.09, INK);
  else if (face === 'scared') mouth(0.12, 0.17, 0.4);
  else if (face === 'blush') line(ctx, at(-0.2, 0.32, -0.07, 0.38, 0.07, 0.3, 0.2, 0.36), r * 0.09, INK);
  else if (face === 'worn') mouth(0.17, 0.1, 0.34);
  else if (face === 'joy') mouth(0.21, 0.18, 0.3);
  else {
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.085;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, eye + r * 0.13, r * 0.13, 0.3, Math.PI - 0.3);
    ctx.stroke();
  }
}

/** 얼굴. 사진이 있으면 사진을, 없으면 동그란 얼굴을 그린다. */
export function drawFace(
  ctx: Ctx,
  x: number,
  y: number,
  r: number,
  image: CanvasImageSource | undefined,
  dummy: boolean,
  color: string,
  face: Face = 'smile'
) {
  oval(ctx, x, y, r, r, INK);
  oval(ctx, x, y, r * 0.92, r * 0.92, dummy ? '#8d91a3' : color);
  const inner = r * 0.8;
  if (image && !dummy) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, inner, 0, Math.PI * 2);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, x - inner, y - inner, inner * 2, inner * 2);
    ctx.restore();
    drawSign(ctx, x, y, r, face);
    return;
  }
  oval(ctx, x, y, inner, inner, dummy ? '#c9ccd8' : SKIN);
  if (face === 'blush' && !dummy) drawFlush(ctx, x, y, inner);
  const eye = y + r * 0.06;
  if (dummy) {
    for (const side of [-1, 1]) {
      const ex = x + side * r * 0.36;
      const e = r * 0.12;
      line(ctx, [ex - e, eye - e, ex + e, eye + e], r * 0.1, INK);
      line(ctx, [ex + e, eye - e, ex - e, eye + e], r * 0.1, INK);
    }
    line(ctx, [x - r * 0.14, y + r * 0.42, x + r * 0.14, y + r * 0.42], r * 0.1, INK);
    return;
  }
  // 눈은 멀찍이 떨어뜨리고 조금 낮게.
  drawFeatures(ctx, x + r * 0.08, eye, r, face);
}

export type Look = { color: string; dark: string; image: CanvasImageSource | undefined; dummy: boolean; face?: Face };

const HEAD = 9.6; // 머리 반지름. 키의 3분의 2가 머리다
const HEAD_Y = -17.5;

/** 옆으로 살짝 퍼진 큰 머리 */
function head(ctx: Ctx, x: number, y: number, look: Look, r = HEAD) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.1, 1);
  drawFace(ctx, 0, 0, r, look.image, look.dummy, look.color, look.face);
  ctx.restore();
}

/** 머리에 바로 붙은 작고 통통한 몸. 발밑이 y 다. */
function belly(ctx: Ctx, x: number, y: number, color: string, w = 14, h = 11) {
  slab(ctx, x - w / 2, y - h, w, h, INK, 6);
  slab(ctx, x - w / 2 + 0.9, y - h + 0.9, w - 1.8, h - 1.8, color, 5.2);
}

/** 짧은 다리 둘. stride 는 걸음의 어느 순간인가(라디안). null 이면 가만히 선다. */
export function drawLegs(ctx: Ctx, stride: number | null, dark: string) {
  for (const half of [Math.PI, 0]) {
    const swing = stride === null ? 0 : stride + half;
    const side = half ? -1 : 1;
    const x = stride === null ? side * 3 : side * 1.6 + Math.cos(swing) * 3;
    const up = stride === null ? 0 : Math.max(0, -Math.sin(swing)) * 2.2;
    limb(ctx, [side * 2.2, -3.6, x, -1.9 - up], dark, 3);
  }
}

function arm(ctx: Ctx, points: number[], look: Look) {
  limb(ctx, points, look.dummy ? '#c9ccd8' : SKIN, 2.8);
}

/** 머리만 한 권투 글러브. way 는 주먹이 향하는 쪽 */
function glove(ctx: Ctx, x: number, y: number, way: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(way, Math.abs(way));
  slab(ctx, -14, -6, 9, 12, INK, 2.5);
  slab(ctx, -13, -5, 7, 10, '#ffffff', 2);
  oval(ctx, 0, 0, 11, 10, INK);
  oval(ctx, 0, 0, 9.8, 8.8, '#e0202e');
  oval(ctx, -1, -7, 5.6, 4, INK);
  oval(ctx, -1, -7, 4.5, 2.9, '#ff4a52');
  oval(ctx, 4, -2.5, 3, 2, '#ff9aa0');
  ctx.restore();
}

/** 사람 하나. 발끝이 (0, 0) 이고 오른쪽을 본다. beat 는 걸음걸이가 흘러간 정도. */
export function drawBody(ctx: Ctx, pose: Pose, beat: number, look: Look, legs = true) {
  const { color, dark } = look;
  if (pose === 'flat') {
    // 납작하게 눌린 종잇장
    ctx.save();
    ctx.scale(1.5, 0.26);
    drawBody(ctx, 'stand', 0, look);
    ctx.restore();
    return;
  }
  if (pose === 'down') {
    ctx.save();
    ctx.translate(-13, -8);
    ctx.rotate(Math.PI / 2);
    drawBody(ctx, 'air', 0, look);
    ctx.restore();
    return;
  }
  const running = ['run', 'shove', 'punch', 'cock', 'smash', 'lift', 'grab'].includes(pose);
  if (legs) {
    if (pose === 'ride') limb(ctx, [2, -3, 6.5, -2], dark, 3);
    else if (pose === 'air' || pose === 'shock') {
      limb(ctx, [-2.4, -4, -5, -1], dark, 3);
      limb(ctx, [2.4, -4, 5, -1], dark, 3);
    } else drawLegs(ctx, running ? beat : null, dark);
  }
  // 뒤뚱거리며 달린다.
  ctx.save();
  if (running) {
    ctx.translate(0, -Math.abs(Math.sin(beat)) * 1.3);
    ctx.rotate((pose === 'shove' ? 0.2 : 0.05) + Math.sin(beat) * 0.07);
  }
  const swing = Math.sin(beat) * 2.4;
  // 큰 글러브는 뒤로 잔뜩 당겼다가(cock) 앞으로 내지른다(smash).
  if (pose === 'cock') {
    arm(ctx, [-5, -9, -13, -12], look);
    glove(ctx, -21, -14 + Math.sin(beat * 3) * 0.8, -1);
  } else if (running && pose !== 'lift') arm(ctx, [-5.6, -8, -7.6 - swing * 0.4, -6.4 - swing], look);
  belly(ctx, 0, -2.2, color);
  if (pose === 'lift') {
    arm(ctx, [-6, -9, -12, -17, -8, -29], look);
    arm(ctx, [6, -9, 12, -17, 8, -29], look);
  }
  head(ctx, 0, HEAD_Y, look);
  if (pose === 'smash') {
    arm(ctx, [5, -9, 20, -12], look);
    glove(ctx, 31, -13, 1.35);
  } else if (pose === 'punch') {
    arm(ctx, [5, -8, 11, -9], look);
    oval(ctx, 13.5, -9.4, 4.4, 4.1, INK);
    oval(ctx, 13.5, -9.4, 3.5, 3.2, '#e0202e');
  } else if (pose === 'shove' || pose === 'grab') {
    arm(ctx, [5, -9, 12, -10.5], look);
    arm(ctx, [5, -6.5, 12, -7], look);
  } else if (pose === 'cheer' || pose === 'air' || pose === 'shock') {
    arm(ctx, [-6.4, -9, -10.5, -12.5], look);
    arm(ctx, [6.4, -9, 10.5, -12.5], look);
  } else if (pose !== 'lift') arm(ctx, [5.6, -8, 7.4 + swing * 0.4, -6.4 + swing], look);
  if (pose === 'shock') {
    // 번개를 맞으면 까맣게 탄다.
    ctx.globalAlpha *= 0.62;
    oval(ctx, 0, HEAD_Y, HEAD * 1.1, HEAD, Math.floor(beat) % 2 ? '#fff27a' : '#1c1830');
  }
  ctx.restore();
}

/** 결승선 앞의 딴짓과 그물 */
export function drawGoof(ctx: Ctx, kind: Mood, look: Look, clock: number): boolean {
  switch (kind) {
    case 'yield':
      // 허리를 굽히고 손으로 길을 권한다.
      ctx.save();
      ctx.rotate(0.12 + Math.sin(clock * 5) * 0.08);
      drawBody(ctx, 'stand', 0, look);
      arm(ctx, [6, -8, 11, -7, 16 + Math.sin(clock * 5) * 2, -9], look);
      ctx.restore();
      return true;
    case 'selfie':
      ctx.save();
      ctx.scale(-1, 1);
      drawBody(ctx, 'stand', 0, look);
      arm(ctx, [6, -8, 13, -15, 15, -22], look);
      slab(ctx, 12.5, -30, 6, 9.5, INK, 1.4);
      slab(ctx, 13.3, -29.2, 4.4, 7.4, '#9fe0f5', 0.8);
      if (clock % 0.7 < 0.1) oval(ctx, 15, -27, 7, 7, 'rgba(255,255,255,0.85)');
      ctx.restore();
      return true;
    case 'shoe':
      ctx.save();
      ctx.scale(1.08, 0.8);
      ctx.rotate(0.16);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      arm(ctx, [5, -5, 6.5 + Math.sin(clock * 14) * 1.6, -2], look);
      return true;
    case 'speech':
      drawBody(ctx, 'stand', 0, look);
      line(ctx, [8.6, -4, 8.2, -10], 2, INK);
      oval(ctx, 8, -11.6, 2.5, 2.7, '#5f6580');
      arm(ctx, [6, -7, 8.6, -6], look);
      return true;
    case 'scoop': {
      // 허리를 굽혀 두 팔로 번갈아 쓸어 담는다.
      const dig = Math.sin(clock * 15);
      ctx.save();
      ctx.scale(1, 0.86);
      ctx.rotate(0.22 + dig * 0.07);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      arm(ctx, [5, -7, 11, -5, 14 + dig * 3, -1], look);
      arm(ctx, [-2, -6, 6, -3, 10 - dig * 3, 0], look);
      slab(ctx, 11 + dig * 3, -5, 9, 5, '#7fce8a', 1);
      return true;
    }
    case 'shy':
      ctx.save();
      ctx.rotate(Math.sin(clock * 5) * 0.06);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      arm(ctx, [6, -8, 9, -11, 6.5, -14], look);
      // 머리에서 김이 난다.
      for (let k = 0; k < 4; k++) {
        const t = (clock * 1.1 + k / 4) % 1;
        const size = 2 + t * 3.4;
        oval(
          ctx,
          (k % 2 ? 6 : -6) + Math.sin(clock * 6 + k) * 2,
          -28 - t * 16,
          size,
          size,
          `rgba(255, 255, 255, ${0.9 - t * 0.8})`
        );
      }
      return true;
    case 'watch':
      // 까치발로 들썩이며 구경한다.
      ctx.save();
      ctx.translate(0, -Math.abs(Math.sin(clock * 7)) * 2.4);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      return true;
    case 'cry':
      ctx.save();
      ctx.scale(1.06, 0.76);
      ctx.translate(0, Math.sin(clock * 16) * 0.5);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      for (const side of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const t = (clock * 1.5 + k / 3) % 1;
          oval(ctx, side * (6 + t * 9), -15 - Math.sin(t * Math.PI) * 6 + t * 13, 1.5, 2, '#7fd4ff');
        }
      return true;
    case 'chant':
      // 두 손을 모으고 뭔가를 외운다.
      ctx.save();
      ctx.translate(Math.sin(clock * 40) * 0.5, 0);
      drawBody(ctx, 'stand', 0, look);
      arm(ctx, [-5, -8, -1, -9, 3, -12], look);
      arm(ctx, [6, -8, 7, -9, 3.6, -12], look);
      line(ctx, [3, -12, 3, -17], 2, '#ffe0bd');
      ctx.restore();
      return true;
    case 'poke':
      // 검지와 중지를 이마에 댄다.
      drawBody(ctx, 'stand', 0, look);
      arm(ctx, [6, -8, 12, -13, 5, -24], look);
      line(ctx, [5, -24, 2, -27], 2, '#ffe0bd');
      return true;
    case 'lend':
      // 두 손을 들고 기운을 빼앗긴다.
      drawBody(ctx, 'cheer', 0, look);
      for (const k of [0, 1, 2]) {
        const up = (clock * 1.4 + k / 3) % 1;
        oval(ctx, Math.sin(k * 3 + clock) * 9, -30 - up * 26, 2.4 * (1 - up) + 0.6, 2.4 * (1 - up) + 0.6, '#9fe8ff');
      }
      return true;
    case 'net':
      ctx.save();
      ctx.translate(Math.sin(clock * 22) * 0.8, 0);
      drawBody(ctx, 'stand', 0, look);
      ctx.restore();
      for (let i = -2; i <= 2; i++) {
        line(ctx, [i * 5, -30 + Math.abs(i) * 2.4, i * 6.6, 1], 0.8, '#f3ead2');
        line(ctx, [-13, -15 + i * 6.4, 13, -15 + i * 6.4], 0.8, '#f3ead2');
      }
      return true;
    default:
      return false;
  }
}

/** 막판 필살기. (0, 0) 은 맨 앞의 발끝. age 는 시작하고 지난 시간, beat 는 걸음. */
export function drawStunt(ctx: Ctx, kind: Mood, beat: number, look: Look, age: number, clock: number): boolean {
  const { color, dark } = look;
  const grow = Math.min(1, age * 9); // 눈 깜짝할 새 변한다
  const turn = (angle: number, y: number, draw: () => void) => {
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(angle);
    ctx.translate(0, -y);
    draw();
    ctx.restore();
  };
  switch (kind) {
    case 'draw': {
      // 몸을 낮추고 허리의 칼자루를 쥔다.
      ctx.save();
      ctx.scale(1.06, 0.88);
      ctx.rotate(0.14);
      line(ctx, [7, -8, -17, -2], 4.4, INK);
      line(ctx, [6, -7.8, -16, -2.3], 2.6, '#c2283a');
      drawBody(ctx, 'stand', 0, look);
      line(ctx, [5, -7.4, 12, -9.4], 4, INK);
      line(ctx, [5.4, -7.5, 11.6, -9.2], 2.2, '#ffd23f');
      arm(ctx, [-4, -7, 3, -5.5, 8, -8], look);
      ctx.restore();
      const glint = Math.max(0, Math.sin(clock * 9));
      line(ctx, [12 - 6 * glint, -10, 12 + 6 * glint, -10], 1.2, '#ffffff');
      line(ctx, [12, -10 - 6 * glint, 12, -10 + 6 * glint], 1.2, '#ffffff');
      return true;
    }
    case 'sheath':
      // 지나간 뒤, 칼을 앞으로 뻗은 채 멈춘다.
      ctx.save();
      ctx.rotate(0.2);
      drawBody(ctx, 'shove', 0.4, look);
      line(ctx, [12, -9, 36, -13], 4, INK);
      line(ctx, [13, -9.2, 35, -12.8], 2.2, '#f4f8ff');
      line(ctx, [12, -12.5, 13, -5.5], 2.6, '#ffd23f');
      ctx.restore();
      return true;
    case 'neck': {
      // 머리가 앞이고 몸은 한참 뒤에서 뛴다.
      const long = 58 * grow;
      ctx.save();
      ctx.translate(-long, 0);
      drawLegs(ctx, beat, dark);
      belly(ctx, 0, -2.2, color);
      ctx.restore();
      const neck: number[] = [];
      for (let i = 0; i <= 14; i++) {
        const k = i / 14;
        neck.push(-long * (1 - k), -9 - 13 * Math.sin((k * Math.PI) / 2) + Math.sin(clock * 9 - i * 0.7) * 2.6 * k);
      }
      line(ctx, neck, 8, INK);
      line(ctx, neck, 6.2, look.dummy ? '#c9ccd8' : SKIN);
      head(ctx, 0, neck[neck.length - 1], look);
      return true;
    }
    case 'long': {
      const long = 74 * grow;
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate((-long * i) / 4, 0);
        drawLegs(ctx, beat + i * 1.1, dark);
        ctx.restore();
      }
      slab(ctx, -long - 7, -13.2, long + 14, 11, INK, 6);
      slab(ctx, -long - 6.1, -12.3, long + 12.2, 9.2, color, 5.2);
      for (let i = 1; i < 9; i++) line(ctx, [(-long * i) / 9, -11.4, (-long * i) / 9, -4], 0.8, dark);
      head(ctx, 0, HEAD_Y, look);
      return true;
    }
    case 'legs': {
      const high = 56 * grow;
      for (const half of [Math.PI, 0]) {
        const swing = beat * 0.55 + half;
        const foot = Math.cos(swing) * 27 * grow;
        const up = Math.max(0, -Math.sin(swing)) * 15 * grow;
        limb(ctx, [half ? -2 : 2, -4 - high, foot * 0.5 + 5 * grow, -high * 0.55 - up, foot, -1.9 - up], dark, 3.2);
      }
      ctx.save();
      ctx.translate(0, -high);
      drawBody(ctx, 'run', beat * 0.55, look, false);
      ctx.restore();
      return true;
    }
    case 'paws': {
      const gallop = Math.sin(beat);
      for (const [x, half] of [
        [-15, 0.6],
        [-11, 0],
        [0, 3],
        [4, 2.4],
      ])
        limb(ctx, [x, -5, x + Math.cos(beat + half) * 6, -1.9 - Math.max(0, -Math.sin(beat + half)) * 3], dark, 3);
      turn(gallop * 0.08, -8, () => {
        slab(ctx, -20, -14, 26, 11, INK, 6);
        slab(ctx, -19.1, -13.1, 24.2, 9.2, color, 5.2);
        head(ctx, 6, -16, look);
      });
      return true;
    }
    case 'hands':
      ctx.save();
      ctx.translate(0, -26);
      ctx.scale(1, -1);
      for (const side of [-1, 1]) limb(ctx, [side * 2.4, -2, side * 3 + Math.sin(beat * 0.6 + side) * 3, 2.5], dark, 3);
      belly(ctx, 0, -2.2, color);
      ctx.restore();
      for (const half of [0, Math.PI])
        arm(ctx, [half ? -6 : 6, -17, (half ? -10 : 10) + Math.cos(beat + half) * 4, -1.8], look);
      ctx.save();
      ctx.translate(0, -9.6);
      ctx.scale(1, -1);
      head(ctx, 0, 0, look);
      ctx.restore();
      return true;
    case 'rotor': {
      const lift = 24 * grow + Math.sin(clock * 6) * 2;
      ctx.save();
      ctx.translate(0, -lift);
      ctx.save();
      ctx.translate(0, -26);
      ctx.scale(1, -1);
      belly(ctx, 0, -2.2, color);
      ctx.restore();
      const spread = Math.cos(clock * 38) * 26;
      limb(ctx, [0, -25, spread, -28], dark, 3);
      limb(ctx, [0, -25, -spread, -28], dark, 3);
      ctx.globalAlpha *= 0.3;
      oval(ctx, 0, -28, 28, 4, '#ffffff');
      ctx.globalAlpha /= 0.3;
      ctx.translate(0, -10);
      ctx.scale(1, -1);
      head(ctx, 0, 0, look);
      ctx.restore();
      return true;
    }
    case 'head': {
      // 몸은 뒤에서 머리를 찾으며 뛰어온다.
      ctx.save();
      ctx.translate(-46 * grow, 0);
      drawLegs(ctx, beat, dark);
      belly(ctx, 0, -2.2, color);
      arm(ctx, [5, -9, 12, -12 + Math.sin(clock * 12) * 2], look);
      arm(ctx, [3, -7, 11, -7 - Math.sin(clock * 12) * 2], look);
      ctx.restore();
      turn(clock * 11, -14, () => head(ctx, 0, -14, look, 14));
      return true;
    }
    case 'halves': {
      ctx.save();
      drawLegs(ctx, beat * 1.3, dark);
      belly(ctx, 0, -2.2, dark, 13, 6);
      ctx.restore();
      ctx.save();
      ctx.translate(-30 * grow, -8 - Math.abs(Math.sin(beat * 0.5)) * 7);
      belly(ctx, 0, -2.2, color, 14, 9);
      arm(ctx, [5, -8, 13, -10], look);
      arm(ctx, [5, -6, 13, -5], look);
      head(ctx, 0, HEAD_Y + 1, look);
      ctx.restore();
      return true;
    }
    case 'mole': {
      for (let i = 4; i > 0; i--) oval(ctx, -i * 11, -1.5, 9 - i, 4 - i * 0.5, '#94693a');
      oval(ctx, 0, -3.5, 14.5, 10.5, INK);
      oval(ctx, 0, -3.2, 13.6, 9.6, '#a97843');
      oval(ctx, -3, -6, 7, 4, '#c2914f');
      // 가끔 눈만 내민다.
      if (Math.sin(clock * 3) > -0.2) {
        head(ctx, 0, -11, look, 6.6);
        oval(ctx, 0, -5.2, 12, 5, '#a97843');
      }
      return true;
    }
    case 'swim': {
      const roll = beat * 0.8;
      // 땅이 물처럼 출렁이고 물방울이 튄다.
      for (const [wide, tint] of [
        [40, '#3f8fd8'],
        [31, '#7cc4ff'],
      ] as const)
        oval(ctx, -5, -1.5, wide + Math.sin(clock * 9) * 3, wide * 0.2, tint);
      for (let i = 0; i < 7; i++) {
        const t = (clock * 1.7 + i / 7) % 1;
        oval(ctx, 12 - t * 46 + (i % 3) * 5, -4 - Math.sin(t * Math.PI) * (16 + (i % 3) * 9), 2.4, 2.8, '#7cc4ff');
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(-40, -60, 80, 57);
      ctx.clip();
      for (const half of [Math.PI, 0]) {
        const reach = roll + half;
        arm(ctx, [2, -7, 2 + Math.cos(reach) * 16, -5 - Math.sin(reach) * 15], look);
        if (half) head(ctx, 0, -11, look);
      }
      belly(ctx, -14, -1, color, 15, 8);
      limb(ctx, [-20, -4, -26, -5 - Math.sin(clock * 20) * 4], dark, 3);
      ctx.restore();
      oval(ctx, -5, -2.5, 23, 2.6, '#7cc4ff');
      oval(ctx, 14, -4, 3.4, 3, '#d3f1ff');
      return true;
    }
    case 'nap': {
      // 베개를 베고 누운 채 미끄러진다.
      slab(ctx, -28, -5, 44, 6, INK, 3);
      slab(ctx, -27, -4.2, 42, 4.4, '#7fb4ff', 2.2);
      slab(ctx, 2, -11, 15, 8, INK, 4);
      slab(ctx, 2.9, -10.1, 13.2, 6.2, '#ffffff', 3.2);
      turn(Math.PI / 2, -9, () => {
        belly(ctx, 2, 8, color, 13, 14);
        head(ctx, 1, -14.5, look);
      });
      limb(ctx, [-20, -8, -25, -8], dark, 3);
      const rise = (clock * 16) % 16;
      line(ctx, [6, -26 - rise, 11, -26 - rise, 6, -20.5 - rise, 11, -20.5 - rise], 1.3, '#ffffff');
      return true;
    }
    case 'rocket': {
      const flame = 13 + Math.sin(clock * 50) * 5;
      ctx.save();
      ctx.translate(0, -8 - Math.sin(clock * 13) * 2);
      line(ctx, [-19, -9, -19 - flame, -9], 8, '#ff8a3c');
      line(ctx, [-19, -9, -19 - flame * 0.6, -9], 4.4, '#fff27a');
      slab(ctx, -20, -15, 26, 12, INK, 6);
      slab(ctx, -19, -14, 24, 10, '#e0402e', 5);
      slab(ctx, -13, -14, 4, 10, '#ffffff', 1);
      turn(0.55, -10, () => drawBody(ctx, 'air', 0, look));
      ctx.restore();
      return true;
    }
    case 'windup': {
      const swing = Math.sin(beat * 1.2);
      ctx.save();
      ctx.translate(-9, -9);
      ctx.scale(1, Math.cos(clock * 9));
      line(ctx, [0, 0, -6, 0], 3.4, INK);
      for (const side of [-1, 1]) {
        oval(ctx, -9, side * 4.4, 3.6, 4.8, INK);
        oval(ctx, -9, side * 4.4, 2.5, 3.6, '#ffd23f');
      }
      ctx.restore();
      turn(swing * 0.22, 0, () => drawBody(ctx, 'stand', 0, look));
      return true;
    }
    case 'wheels': {
      ctx.save();
      ctx.translate(0, -9 - Math.abs(Math.sin(clock * 20)) * 0.8);
      drawBody(ctx, 'grab', 0, look, false);
      ctx.restore();
      for (const x of [-7, 8]) {
        oval(ctx, x, -6.2, 6.6, 6.6, INK);
        oval(ctx, x, -6.2, 4, 4, '#dfe3ee');
        const spin = clock * 26;
        for (const at of [0, Math.PI / 2])
          line(
            ctx,
            [
              x - Math.cos(spin + at) * 3.6,
              -6.2 - Math.sin(spin + at) * 3.6,
              x + Math.cos(spin + at) * 3.6,
              -6.2 + Math.sin(spin + at) * 3.6,
            ],
            1.2,
            dark
          );
      }
      return true;
    }
    case 'clones':
      for (const [x, y, k] of [
        [-24, -7, 1],
        [-20, 6, 2],
        [-46, -3, 3],
        [-42, 9, 4],
        [0, 0, 0],
      ]) {
        ctx.save();
        ctx.translate(x * grow, y * grow);
        drawBody(ctx, 'run', beat + k, look);
        ctx.restore();
      }
      return true;
    case 'plane': {
      ctx.save();
      ctx.translate(0, -24 - Math.sin(clock * 5) * 5);
      ctx.rotate(Math.sin(clock * 5) * 0.12);
      const wing = (points: number[], fill: string) => {
        line(ctx, [...points, points[0], points[1]], 1.8, INK);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      wing([22, 0, -22, -13, -14, 1], '#ffffff');
      wing([22, 0, -14, 1, -20, 9], '#cfd6e6');
      wing([22, 0, -14, 1, -12, 11], '#ffffff');
      ctx.restore();
      ctx.save();
      ctx.translate(0, -24 - Math.sin(clock * 5) * 5);
      head(ctx, -3, -4, look, 7.6);
      ctx.restore();
      return true;
    }
    case 'balloon': {
      age %= 3;
      const big = age < 0.9 ? 1 + age * 1.1 : Math.max(1, 2 - (age - 0.9) * 0.4);
      ctx.save();
      if (age > 0.9) {
        ctx.translate(0, -14);
        ctx.rotate(Math.sin(clock * 17) * 0.8);
        line(ctx, [-12, 4, -26, 7], 5, 'rgba(255,255,255,0.7)');
        line(ctx, [-12, 0, -22, -2], 3, 'rgba(255,255,255,0.6)');
      }
      ctx.scale(big, big);
      if (age > 0.9) ctx.translate(0, 14);
      drawBody(ctx, 'air', 0, look);
      ctx.restore();
      return true;
    }
    case 'sling': {
      age %= 1.7;
      const reach = age < 0.9 ? 130 * Math.min(1, age * 1.5) : Math.max(8, 130 - (age - 0.9) * 420);
      arm(ctx, [4, -8, reach * 0.5, -10 - (age < 0.9 ? 0 : Math.sin(clock * 50) * 2), reach, -6], look);
      oval(ctx, reach, -5, 4.4, 4.6, INK);
      oval(ctx, reach, -5, 3.5, 3.7, SKIN);
      turn(age < 0.9 ? -0.25 : 0.5, 0, () => drawBody(ctx, age < 0.9 ? 'stand' : 'air', beat, look));
      return true;
    }
    case 'moonwalk':
      ctx.save();
      ctx.scale(-1, 1);
      turn(-0.12 + Math.sin(beat * 0.5) * 0.06, 0, () => drawBody(ctx, 'run', -beat * 0.6, look));
      slab(ctx, -11, -30.5, 22, 3, INK, 1.4);
      slab(ctx, -7, -35, 14, 6, INK, 2.4);
      ctx.restore();
      return true;
    case 'disco': {
      // 정면을 보고 엉덩이를 흔들며 두 팔을 번갈아 찌른다. 발은 그대로인데 몸만 앞으로 간다.
      const step = Math.floor(clock * 4.5) % 2 ? 1 : -1;
      const sway = Math.sin(clock * 14);
      ctx.save();
      ctx.scale(step, 1);
      ctx.translate(0, -Math.abs(sway) * 4);
      turn(sway * 0.16, 0, () => {
        for (const side of [-1, 1]) limb(ctx, [side * 3, -4, side * (5 + sway * 2), -1.9], dark, 3.2);
        belly(ctx, sway * 2.5, -2.2, color);
        head(ctx, 0, HEAD_Y, look);
        arm(ctx, [6, -9, 12, -16, 17, -30], look);
        arm(ctx, [-6, -8, -13, -9, -9, -4], look);
      });
      ctx.restore();
      return true;
    }
    default:
      return false;
  }
}

/** 검은 테를 두른다. 어느 배경에서도 모양이 살아난다. */
export function outlined(source: Art): Art {
  const [art, ctx] = artOf(source.width + 2, source.height + 2);
  for (let i = 0; i < 16; i++) {
    const turn = (i / 16) * Math.PI * 2;
    put(ctx, source, 1 + Math.cos(turn), 1 + Math.sin(turn));
  }
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, art.width, art.height);
  ctx.globalCompositeOperation = 'source-over';
  put(ctx, source, 1, 1);
  return art;
}

/** 공룡. 발끝이 (0, 0), 등에 사람이 앉는다. */
export function drawDino(ctx: Ctx, beat: number) {
  const green = '#4fb84a';
  const leg = (x: number, half: number) => {
    const swing = Math.cos(beat + half) * 4;
    const up = Math.max(0, -Math.sin(beat + half)) * 3;
    limb(ctx, [x, -9, x + swing * 0.4 - 1, -5 - up * 0.5, x + swing, -1.4 - up], green, 3.4);
    oval(ctx, x + swing + 1.4, -1 - up, 3, 1.6, INK);
  };
  leg(-3, Math.PI);
  const shape = (color: string, grow: number) => {
    line(ctx, [-6, -11, -13, -13, -18, -18], 4 + grow, color);
    oval(ctx, -2, -12, 9 + grow / 2, 6.4 + grow / 2, color);
    line(ctx, [4, -14, 7, -20], 7 + grow, color);
    slab(ctx, 2.6 - grow / 2, -28 - grow / 2, 14.5 + grow, 9 + grow, color, 4.2);
  };
  shape(INK, 2);
  shape(green, 0);
  oval(ctx, 1, -9.6, 5.4, 3.4, '#bfe8a0');
  leg(1.5, 0);
  limb(ctx, [6, -13, 9.5, -12], green, 1.6);
  slab(ctx, 9, -21.6, 8, 1.5, '#a3242c', 0.7);
  for (let i = 0; i < 3; i++) slab(ctx, 10 + i * 2.4, -21.8, 1.2, 1.3, '#ffffff', 0.4);
  oval(ctx, 8, -25, 1.9, 1.9, '#ffffff');
  oval(ctx, 8.6, -25, 0.9, 1.1, INK);
}

export function makeTrain() {
  return [0, 1].map((frame) => {
    const [art, ctx] = artOf(92, 40);
    const box = (x: number, y: number, w: number, h: number, fill: string) => slab(ctx, x, y, w, h, fill, 2.4);
    // 객차
    box(2, 9, 36, 23, '#c23b3b');
    box(2, 9, 36, 4, '#7d2230');
    for (let x = 6; x < 34; x += 10) box(x, 16, 7, 7, '#ffe9a8');
    box(36, 27, 9, 3, '#33304a');
    // 기관차
    box(43, 6, 18, 26, '#3c5fb0');
    box(41, 5, 22, 4, '#24386e');
    box(47, 12, 9, 8, '#ffe9a8');
    box(58, 15, 27, 17, '#4a74d0');
    box(60, 16, 23, 3, '#7fa3ee');
    box(74, 5, 6, 12, '#24386e');
    box(72, 3, 10, 4, '#ffcc4d');
    box(83, 18, 5, 12, '#ffcc4d');
    box(84, 28, 8, 5, '#8b8fa5');
    [8, 20, 32, 48, 62, 76].forEach((x, i) => {
      disc(ctx, x, 34, 5, '#24203a');
      disc(ctx, x, 34, 3, '#9aa0b8');
      const turn = ((frame + i) % 2) * (Math.PI / 2);
      line(ctx, [x + 0.5, 34.5, x + 0.5 + Math.cos(turn) * 2.6, 34.5 + Math.sin(turn) * 2.6], 1, '#24203a');
    });
    return outlined(art);
  });
}

export function makePlanet() {
  const [art, ctx] = artOf(62, 62);
  disc(ctx, 31, 31, 25, '#b0552e');
  ctx.globalCompositeOperation = 'source-atop';
  disc(ctx, 24, 22, 22, '#e58a45');
  disc(ctx, 18, 16, 12, '#ffbf6b');
  [
    [38, 24, 5],
    [22, 36, 6],
    [42, 42, 4],
    [28, 18, 3],
  ].forEach(([x, y, r]) => {
    disc(ctx, x, y, r, '#8a3d22');
    disc(ctx, x + 1, y + 1, r - 1.5, '#c9693a');
  });
  return outlined(art);
}

export function makeCloud() {
  const [art, ctx] = artOf(38, 18);
  [
    [10, 11, 6],
    [19, 8, 7],
    [28, 11, 6],
  ].forEach(([x, y, r]) => disc(ctx, x, y, r, '#565a78'));
  [
    [9, 9, 4],
    [18, 6, 5],
  ].forEach(([x, y, r]) => disc(ctx, x, y, r, '#8489ab'));
  return outlined(art);
}
