# 傻瓜手册（方法 B：自己改 md 模板）

本站点用 Astro 构建，产物是纯静态文件，**你自己的电脑就是服务器**。
加素材只需「复制模板 → 改几行字 → 放图 → 重新构建」。

---

## 一、日常加一件作品（以"作品"为例）

1. 打开 `templates/works.md`，**全选复制**。
2. 进 `src/content/works/`，**新建一个文件**，文件名用英文名，例如 `my-project.md`，把复制的内容粘进去。
3. 改 frontmatter（文件最上面的 `---` 之间）：
   - `title`：标题
   - `date`：日期，格式 `2026-01-01`（也决定"最新上传"排序）
   - `role`：可选，角色标签，如「概念设计 · 主创」
   - `medium`：媒介说明，如「概念方案 · 图纸 + 视频」
   - `summary`：一句话简介
   - `hero`：全屏主图 / 列表封面，路径如 `/media/works/your-hero.jpg`
   - `gallery`：黄金图阵，列出图片路径数组（数量任意，自动排布）
   - `video`：可选，视频路径；删掉本行则详情页不显示播放窗
4. 在 `---` 下面写正文（支持 Markdown，可用 `##` 小标题分节）。
5. 图片/视频统一放进 `public/media/works/` 文件夹（**不进 git，仓库保持轻量**），
   文件名与 frontmatter 里的路径对应。没有真实文件时页面显示带「图 01」标号的占位块，
   放入同名文件后自动显示，无需改代码。

> 其他板块同理：`templates/ideas.md` → `src/content/ideas/`；`photography` → `src/content/photography/`；`films` → `src/content/films/`。

---

## 二、在本地看效果

需要 Node.js（建议 20+）。首次需安装依赖（只需一次）：

```bash
npm install
```

构建并预览（推荐，避开某些环境 dev 模式限制）：

```bash
npm run build
npm run preview
```

然后浏览器打开 http://localhost:4321

> 若你的环境允许 `npm run dev`（热更新），也可用它，打开 http://localhost:4321。

---

## 三、正式构建（产出可托管的静态站）

```bash
npm run build
```

产物在 `dist/` 目录，纯 HTML/CSS/JS。

- **仅自己看**：直接双击打开 `dist/index.html`，或 `npm run preview`。
- **局域网/熟人**：同 Wi-Fi 下，别人用你电脑的 IP + 端口访问。
- **公网自托管（零月费）**：电脑常开 + 路由器端口映射 + 动态域名（花生壳/No-IP 免费）+ 可选 Caddy 自动 HTTPS。具体步骤完善后再补。

---

## 四、页面流转与转场

- 首页入口（Cover）向下滚，封面像幕布退场、露出四板块索引。
- 点进任一作品：**列表封面会 morph 成详情全屏主图**（View Transitions 转场）。
- 详情页结构：`全屏主图 → 下滚文字介绍 → 下滚黄金图阵 → 尾页视频窗（仅当有 video）`。
- 想关闭转场动画：系统开启「减弱动效 / reduce motion」后自动降级为直接跳转。

---

## 五、常见注意

- 文件名、图片名**尽量用英文/数字**，避免中文或空格，防止路径出错。
- 写错 frontmatter（如日期格式）构建会报错，按报错提示改即可，不影响其他内容。
- 想删内容：直接删除对应的 `.md` 文件，重新构建。
- 视频建议放 `public/media/`（已在 `.gitignore` 排除），不要塞进 `src/assets/` 以免撑大仓库。
- 所有内容都是普通文件，**建议定期备份整个项目文件夹**。

> 底层是 Astro content collections，未来若想改用「丢给助手加」或「本地后台」，都能平滑切换，不锁死。
