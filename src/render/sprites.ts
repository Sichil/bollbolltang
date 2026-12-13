import type { CharacterDef } from '../game/characters';

/**
 * 立绘加载：角色定义里给了 sprite 就走图片，图片没加载好就自动回落到手绘 chibi。
 * 路径统一拼 import.meta.env.BASE_URL，GitHub Pages 子路径下也正常。
 */
const images = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<void>>();

export function spriteUrl(def: CharacterDef): string | null {
  if (!def.sprite) return null;
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base}${def.sprite.replace(/^\//, '')}`;
}

export function preloadSprite(def: CharacterDef): Promise<void> {
  const url = spriteUrl(def);
  if (!url) return Promise.resolve();
  const existing = pending.get(url);
  if (existing) return existing;

  const task = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      images.set(url, img);
      resolve();
    };
    img.onerror = () => resolve(); // 加载失败就用手绘版本，不影响游戏
    img.src = url;
  });
  pending.set(url, task);
  return task;
}

export function getSprite(def: CharacterDef): HTMLImageElement | null {
  const url = spriteUrl(def);
  return url ? (images.get(url) ?? null) : null;
}
