// 사람마다 다른 색. 색상만 돌리면 스무 명 가운데 열넷이 비슷해 보여서, 밝기와 진하기까지 섞어 서로 가장 먼 색을 골라 두었다.
// 앞에서부터 차례로 쓰므로 인원이 적을수록 더 뚜렷하게 갈린다.
const PALETTE: [number, number, number][] = [
  [0, 90, 52],
  [240, 90, 28],
  [120, 90, 52],
  [204, 90, 52],
  [0, 0, 96],
  [120, 60, 28],
  [294, 90, 52],
  [348, 60, 28],
  [330, 90, 78],
  [258, 90, 52],
  [48, 90, 52],
  [216, 35, 40],
  [162, 35, 64],
  [0, 0, 12],
  [36, 60, 40],
  [318, 35, 52],
  [282, 90, 28],
  [138, 90, 78],
  [288, 90, 40],
  [324, 90, 52],
];

// 사람은 hue 숫자 하나만 들고 다닌다. 소수점 아래가 색표의 번호라, 숫자만으로 어느 색인지 안다.
const TABLE = new Map(PALETTE.map((color, i) => [color[0] + (i + 1) / 100, color]));
const HUES = [...TABLE.keys()];

/** 명단의 index 번째 사람의 hue. shortcut: 21번째부터는 색상만 다르다. 스무 명이 넘는 판이 잦아지면 색표를 늘린다. */
export const hueAt = (index: number, total: number) => HUES[index] ?? (360 / total) * index;

/** 몸 색. 색표에 없는 hue(매칭의 두 팀)는 예전처럼 색상만으로 만든다. add 만큼 밝게, 음수면 어둡게 */
export function colorOf(hue: number, saturation: number, lightness: number, add = 0) {
  const [h, s, l] = TABLE.get(hue) ?? [hue, saturation, lightness];
  return `hsl(${h} ${s}% ${Math.max(4, Math.min(100, l + add))}%)`;
}

/** 글자 색. 어두운 바탕에서는 밝게, 밝은 바탕에서는 어둡게 눌러 읽히게 한다. */
export function inkOf(hue: number, saturation: number, lightness: number) {
  const found = TABLE.get(hue);
  if (!found) return `hsl(${hue} ${saturation}% ${lightness}%)`;
  const [h, s, l] = found;
  return `hsl(${h} ${s}% ${lightness > 55 ? Math.max(l, 66) : Math.min(l, 42)}%)`;
}
