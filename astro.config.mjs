import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

// 若未来绑定个人独立域名，只需修改 site 为你的域名并将 base 改为 '/'
const SITE = 'https://splashz.github.io';
const BASE = '/splashz-blog';

export default defineConfig({
  site: SITE,
  base: BASE,
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    shikiConfig: {
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
      defaultColor: false,
      wrap: false,
    },
  },
});
