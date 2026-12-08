import { defineConfig, type Plugin } from 'vite';

/**
 * GitHub Pages 项目站点：https://<user>.github.io/<REPO>/
 * 换仓库名时只改这一处（README 里也写了对应步骤）。
 */
const REPO = 'bollbolltang';
const BASE = `/${REPO}/`;

/**
 * 本地开发/预览时，如果不小心打开 http://localhost:5178/（少了子路径），
 * 直接 302 到 /<repo>/，避免看到白屏。线上静态托管不经过这段逻辑。
 */
function baseRedirect(): Plugin {
  const middleware = (
    req: { url?: string },
    res: { writeHead: (code: number, headers: Record<string, string>) => void; end: () => void },
    next: () => void,
  ): void => {
    if (req.url === '/' || req.url === '') {
      res.writeHead(302, { Location: BASE });
      res.end();
      return;
    }
    next();
  };
  return {
    name: 'boll-base-redirect',
    configureServer(server) {
      server.middlewares.use(middleware as never);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware as never);
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [baseRedirect()],
  server: {
    port: 5178,
    host: true,
  },
  preview: {
    port: 4178,
  },
  build: {
    target: 'es2020',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
