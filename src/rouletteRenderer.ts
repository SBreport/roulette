import { type AdOverlayMode, type AdOverlayState, type AdRect, drawAdOverlay } from './adRenderer';
import type { Camera } from './camera';
import { colorOf, inkOf } from './colors';
import { canvasHeight, canvasWidth, fontFamily, initialZoom, Themes, winnerAreaHeight } from './data/constants';
import type { StageDef } from './data/maps';
import type { GameObject } from './gameObject';
import { KeywordService } from './keywordService';
import type { Marble } from './marble';
import type { ParticleManager } from './particleManager';
import type { RoundAd } from './types/Ad.type';
import type { ColorTheme } from './types/ColorTheme';
import type { MapEntityState } from './types/MapEntity.type';
import type { VectorLike } from './types/VectorLike';
import type { UIObject } from './UIObject';

export type RenderParameters = {
  camera: Camera;
  stage: StageDef;
  entities: MapEntityState[];
  marbles: Marble[];
  winners: Marble[];
  particleManager: ParticleManager;
  effects: GameObject[];
  winnerRank: number;
  winnerCount: number;
  resultStyle: 'corner' | 'full';
  uiScale: number;
  winner: Marble | null;
  winnerList: Marble[];
  size: VectorLike;
  theme: ColorTheme;
};

const MAX_DISPLAY_WIDTH = 1920;
const WINNER_TEXT_OFFSET = 30;

export type AdHit = { type: 'close' } | { type: 'link'; url: string };

