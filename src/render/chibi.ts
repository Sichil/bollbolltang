import type { CharacterDef } from '../game/characters';
import { getSprite } from './sprites';

export interface ChibiOptions {
  /** 1 = 约 128 单位高；游戏内用 0.62 左右。 */
  scale?: number;
  facing?: 1 | -1;
  angleDeg?: number;
  /** 呼吸/待机位移，单位与角色本地坐标一致 */
  bob?: number;
  showCannon?: boolean;
}

const INK = 'rgba(24, 28, 52, 0.28)';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function whaleTail(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.save();
  ctx.fillStyle = d.hair.base;
  ctx.strokeStyle = d.hair.shade;
  ctx.lineWidth = 1.2;

  // 尾柄：向外下方甩出的细长弧
  ctx.beginPath();
  ctx.moveTo(2, -22);
  ctx.quadraticCurveTo(26, -18, 42, -32);
  ctx.quadraticCurveTo(48, -38, 50, -44);
  ctx.quadraticCurveTo(38, -40, 30, -32);
  ctx.quadraticCurveTo(20, -26, 2, -28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 尾鳍：V 形分叉
  ctx.beginPath();
  ctx.moveTo(46, -42);
  ctx.quadraticCurveTo(58, -60, 74, -58);
  ctx.quadraticCurveTo(64, -48, 56, -38);
  ctx.quadraticCurveTo(68, -42, 78, -36);
  ctx.quadraticCurveTo(62, -34, 48, -34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 腹部亮线
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(8, -24);
  ctx.quadraticCurveTo(26, -24, 38, -34);
  ctx.stroke();
  ctx.restore();
}

function dragonTail(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.save();
  ctx.fillStyle = d.hair.base;
  ctx.strokeStyle = d.dress.trim;
  ctx.lineWidth = 1.4;

  ctx.beginPath();
  ctx.moveTo(4, -20);
  ctx.quadraticCurveTo(32, -14, 50, -2);
  ctx.quadraticCurveTo(60, 4, 62, 12);
  ctx.quadraticCurveTo(48, 10, 36, 2);
  ctx.quadraticCurveTo(20, -8, 4, -28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = d.dress.trim;
  for (let i = 0; i < 3; i++) {
    const x = 18 + i * 13;
    const y = -12 + i * 5;
    ctx.beginPath();
    ctx.moveTo(x, y - 2);
    ctx.lineTo(x + 4, y - 11);
    ctx.lineTo(x + 9, y - 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function wings(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.save();
  const g = ctx.createLinearGradient(10, -100, 70, -60);
  g.addColorStop(0, 'rgba(255,255,255,0.98)');
  g.addColorStop(1, 'rgba(232,226,247,0.95)');
  ctx.fillStyle = g;
  ctx.strokeStyle = d.dress.trim;
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(10, -60);
  ctx.bezierCurveTo(30, -84, 50, -98, 64, -108);
  ctx.bezierCurveTo(60, -94, 64, -86, 70, -82);
  ctx.bezierCurveTo(62, -78, 64, -70, 68, -64);
  ctx.bezierCurveTo(52, -64, 30, -56, 10, -50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(183, 168, 216, 0.5)';
  ctx.lineWidth = 1.1;
  for (const [tx, ty] of [
    [62, -102],
    [68, -80],
    [66, -62],
  ]) {
    ctx.beginPath();
    ctx.moveTo(14, -56);
    ctx.quadraticCurveTo(tx * 0.65, (ty - 56) / 2 - 70, tx, ty);
    ctx.stroke();
  }
  ctx.restore();
}

function backHair(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.save();
  ctx.fillStyle = d.hair.shade;
  ctx.beginPath();
  ctx.ellipse(0, -82, 32, 31, 0, 0, Math.PI * 2);
  ctx.fill();

  if (d.hair.length === 'long') {
    ctx.beginPath();
    ctx.moveTo(-27, -88);
    ctx.quadraticCurveTo(-31, -48, -22, -20);
    ctx.quadraticCurveTo(-11, -13, 0, -15);
    ctx.quadraticCurveTo(11, -13, 22, -20);
    ctx.quadraticCurveTo(31, -48, 27, -88);
    ctx.closePath();
    ctx.fillStyle = d.hair.base;
    ctx.fill();
    ctx.strokeStyle = d.hair.shade;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-21, -62);
    ctx.quadraticCurveTo(-25, -38, -19, -22);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(20, -60);
    ctx.quadraticCurveTo(24, -36, 18, -22);
    ctx.stroke();
  } else {
    // 马尾
    ctx.fillStyle = d.hair.base;
    ctx.beginPath();
    ctx.moveTo(16, -100);
    ctx.bezierCurveTo(40, -116, 60, -92, 52, -62);
    ctx.bezierCurveTo(48, -46, 42, -36, 32, -30);
    ctx.bezierCurveTo(42, -48, 42, -76, 24, -90);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = d.hair.shade;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(52, -63);
    ctx.bezierCurveTo(48, -47, 42, -37, 32, -30);
    ctx.bezierCurveTo(43, -42, 45, -53, 47, -63);
    ctx.closePath();
    ctx.fillStyle = d.hair.light;
    ctx.fill();

    ctx.strokeStyle = d.accent;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(21, -97, 6, 4.4, -0.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function legsAndShoes(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.fillStyle = d.skin;
  rr(ctx, -12, -26, 8, 18, 4);
  ctx.fill();
  rr(ctx, 4, -26, 8, 18, 4);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  rr(ctx, -13, -15, 10, 5, 2.5);
  ctx.fill();
  rr(ctx, 3, -15, 10, 5, 2.5);
  ctx.fill();

  ctx.fillStyle = d.dress.shade;
  rr(ctx, -14, -9, 12, 9, 4.5);
  ctx.fill();
  rr(ctx, 2, -9, 12, 9, 4.5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  rr(ctx, -13, -8, 10, 2.6, 1.3);
  ctx.fill();
  rr(ctx, 3, -8, 10, 2.6, 1.3);
  ctx.fill();
}

function dressShape(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  const g = ctx.createLinearGradient(0, -66, 0, -14);
  g.addColorStop(0, d.dress.main);
  g.addColorStop(1, d.dress.shade);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-16, -64);
  ctx.quadraticCurveTo(0, -68, 16, -64);
  ctx.quadraticCurveTo(27, -44, 30, -18);
  ctx.quadraticCurveTo(0, -11, -30, -18);
  ctx.quadraticCurveTo(-27, -44, -16, -64);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.strokeStyle = d.dress.trim;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-28, -18);
  ctx.quadraticCurveTo(0, -10, 28, -18);
  ctx.stroke();

  if (d.dress.apron) {
    ctx.fillStyle = d.dress.apron;
    ctx.beginPath();
    ctx.moveTo(-12, -62);
    ctx.quadraticCurveTo(0, -59, 12, -62);
    ctx.quadraticCurveTo(18, -40, 16, -23);
    ctx.quadraticCurveTo(0, -17, -16, -23);
    ctx.quadraticCurveTo(-18, -40, -12, -62);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 胸前徽记
    ctx.fillStyle = d.accent;
    ctx.globalAlpha = 0.88;
    const mark = d.mark ?? 'whale';
    if (mark === 'whale') {
      ctx.beginPath();
      ctx.ellipse(0, -36, 5.6, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, -37);
      ctx.lineTo(9, -41);
      ctx.lineTo(9, -32);
      ctx.closePath();
      ctx.fill();
    } else if (mark === 'star') {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 6.2 : 2.8;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = Math.cos(a) * r;
        const py = -36 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(1.5, -43);
      ctx.lineTo(-4.5, -36);
      ctx.lineTo(-0.5, -36);
      ctx.lineTo(-2, -29);
      ctx.lineTo(5, -37.5);
      ctx.lineTo(0.5, -37.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 前襟
  ctx.fillStyle = d.dress.trim;
  ctx.beginPath();
  ctx.moveTo(-11, -68);
  ctx.quadraticCurveTo(0, -64, 11, -68);
  ctx.quadraticCurveTo(13, -58, 11, -50);
  ctx.quadraticCurveTo(0, -46, -11, -50);
  ctx.quadraticCurveTo(-13, -58, -11, -68);
  ctx.closePath();
  ctx.fill();

  // 领结
  const bowY = -57;
  ctx.fillStyle = d.bow;
  ctx.beginPath();
  ctx.moveTo(0, bowY);
  ctx.quadraticCurveTo(-11, bowY - 6, -12, bowY + 1);
  ctx.quadraticCurveTo(-11, bowY + 7, 0, bowY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, bowY);
  ctx.quadraticCurveTo(11, bowY - 6, 12, bowY + 1);
  ctx.quadraticCurveTo(11, bowY + 7, 0, bowY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, bowY + 1, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

function arms(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.fillStyle = d.dress.shade;
  rr(ctx, -31, -62, 10, 22, 5);
  ctx.fill();
  rr(ctx, 21, -62, 10, 22, 5);
  ctx.fill();

  ctx.fillStyle = d.skin;
  ctx.beginPath();
  ctx.arc(-26, -39, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(26, -39, 4.6, 0, Math.PI * 2);
  ctx.fill();
}

function head(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.fillStyle = d.skin;
  ctx.beginPath();
  ctx.arc(0, -80, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 腮红
  ctx.fillStyle = 'rgba(255, 132, 132, 0.3)';
  ctx.beginPath();
  ctx.ellipse(-19, -66, 5.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(19, -66, 5.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛（占脸比例大，Q 版感更强）
  for (const ex of [-10.5, 10.5]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, -77.5, 8.6, 10.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 30, 70, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = d.eye;
    ctx.beginPath();
    ctx.ellipse(ex, -77, 7.1, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(ex, -81.5, 6.4, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(24, 16, 44, 0.9)';
    ctx.beginPath();
    ctx.ellipse(ex, -76, 2.7, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.6, -81.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 2.8, -71.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 嘴
  ctx.fillStyle = '#c4546b';
  ctx.beginPath();
  ctx.ellipse(0, -63.5, 3.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, -62.2, 2, 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

function bangs(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  ctx.fillStyle = d.hair.base;
  ctx.beginPath();
  ctx.moveTo(-28, -88);
  ctx.quadraticCurveTo(-30, -107, 0, -109);
  ctx.quadraticCurveTo(30, -107, 28, -88);
  ctx.quadraticCurveTo(26, -94, 20, -98);
  ctx.quadraticCurveTo(15, -89, 8, -85);
  ctx.quadraticCurveTo(2, -93, -6, -89);
  ctx.quadraticCurveTo(-14, -85, -20, -98);
  ctx.quadraticCurveTo(-25, -94, -28, -88);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 头顶高光
  ctx.strokeStyle = d.hair.light;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -84, 20, Math.PI * 1.18, Math.PI * 1.62);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 两侧发绺
  ctx.fillStyle = d.hair.base;
  ctx.beginPath();
  ctx.moveTo(-27, -90);
  ctx.quadraticCurveTo(-33, -68, -27, -50);
  ctx.quadraticCurveTo(-22, -66, -21, -88);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(27, -90);
  ctx.quadraticCurveTo(33, -68, 27, -50);
  ctx.quadraticCurveTo(22, -66, 21, -88);
  ctx.closePath();
  ctx.fill();
}

function accessories(ctx: CanvasRenderingContext2D, d: CharacterDef): void {
  // 鲸鱼耳朵
  if (d.tail === 'whale') {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = d.hair.shade;
      ctx.beginPath();
      ctx.moveTo(dir * 22, -98);
      ctx.quadraticCurveTo(dir * 40, -106, dir * 42, -94);
      ctx.quadraticCurveTo(dir * 36, -88, dir * 24, -90);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.moveTo(dir * 24, -92);
      ctx.quadraticCurveTo(dir * 38, -94, dir * 40, -92);
      ctx.quadraticCurveTo(dir * 34, -88, dir * 25, -89);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 龙角
  if (d.horns) {
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = d.dress.trim;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(dir * 11, -104);
      ctx.quadraticCurveTo(dir * 17, -116, dir * 13, -124);
      ctx.quadraticCurveTo(dir * 21, -116, dir * 19, -103);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 女仆发箍
  if (d.frill) {
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    for (let i = 0; i <= 6; i++) {
      const a = ((202 + (136 * i) / 6) * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 31, -82 + Math.sin(a) * 31, 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -82, 28.5, Math.PI * 1.13, Math.PI * 1.87);
    ctx.stroke();

    const bx = 25;
    const by = -106;
    ctx.fillStyle = d.bow;
    ctx.beginPath();
    ctx.ellipse(bx - 7, by, 7, 5, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(bx + 7, by - 2, 7, 5, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(bx, by - 1, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 耳机
  if (d.headset) {
    ctx.strokeStyle = d.accent;
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(0, -82, 33, Math.PI * 1.16, Math.PI * 1.56);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = d.accent;
    ctx.beginPath();
    ctx.ellipse(-31, -92, 4.4, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = d.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-30, -87);
    ctx.quadraticCurveTo(-25, -72, -14, -66);
    ctx.stroke();
    ctx.fillStyle = d.accent;
    ctx.beginPath();
    ctx.arc(-14, -66, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cannon(ctx: CanvasRenderingContext2D, d: CharacterDef, angleDeg: number): void {
  ctx.save();
  // 炮架放在胸口偏外侧，炮管朝斜上方伸出，避免压在脸上。
  ctx.translate(14, -42);
  ctx.rotate((-angleDeg * Math.PI) / 180);

  const g = ctx.createLinearGradient(0, -7, 0, 7);
  g.addColorStop(0, '#9aa7b5');
  g.addColorStop(0.5, '#55616e');
  g.addColorStop(1, '#2c343d');
  ctx.fillStyle = g;
  rr(ctx, 2, -6, 36, 12, 6);
  ctx.fill();

  ctx.fillStyle = d.accent;
  rr(ctx, 34, -7, 8, 14, 4);
  ctx.fill();

  ctx.fillStyle = '#39424d';
  rr(ctx, -4, -4, 10, 8, 4);
  ctx.fill();
  ctx.restore();
}

/**
 * 画一个 Q 版角色。坐标 (x, y) 是脚底中心，facing 决定朝向。
 * 本地坐标：脚底 0，头顶约 -128（含饰品），单位与 opts.scale 相乘后即为世界像素。
 */
export function drawChibi(
  ctx: CanvasRenderingContext2D,
  def: CharacterDef,
  x: number,
  y: number,
  opts: ChibiOptions = {},
): void {
  const scale = opts.scale ?? 1;
  const facing = opts.facing ?? 1;
  const bob = opts.bob ?? 0;

  ctx.save();
  ctx.translate(x, y + bob * scale);
  ctx.scale(scale * facing, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (def.tail === 'whale') whaleTail(ctx, def);
  if (def.tail === 'dragon') dragonTail(ctx, def);
  if (def.wings) wings(ctx, def);
  backHair(ctx, def);

  // 炮管放在身体后面：只露出肩外的部分，像背着发射器，不挡脸。
  if (opts.showCannon !== false) cannon(ctx, def, opts.angleDeg ?? 40);

  legsAndShoes(ctx, def);
  dressShape(ctx, def);
  arms(ctx, def);

  head(ctx, def);
  bangs(ctx, def);
  accessories(ctx, def);

  ctx.restore();
}

/** 立绘身高（单位），和手绘的 128 对齐，方便共用血条/相机逻辑。 */
export function characterHeight(def: CharacterDef): number {
  return 128 * (def.sprite ? (def.spriteScale ?? 1.15) : 1);
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  def: CharacterDef,
  x: number,
  y: number,
  opts: ChibiOptions,
): boolean {
  const img = getSprite(def);
  if (!img) return false;
  const scale = opts.scale ?? 1;
  const facing = opts.facing ?? 1;
  const bob = (opts.bob ?? 0) * scale;
  const h = characterHeight(def) * scale;
  const w = (img.width / img.height) * h;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(facing, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
  return true;
}

/**
 * 统一入口：有立绘就用立绘，没有（或还没加载完）就用手绘 chibi。
 * 游戏内和选人卡片都走这个函数，保证两处永远一致。
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  def: CharacterDef,
  x: number,
  y: number,
  opts: ChibiOptions = {},
): void {
  if (drawSprite(ctx, def, x, y, opts)) return;
  drawChibi(ctx, def, x, y, opts);
}
