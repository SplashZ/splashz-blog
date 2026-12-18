export interface NavItem {
  label: string;
  href: string;
}

export const SITE_CONFIG = {
  brand: 'SplashZ',
  title: 'SplashZ',
  subtitle: '记录服务器折腾、工程实践与慢思考的技术笔记。',
  description: 'SplashZ 的个人技术博客，专注于服务器运维、开发实践与清晰的实战指南。',
  author: 'SplashZ',
  lang: 'zh-CN',
  githubUrl: 'https://github.com/SplashZ',
  repoUrl: 'https://github.com/SplashZ/splashz-blog',
  nav: [
    { label: '首页', href: '/' },
    { label: '文章', href: '/posts/' },
    { label: '分类标签', href: '/taxonomy/' },
    { label: '关于', href: '/about/' },
  ] satisfies NavItem[],
} as const;
