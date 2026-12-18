# SplashZ Blog

**SplashZ** 的个人技术博客，基于 **Astro 5 + Tailwind CSS v4** 量身定制，采用 Anthropic 风格的暖调人文极简设计，兼顾护眼阅读体验与极速静态访问，部署于 GitHub Pages。

- 线上地址：`https://splashz.github.io/splashz-blog/`
- 源码仓库：`git@github.com:SplashZ/splashz-blog.git`

## 目录结构

```text
splashz-blog/
├── .github/workflows/deploy.yml       # GitHub Actions 自动构建并部署至 GitHub Pages
├── public/
│   ├── favicon.svg                    # SplashZ 站点图标
│   └── .nojekyll                      # 禁用 Jekyll，确保 _astro 静态资源正常访问
├── src/
│   ├── config/site.ts                 # 站点名称、简介、导航菜单、GitHub 链接
│   ├── content.config.ts              # Astro Content Collections Frontmatter 校验规则
│   ├── content/blog/                  # 博文根目录（按年份 + 单篇独立目录）
│   │   └── 2026/
│   │       └── vps-setup-mobaxterm-sui-guide/
│   │           ├── index.md           # 博文正文
│   │           └── images/            # 本文专属截图（Markdown 中使用 ./images/xxx.png）
│   ├── styles/global.css              # Anthropic 暖调明暗 Design Tokens 与正文排版规范
│   ├── utils/
│   │   ├── url.ts                     # 统一处理 /splashz-blog 子路径前缀
│   │   └── posts.ts                   # 文章排序、摘要提取、分类标签聚合、字数/阅读时长统计
│   ├── components/                    # Header / Footer / PostItem / TOC / SearchModal / ThemeToggle
│   ├── layouts/                       # BaseLayout / PostLayout
│   └── pages/                         # 首页、文章归档、详情页、分类标签、关于、搜索索引、404
├── astro.config.mjs                   # 站点域名、base 子路径与 Shiki 双主题代码高亮
└── package.json
```

## 写一篇新文章

1. 在 `src/content/blog/<年份>/` 下新建以英文短横线命名的文件夹（即文章 URL slug），例如：
   ```text
   src/content/blog/2026/docker-compose-best-practices/
   ├── index.md
   └── images/
       └── 01-architecture.png
   ```
2. 在 `index.md` 顶部填写标准 Frontmatter：
   ```yaml
   ---
   title: 文章标题
   date: 2026-12-18 20:00:00
   updated: 2026-12-18 20:00:00   # 可选，更新时间
   categories:
     - 服务器运维
   tags:
     - VPS
     - Linux
   description: 一句话摘要（可选；若不填会自动截取 <!-- more --> 前的文字）
   toc: true                      # 可选，默认 true
   draft: false                   # 可选，设为 true 时仅本地预览可见，线上构建自动隐藏
   ---
   ```
3. 文中引用本地截图直接使用相对路径：`![图片说明](./images/01-architecture.png)`，Astro 构建时会自动压缩优化并处理子路径。

## 本地开发与构建

```bash
# 安装依赖
npm install

# 启动本地热更新预览（默认 http://localhost:4321/splashz-blog/）
npm run dev

# 类型检查 + 生产构建
npm run build

# 预览生产构建产物
npm run preview
```

## 首次发布到 GitHub Pages

1. 在本地提交并推送至 `main` 分支：
   ```bash
   git add .
   git commit -m "feat: initialize SplashZ blog"
   git push -u origin main
   ```
2. 打开 GitHub 仓库页面 → **Settings** → **Pages** → **Build and deployment** → 将 **Source** 选择为 **GitHub Actions**。
3. 此后每次推送到 `main` 分支都会自动触发构建与上线。

## 未来切换独立域名

若日后购买个人域名（例如 `https://blog.splashz.me`），只需修改 `astro.config.mjs` 中的两行配置：

```js
const SITE = 'https://blog.splashz.me';
const BASE = '/';
```

全站链接、搜索索引与静态图片均已通过 `withBase()` 和 Astro 资源管线自动适配，无需改动业务代码。
