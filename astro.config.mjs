import { defineConfig } from 'astro/config';

// 静态站点，零后端。本地自看 / 后续公网自托管均基于此配置。
export default defineConfig({
  site: 'http://localhost:4321',
  trailingSlash: 'ignore',
});
