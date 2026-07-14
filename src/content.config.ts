import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// 四类内容，各自一个 collection。加素材 = 在对应目录丢一个 .md（见 templates/）。
const base = z.object({
  title: z.string(),
  date: z.coerce.date(),
  summary: z.string().optional(),
  medium: z.string().optional(),
  cover: z.string().optional(),
});

// WORKS = 最复杂基版（D1）：全屏主图 hero + 正文 + 黄金图阵 gallery + 可选视频 video。
// 其余三板块在 base 上做字段减法，后续接入。
const works = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/works' }),
  schema: base.extend({
    role: z.string().optional(),                 // 角色标签，如「概念设计 · 主创」
    hero: z.string().optional(),                 // 全屏主图 / 列表封面（置于 public/ 下，如 /media/works/xxx.jpg）
    gallery: z.array(z.string()).optional(),     // 图阵图片路径数组（自动按黄金比 1:1.618 排布）
    video: z.string().optional(),                // 视频路径（置于 public/media/ 下），有则显示尾页播放窗
  }),
});
const ideas = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/ideas' }),
  schema: base,
});
const photography = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/photography' }),
  schema: base,
});
const films = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/films' }),
  schema: base,
});

export const collections = { works, ideas, photography, films };