function inRect(rect: AdRect | undefined, x: number, y: number): boolean {
  return !!rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export class RouletteRenderer {
  protected _canvas!: HTMLCanvasElement;
  protected _sceneCanvas!: HTMLCanvasElement;
  protected ctx!: CanvasRenderingContext2D;
  private _displayCtx!: CanvasRenderingContext2D;
  public sizeFactor = 1;

  protected _images: { [key: string]: CanvasImageSource } = {};
  protected _theme: ColorTheme = Themes.dark;
  private _ad: RoundAd | null = null;
  private _adImageCache: Map<string, HTMLImageElement> = new Map();
  private _adOverlay: AdOverlayState | null = null;
  protected _keywordService: KeywordService;

  constructor() {
    this._keywordService = this.createKeywordService();
  }

  protected createKeywordService(): KeywordService {
    return new KeywordService();
  }

  get width() {
    return this._sceneCanvas.width;
  }

  get height() {
    return this._sceneCanvas.height;
  }

  get canvas() {
    return this._canvas;
  }

  set theme(value: ColorTheme) {
    this._theme = value;
  }

  async init() {
    await Promise.all([this._load(), this._keywordService.init()]);

    this._canvas = document.createElement('canvas');
    this._canvas.width = canvasWidth;
    this._canvas.height = canvasHeight;
    this._displayCtx = this._canvas.getContext('2d', {
      alpha: false,
    }) as CanvasRenderingContext2D;

    this._sceneCanvas = document.createElement('canvas');
    this._sceneCanvas.width = canvasWidth;
    this._sceneCanvas.height = canvasHeight;
    this.ctx = this._sceneCanvas.getContext('2d', {
      alpha: false,
    }) as CanvasRenderingContext2D;

    document.body.appendChild(this._canvas);

    const resizing = (entries?: ResizeObserverEntry[]) => {
      const realSize = entries ? entries[0].contentRect : this._canvas.getBoundingClientRect();
      if (realSize.width <= 0 || realSize.height <= 0) return;

      const width = Math.max(realSize.width / 2, 640);
      const height = (width / realSize.width) * realSize.height;
      this._sceneCanvas.width = width;
      this._sceneCanvas.height = height;
      this.sizeFactor = width / realSize.width;

      const displayWidth = Math.min(realSize.width, MAX_DISPLAY_WIDTH);
      this._canvas.width = displayWidth;
      this._canvas.height = (displayWidth / realSize.width) * realSize.height;
    };

    const resizeObserver = new ResizeObserver(resizing);

    resizeObserver.observe(this._canvas);
    resizing();
  }

  private async _loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((rs) => {
      const img = new Image();
      img.addEventListener('load', () => {
        rs(img);
      });
      img.src = url;
    });
  }

  private async _load(): Promise<void> {
    // ponytail: 원본의 실존 인물 스킨 이스터에그 제거(사내 배포판). 이름별 스킨이 필요하면
    // 여기에 { name, imgUrl } 을 다시 넣으면 된다.
    const loadPromises = ([] as { name: string; imgUrl: URL }[]).map(({ name, imgUrl }) => {
      return (async () => {
        this._images[name] = await this._loadImage(imgUrl.toString());
      })();
    });

    loadPromises.push(
      (async () => {
        await this._loadImage(new URL('../assets/images/ff.svg', import.meta.url).toString());
      })()
    );

    await Promise.all(loadPromises);
  }

  setMarbleImage(name: string, image: CanvasImageSource) {
    this._images[name] = image;
  }

  getMarbleImage(name: string): CanvasImageSource | undefined {
    // Priority 1: Hardcoded images
    if (this._images[name]) {
      return this._images[name];
    }
    // Priority 2: Keyword sprites from API
    return this._keywordService.getSprite(name);
  }

  protected onBeforeEntities(): void {}
  protected onAfterScene(): void {}

  setAd(ad: RoundAd | null): void {
    this._ad = ad;
    if (!ad) return;
    this.preloadAdImages([...Object.values(ad.creatives), ad.qrImage]);
  }

  /** 소재를 미리 받아둔다. 여기서 만든 엘리먼트를 나중에 그대로 그리므로 캐시 헤더와 무관하게 즉시 뜬다 */
  preloadAdImages(srcs: (string | undefined)[]): void {
    for (const src of srcs) {
      if (src) this.cacheAdImage(src);
    }
  }

  private adImage(src?: string): HTMLImageElement | undefined {
    return src ? this._adImageCache.get(src) : undefined;
  }

  private cacheAdImage(src: string): HTMLImageElement {
    const cached = this._adImageCache.get(src);
    if (cached) return cached;
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.src = src;
    this._adImageCache.set(src, el);
    return el;
  }

  showAdOverlay(mode: AdOverlayMode): void {
    if (!this._ad || !this._ad.slots?.includes(mode)) return;
    this._adOverlay = { mode, ad: this._ad, since: performance.now(), endingSince: undefined };
  }

  getAdHitAt(x: number, y: number): AdHit | null {
    const overlay = this._adOverlay;
    if (!overlay || overlay.endingSince !== undefined) return null;

    if (inRect(overlay.closeRect, x, y)) return { type: 'close' };

    const link = overlay.ad.linkUrl;
    if (link && inRect(overlay.clickRect, x, y)) return { type: 'link', url: link };

    return null;
  }

  hideAdOverlay(): void {
    if (this._adOverlay && this._adOverlay.endingSince === undefined) {
      this._adOverlay.endingSince = performance.now();
    }
  }

  private renderAdOverlay(renderParameters: RenderParameters): void {
    const overlay = this._adOverlay;
    if (!overlay) return;

    if (overlay.mode === 'result' && !renderParameters.winner) {
      this.hideAdOverlay();
    }

    const scale = this._canvas.width / this._sceneCanvas.width;
    try {
      this._displayCtx.save();
      this._displayCtx.scale(scale, scale);
      const alive = drawAdOverlay(this._displayCtx, this._sceneCanvas.width, this._sceneCanvas.height, overlay, {
        preroll: this.adImage(overlay.ad.creatives.preroll),
        result: this.adImage(overlay.ad.creatives.result),
        qr: this.adImage(overlay.ad.qrImage),
      });
      this._displayCtx.restore();
      if (!alive) this._adOverlay = null;
    } catch (e) {
      this._displayCtx.restore();
      console.error('[ads] 오버레이 렌더링 실패, 이번 노출은 건너뜁니다', e);
      this._adOverlay = null;
    }
  }

  private renderAdBoards(stage: StageDef): void {
    const ad = this._ad;
    if (!ad || !ad.slots?.includes('goal') || !stage.adBoards?.length) return;

    const img = this.adImage(ad.creatives.goal);
    if (!img?.complete || img.naturalWidth === 0) return;

    try {
      this.ctx.save();
      for (const board of stage.adBoards) {
        const w = board.w ?? 4;
        const h = board.h ?? 1;
        const x = board.x - w / 2;
        const y = board.y - h / 2;
        this.ctx.drawImage(img, x, y, w, h);
      }
    } catch (e) {
      console.error('[ads] 광고판 렌더링 실패, 이번 게재는 건너뜁니다', e);
      this._ad = null;
    } finally {
      this.ctx.restore();
    }
  }

  renderBattle(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
    draw(this.ctx, this._sceneCanvas.width, this._sceneCanvas.height);
    this._displayCtx.drawImage(this._sceneCanvas, 0, 0, this._canvas.width, this._canvas.height);
  }

  render(renderParameters: RenderParameters, uiObjects: UIObject[]) {
    this._theme = renderParameters.theme;
    this.ctx.fillStyle = this._theme.background;
    this.ctx.fillRect(0, 0, this._sceneCanvas.width, this._sceneCanvas.height);

    this.ctx.save();
    this.ctx.scale(initialZoom, initialZoom);
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'top';
    this.ctx.font = `0.4pt ${fontFamily}`;
    this.ctx.lineWidth = 3 / (renderParameters.camera.zoom + initialZoom);
    renderParameters.camera.renderScene(this.ctx, () => {
      this.renderAdBoards(renderParameters.stage);
      this.onBeforeEntities();
      this.renderEntities(renderParameters.entities);
      this.renderEffects(renderParameters);
      this.renderMarbles(renderParameters);
    });
    this.ctx.restore();
    this.onAfterScene();

    uiObjects.forEach((obj) =>
      obj.render(this.ctx, renderParameters, this._sceneCanvas.width, this._sceneCanvas.height)
    );
    renderParameters.particleManager.render(this.ctx);
    this.renderWinner(renderParameters);

    this._displayCtx.drawImage(this._sceneCanvas, 0, 0, this._canvas.width, this._canvas.height);
    this.renderAdOverlay(renderParameters);
  }

  private renderEntities(entities: MapEntityState[]) {
    this.ctx.save();
    entities.forEach((entity) => {
      const transform = this.ctx.getTransform();
      this.ctx.translate(entity.x, entity.y);
      this.ctx.rotate(entity.angle);
      this.ctx.fillStyle = entity.shape.color ?? this._theme.entity[entity.shape.type].fill;
      this.ctx.strokeStyle = entity.shape.color ?? this._theme.entity[entity.shape.type].outline;
      this.ctx.shadowBlur = this._theme.entity[entity.shape.type].bloomRadius;
      this.ctx.shadowColor =
        entity.shape.bloomColor ?? entity.shape.color ?? this._theme.entity[entity.shape.type].bloom;
      const shape = entity.shape;
      switch (shape.type) {
        case 'polyline':
          if (shape.points.length > 0) {
            this.ctx.beginPath();
            this.ctx.moveTo(shape.points[0][0], shape.points[0][1]);
            for (let i = 1; i < shape.points.length; i++) {
              this.ctx.lineTo(shape.points[i][0], shape.points[i][1]);
            }
            this.ctx.stroke();
          }
          break;
        case 'box': {
          const w = shape.width * 2;
          const h = shape.height * 2;
          this.ctx.rotate(shape.rotation);
          this.ctx.fillRect(-w / 2, -h / 2, w, h);
          this.ctx.strokeRect(-w / 2, -h / 2, w, h);
          break;
        }
        case 'circle':
          this.ctx.beginPath();
          this.ctx.arc(0, 0, shape.radius, 0, Math.PI * 2, false);
          this.ctx.stroke();
          break;
      }

      this.ctx.setTransform(transform);
    });
    this.ctx.restore();
  }

  private renderEffects({ effects, camera }: RenderParameters) {
    effects.forEach((effect) => effect.render(this.ctx, camera.zoom * initialZoom, this._theme));
  }

  private renderMarbles({ marbles, camera, winnerRank, winnerCount, winners, size }: RenderParameters) {
    // 아직 채워지지 않은 당첨 자리에 해당하는 선두(또는 후미) 구슬들에 외곽선을 그린다.
    const winnerIndex = winnerRank - winners.length;

    const viewPort = { x: camera.x, y: camera.y, w: size.x, h: size.y, zoom: camera.zoom * initialZoom };
    marbles.forEach((marble, i) => {
      marble.render(
        this.ctx,
        camera.zoom * initialZoom,
        i <= winnerIndex && i > winnerIndex - winnerCount,
        false,
        this.getMarbleImage(marble.name),
        viewPort,
        this._theme
      );
    });
  }

  private renderWinner(params: RenderParameters) {
    const { winner, winnerList, theme } = params;
    if (!winner) return;
    if (params.resultStyle === 'full' && winnerList.length > 0) {
      this.renderWinnerFull(params);
      return;
    }
    this.ctx.save();
    this.ctx.fillStyle = theme.winnerBackground;
    this.ctx.fillRect(
      this._sceneCanvas.width / 2,
      this._sceneCanvas.height - winnerAreaHeight,
      this._sceneCanvas.width / 2,
      winnerAreaHeight
    );

    if (winnerList.length > 1) {
      this.renderWinnerList(params);
      this.ctx.restore();
      return;
    }

    // Draw marble image or colored circle
    const marbleSize = 100;
    const marbleCenterX = this._sceneCanvas.width - marbleSize / 2 - 20;
    const marbleCenterY = this._sceneCanvas.height - winnerAreaHeight / 2;
    const marbleImage = this.getMarbleImage(winner.name);

    if (marbleImage) {
      this.ctx.drawImage(
        marbleImage,
        marbleCenterX - marbleSize / 2,
        marbleCenterY - marbleSize / 2,
        marbleSize,
        marbleSize
      );
    } else {
      this.ctx.beginPath();
      this.ctx.arc(marbleCenterX, marbleCenterY, marbleSize / 2, 0, Math.PI * 2);
      this.ctx.fillStyle = colorOf(winner.hue, 100, theme.marbleLightness);
      this.ctx.fill();
    }

    this.ctx.fillStyle = theme.winnerText;
    this.ctx.strokeStyle = theme.winnerOutline;

    this.ctx.font = `bold 48px ${fontFamily}`;
    this.ctx.textAlign = 'right';
    this.ctx.lineWidth = 4;
    const textRightX = marbleCenterX - marbleSize / 2 - 20;
    if (theme.winnerOutline) {
      this.ctx.strokeText('Winner', textRightX, this._sceneCanvas.height - 120 + WINNER_TEXT_OFFSET);
    }

    this.ctx.fillText('Winner', textRightX, this._sceneCanvas.height - 120 + WINNER_TEXT_OFFSET);
    this.ctx.font = `bold 72px ${fontFamily}`;
    this.ctx.fillStyle = inkOf(winner.hue, 100, theme.marbleLightness);
    if (theme.winnerOutline) {
      this.ctx.strokeText(winner.name, textRightX, this._sceneCanvas.height - 55 + WINNER_TEXT_OFFSET);
    }
    this.ctx.fillText(winner.name, textRightX, this._sceneCanvas.height - 55 + WINNER_TEXT_OFFSET);
    this.ctx.restore();
  }

  // 판 전체를 덮는 결과. 듀얼처럼 판이 작을 때 한 판의 결과를 한눈에 보이게 한다.
  private renderWinnerFull({ winnerList, winnerRank, winnerCount, theme }: RenderParameters) {
    const W = this._sceneCanvas.width;
    const H = this._sceneCanvas.height;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = theme.background === 'black' ? 'rgba(0, 0, 0, 0.82)' : 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(0, 0, W, H);

    const firstRank = winnerRank - winnerCount + 2;
    const padding = Math.round(W * 0.06);
    const headingSize = Math.round(Math.min(44, H * 0.08));
    const top = padding + headingSize;
    // 12명이 넘으면 두 열로 나눠 글자를 키운다.
    const cols = winnerList.length > 12 ? 2 : 1;
    const perCol = Math.ceil(winnerList.length / cols);
    const rowHeight = Math.max(18, Math.min(64, (H - top - padding) / perCol));
    const fontSize = Math.floor(rowHeight * 0.58);
    const colWidth = (W - padding * 2) / cols;

    ctx.textAlign = 'left';
    ctx.fillStyle = theme.winnerText;
    ctx.strokeStyle = theme.winnerOutline;
    ctx.lineWidth = 3;
    ctx.font = `bold ${headingSize}px ${fontFamily}`;
    const heading = `Result (${winnerList.length})`;
    if (theme.winnerOutline) ctx.strokeText(heading, padding, padding + headingSize * 0.8);
    ctx.fillText(heading, padding, padding + headingSize * 0.8);

    ctx.font = `bold ${fontSize}px ${fontFamily}`;
    ctx.lineWidth = 2;
    winnerList.forEach((marble, i) => {
      const col = Math.floor(i / perCol);
      const row = i % perCol;
      const x = padding + col * colWidth;
      const centerY = top + rowHeight * row + rowHeight / 2;
      const dotRadius = fontSize * 0.32;
      ctx.beginPath();
      ctx.arc(x + dotRadius, centerY, dotRadius, 0, Math.PI * 2);
      ctx.fillStyle = colorOf(marble.hue, 100, theme.marbleLightness);
      ctx.fill();
      const text = `#${firstRank + i}  ${marble.name}`;
      const baseline = centerY + fontSize * 0.35;
      if (theme.winnerOutline) {
        ctx.strokeStyle = theme.winnerOutline;
        ctx.strokeText(text, x + dotRadius * 2 + 12, baseline);
      }
      ctx.fillStyle = theme.winnerText;
      ctx.fillText(text, x + dotRadius * 2 + 12, baseline);
    });
    ctx.restore();
  }

  // 당첨자가 여러 명일 때: 큰 이름 하나 대신 순위와 함께 목록으로 그린다.
  private renderWinnerList({ winnerList, winnerRank, winnerCount, theme }: RenderParameters) {
    const areaLeft = this._sceneCanvas.width / 2;
    const areaTop = this._sceneCanvas.height - winnerAreaHeight;
    const padding = 20;
    const headingHeight = 42;
    const firstRank = winnerRank - winnerCount + 2; // 1-based
    // 인원이 많아지면 글자를 줄여 영역 안에 채운다.
    const rowHeight = Math.max(14, Math.min(38, (winnerAreaHeight - headingHeight - padding) / winnerList.length));
    const fontSize = Math.floor(rowHeight * 0.72);

    this.ctx.textAlign = 'left';
    this.ctx.lineWidth = 3;
    this.ctx.strokeStyle = theme.winnerOutline;
    this.ctx.fillStyle = theme.winnerText;
    this.ctx.font = `bold 30px ${fontFamily}`;
    const heading = `Winners (${winnerList.length})`;
    if (theme.winnerOutline) {
      this.ctx.strokeText(heading, areaLeft + padding, areaTop + 34);
    }
    this.ctx.fillText(heading, areaLeft + padding, areaTop + 34);

    this.ctx.font = `bold ${fontSize}px ${fontFamily}`;
    this.ctx.lineWidth = 2;
    winnerList.forEach((marble, i) => {
      const centerY = areaTop + headingHeight + rowHeight * i + rowHeight / 2;
      const dotRadius = fontSize * 0.32;
      const dotX = areaLeft + padding + dotRadius;

      this.ctx.beginPath();
      this.ctx.arc(dotX, centerY, dotRadius, 0, Math.PI * 2);
      this.ctx.fillStyle = colorOf(marble.hue, 100, theme.marbleLightness);
      this.ctx.fill();

      const text = `#${firstRank + i}  ${marble.name}`;
      const textX = dotX + dotRadius + 12;
      const baseline = centerY + fontSize * 0.35;
      if (theme.winnerOutline) {
        this.ctx.strokeStyle = theme.winnerOutline;
        this.ctx.strokeText(text, textX, baseline);
      }
      this.ctx.fillText(text, textX, baseline);
    });
  }
}
