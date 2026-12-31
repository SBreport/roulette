import { pad } from './utils';

export class VideoRecorder {
  private targetCanvas: HTMLCanvasElement;
  private mediaRecorder: MediaRecorder | null = null;

  private chunks: Blob[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.targetCanvas = canvas;
  }

  public get isRecording() {
    return this.mediaRecorder?.state === 'recording';
  }

  public async start() {
    if (this.isRecording) return;
    return new Promise<void>((rs) => {
      this.chunks = [];
      // 화면 복사는 녹화할 때만 켠다. 늘 켜 두면 크롬이 녹화하지 않는 동안에도 프레임마다 복사한다.
      this.mediaRecorder ??= new MediaRecorder(this.targetCanvas.captureStream(), { videoBitsPerSecond: 6000000 });
      this.mediaRecorder.ondataavailable = (e: BlobEvent) => {
        this.chunks.push(e.data);
      };
      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: 'video/mp4' });
        const videoUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement('a');
        const d = new Date();

        downloadLink.href = videoUrl;
        downloadLink.download = `marble_roulette_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.mp4`;
        downloadLink.click();
        downloadLink.remove();
        URL.revokeObjectURL(videoUrl);
      };
      this.mediaRecorder.onstart = () => {
        rs();
      };
      this.mediaRecorder.start();
    });
  }

  public stop() {
    if (this.isRecording) this.mediaRecorder?.stop();
  }
}
