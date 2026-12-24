---
description: SplashZ 个人博客架构约束、Anthropic 暖调护眼视觉规范与中文字体/时区铁律
---

# SplashZ Blog 工程规范

## 1. 视觉风格与中文字体铁律
- **配色基调（Anthropic 暖调人文极简风）**：
  - 浅色模式固定使用低眩光暖纸底色（`#FAF9F5` / `#F2F0E8`）与深炭墨文字（`#1F1E1B`），禁止使用刺眼纯白 `#FFFFFF` 或纯黑 `#000000`。
  - 深色模式固定使用暖炭底色（`#161614` / `#1F1E1B`）与暖米灰文字（`#ECE9E0`），明暗两套模式共享同一视觉语言，以赤陶暖橙（`#C96442` / `#DF7E5B`）克制点缀。
- **中文字体防回退宋体（SimSun）铁律**：
  - 标题栈（`--font-serif`）必须加载 `Noto Serif SC` 搭配 `Newsreader`，且兜底链**严禁以通用 `serif` 结尾**（防止 Windows 无衬线回退或断网时退化为发虚宋体），必须以 `'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif` 兜底。
  - 正文栈（`--font-sans`）使用 `'Inter', 'Noto Sans SC'` 搭配系统无衬线字体，保持 `text-autospace: normal`。
- **排版留白节奏**：
  - 面向中文长文保持充裕呼吸感：正文行高约 `1.98`、字间距 `0.025em`、桌面容器宽 `1120px`、正文与悬浮目录保持 `gap-14` / `xl:gap-20` 间距，首页采用纯文字编辑部列表（不强制要求文章封面图）。

## 2. 内容目录与 Frontmatter 规范
- 所有博文必须采用**按年份归档 + 单篇独立目录（Page Bundle）**结构：
  `src/content/blog/<YYYY>/<slug>/index.md` + 同级 `images/` 目录。
- 文章配图必须使用相对路径 `./images/<filename>`，由 Astro 自动转为 WebP 并处理子路径前缀，禁止把博文配图放入全局 `public/`。
- Frontmatter 字段遵循 `src/content.config.ts`：`title`, `date`, `updated?`, `categories`, `tags`, `description?`, `toc`, `draft`, `slug?`。

## 3. 工程不变量（防止回归）
- **子路径安全**：所有站内链接与静态接口路径必须通过 `src/utils/url.ts` 的 `withBase()` 封装，确保在 `/splashz-blog` 子路径与未来独立域名 `/` 之间一键切换。
- **日期时区一致**：YAML Frontmatter 中的日期格式化与按年分组必须统一使用 `getUTCFullYear()` / `getUTCMonth()` / `getUTCDate()`，禁止使用本地时区 getter，防止本地 UTC+8 与 GitHub Actions UTC 构建结果跨天。
- **Tailwind v4 深色模式**：`src/styles/global.css` 必须保留 `@custom-variant dark (&:where(.dark, .dark *));` 以匹配 `html.dark` 手动切换机制。
- **精简原则**：不主动引入评论系统、第三方访问统计、重型前端框架等未要求功能，保持站点轻量纯粹。
