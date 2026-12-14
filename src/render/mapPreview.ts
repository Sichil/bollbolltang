import type { MapDef } from '../game/maps';
import { SCIFI } from './theme';

/**
 * 选图卡上的缩略图：只画"这张图长什么样"，不走真正的渲染管线，
 * 免得开面板就建一堆 Path2D。
 */
export function drawMapPreview(
  ctx: CanvasRenderingContext2D,
  map: MapDef,
  w: number,
  h: number,
): void {
  ctx.clearRect(0, 0, w, h);
  if (map.theme === 'scifi') drawGeometry(ctx, map, w, h);
  else drawMeadow(ctx, w, h);
}

function drawMeadow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#5fb3ec');
  sky.addColorStop(0.7, '#c9e9fb');
  sky.addColorStop(1, '#eef8ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(126, 176, 200, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  for (let x = 0; x <= w; x += 8) {
    ctx.lineTo(x, h * 0.72 - Math.sin(x * 0.03) * h * 0.09 - h * 0.02);
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  const ground = ctx.createLinearGradient(0, h * 0.66, 0, h);
  ground.addColorStop(0, '#93e06d');
  ground.addColorStop(0.35, '#46a84b');
  ground.addColorStop(1, '#4f301a');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.74);
  for (let x = 0; x <= w; x += 8) {
    ctx.lineTo(x, h * 0.74 - Math.sin(x * 0.018 + 1.4) * h * 0.07);
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(74, 157, 255, 0.9)';
  ctx.beginPath();
  ctx.arc(w * 0.16, h * 0.62, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 107, 90, 0.9)';
  ctx.beginPath();
  ctx.arc(w * 0.84, h * 0.63, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawGeometry(ctx: CanvasRenderingContext2D, map: MapDef, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, SCIFI.skyTop);
  bg.addColorStop(0.7, SCIFI.skyMid);
  bg.addColorStop(1, '#0a1524');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 22; i++) {
    const x = ((Math.sin(i * 12.3) * 0.5 + 0.5) * w) | 0;
    const y = ((Math.sin(i * 7.7) * 0.5 + 0.5) * h * 0.6) | 0;
    ctx.globalAlpha = 0.25 + ((i * 37) % 60) / 100;
    ctx.fillStyle = SCIFI.star;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.globalAlpha = 1;

  const left = map.center ? (map.center.left / 1600) * w : w * 0.3;
  const right = map.center ? (map.center.right / 1600) * w : w * 0.7;
  const surface = h * 0.72;

  // 虚空
  const vg = ctx.createLinearGradient(0, surface - h * 0.2, 0, h);
  vg.addColorStop(0, 'rgba(8, 18, 34, 0)');
  vg.addColorStop(0.5, SCIFI.voidMid);
  vg.addColorStop(1, SCIFI.voidBottom);
  ctx.fillStyle = vg;
  ctx.fillRect(left, surface - h * 0.2, right - left, h - surface + h * 0.2);

  // 两块平台
  const plate = ctx.createLinearGradient(0, surface, 0, h);
  plate.addColorStop(0, SCIFI.plateTop);
  plate.addColorStop(1, SCIFI.plateBottom);
  ctx.fillStyle = plate;
  ctx.fillRect(0, surface, left, h - surface);
  ctx.fillRect(right, surface, w - right, h - surface);

  // 顶面霓虹线
  ctx.strokeStyle = SCIFI.rim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, surface);
  ctx.lineTo(left, surface);
  ctx.moveTo(right, surface);
  ctx.lineTo(w, surface);
  ctx.stroke();

  // 空气墙
  ctx.strokeStyle = 'rgba(96, 208, 255, 0.5)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(left, 0);
  ctx.lineTo(left, surface);
  ctx.moveTo(right, 0);
  ctx.lineTo(right, surface);
  ctx.stroke();
  ctx.setLineDash([]);

  // 中部一个空心六边形，示意障碍物
  const cx = (left + right) / 2;
  const cy = h * 0.42;
  const r = Math.min(h * 0.26, (right - left) * 0.22);
  ctx.strokeStyle = SCIFI.obstacle;
  ctx.lineWidth = 2;
  ctx.shadowColor = 'rgba(126, 240, 255, 0.8)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // 双方
  ctx.fillStyle = 'rgba(74, 157, 255, 0.95)';
  ctx.beginPath();
  ctx.arc(left * 0.5, surface - 5, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 107, 90, 0.95)';
  ctx.beginPath();
  ctx.arc(right + (w - right) * 0.5, surface - 5, 4, 0, Math.PI * 2);
  ctx.fill();
}
