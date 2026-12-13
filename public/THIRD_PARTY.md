# 第三方资源与许可

本项目**不含第三方素材库内容**：
角色、地形、特效全部由 `src/render/` 里的 Canvas 2D 代码程序化绘制，
音效由 `src/audio/sfx.ts` 用 WebAudio 实时合成。

`src/assets/characters/` 下的三个立绘（大肥鱼 / gpt / seed）是本项目自备的角色图，
经 `scripts/prepare_sprites.py` 从白底参考图抠图、缩放后以 WebP 存放，供游戏内使用。

## 如何接入 CC0 音效（可选）

如果你想让打击感更厚，可以把 CC0 音效放到 `public/audio/`，然后在 `src/audio/sfx.ts` 的
`SOUND_FILES` 表里把逻辑音效名映射到文件名，例如：

```ts
const SOUND_FILES: Partial<Record<SfxName, string>> = {
  fire: 'audio/fire.ogg',
  bounce: 'audio/bounce.ogg',
  hit: 'audio/hit.ogg',
  win: 'audio/win.ogg',
  lose: 'audio/lose.ogg',
  click: 'audio/click.ogg',
};
```

音频 URL 会自动拼接 `import.meta.env.BASE_URL`，所以在 GitHub Pages 子路径下也能正确加载；
文件不存在或加载失败时自动回落到合成音，不会报错、不会白屏。

可商用素材来源参考（自行下载后**自托管**，不要引用外链 CDN）：

| 来源 | 内容 | 许可 |
| --- | --- | --- |
| [Kenney.nl](https://kenney.nl/assets) | Impact / UI Audio 音效包 | CC0 1.0 |
| [OpenGameArt](https://opengameart.org/) | 各类音效与贴图 | 逐项查看，优先 CC0 |
| [Freesound](https://freesound.org/) | 音效 | 逐项查看，优先 CC0 |

引入后请在下表登记，保持可追溯。

| 文件 | 来源 URL | 作者 | 许可 |
| --- | --- | --- | --- |
| （示例）audio/fire.ogg | https://kenney.nl/assets/impact-sounds | Kenney | CC0 1.0 |
