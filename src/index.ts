import { hueAt, inkOf } from './colors';
import './localization';
import options from './options';
import { Roulette } from './roulette';

// 자리·매칭 화면의 글자도 구슬과 같은 색을 쓴다.
(window as any).colors = { hueAt, inkOf };

const roulette = new Roulette();

(window as any).roulette = roulette;
// 듀얼 모드가 두 번째 판을 띄울 때 쓴다. 미리 만들면 wasm 과 캔버스를 하나 더 들고 있게 된다.
(window as any).createRoulette = () => new Roulette();
(window as any).options = options;

// 직원 캐릭터. avatars/ 는 git 에 올리지 않으므로(공개 저장소) 로컬 앱에만 있고, 웹에서는 404 가 정상이다.
(async () => {
  const response = await fetch('avatars/index.json').catch(() => null);
  if (!response?.ok) return;
  const files: Record<string, string> = await response.json();
  for (const [name, file] of Object.entries(files)) {
    const image = new Image();
    image.onload = () => {
      // 얼굴이 있는 위쪽 가운데를 정사각으로 잘라 원으로 만든다.
      const size = 192;
      const side = image.width * 0.72;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(image, (image.width - side) / 2, image.height * 0.04, side, side, 0, 0, size, size);
      roulette.setAvatar(name, canvas);
      document.dispatchEvent(new Event('avatar-ready'));
    };
    image.src = `avatars/${encodeURIComponent(file)}`;
  }
})();
