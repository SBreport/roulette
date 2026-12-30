// avatars/<이름>.png|jpg 를 dist/avatars 로 옮기고 목록을 만든다. 폴더가 없으면(CI·웹 배포) 아무것도 안 한다.
const { cpSync, existsSync, readdirSync, writeFileSync } = require('node:fs');

if (existsSync('avatars')) {
  cpSync('avatars', 'dist/avatars', { recursive: true });
  // 맥 파일명은 한글 자모가 풀려 있을 수 있어(NFD) 입력칸의 이름(NFC)에 맞춘다.
  const files = readdirSync('avatars').filter((file) => /\.(png|jpe?g|webp)$/i.test(file));
  const index = Object.fromEntries(files.map((file) => [file.replace(/\.[^.]+$/, '').normalize('NFC'), file]));
  writeFileSync('dist/avatars/index.json', JSON.stringify(index));
  console.log(`avatars: ${files.length}명`);
}
