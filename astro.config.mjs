import { defineConfig } from 'astro/config';

// 静态站点，零后端。本地自看 / 后续公网自托管均基于此配置。
export default defineConfig({
  site: 'http://localhost:4321',
  trailingSlash: 'ignore',
  // 当前构建环境对"清空 dist 批量删除"敏感，改为只覆盖写入（不清理旧文件）。
  // 正常本地开发可改回 true 以获得干净输出。
  build: { emptyOutDir: false },
});
