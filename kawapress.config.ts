import commentsPlugin from '@kawapress/plugin-comments'
import { iori } from '@kawapress/preset-iori'

function logoImg(src: string, alt: string, size = 22): string {
  return `<img src="${src}" alt="${alt}" style="width:${size}px;height:${size}px;object-fit:contain;border-radius:4px;" />`
}

function themedLogoImg(light: string, dark: string, alt: string, size = 22): string {
  const style = `width:${size}px;height:${size}px;object-fit:contain;border-radius:4px;`
  return `<img class="iori-themed iori-themed--light" src="${light}" alt="${alt}" style="${style}" /><img class="iori-themed iori-themed--dark" src="${dark}" alt="${alt}" style="${style}" />`
}

export default iori({
  title: '川陀',
  description: '个人博客，记录思考、技术与生活。',
  hostname: 'https://trantor.dokduk.cc',
  ogImage: {
    template: '.kawapress/og-card.vue',
    logo: '/logo-dark.svg',
  },
  plugins: [
    commentsPlugin({
      giscus: {
        repo: 'ShenQingchuan/trantor-blog',
        repoId: 'R_kgDOWOEMKQ',
        category: 'Announcements',
        categoryId: 'DIC_kwDOWOEMKc4DNRM3',
      },
    }),
  ],
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['link', { rel: 'preload', href: '/fonts/trantor-script.woff2', as: 'font', type: 'font/woff2', crossorigin: '' }],
    ['style', {}, `
@font-face {
  font-family: 'TrantorScript';
  src: url('/fonts/trantor-script.woff2') format('woff2');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}
.iori-logo__text {
  font-family: 'TrantorScript', cursive;
  font-size: 1.48rem;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.01em;
  -webkit-text-stroke: 0.45px currentColor;
  transform: translateY(3px);
}
/* Comments belong to posts only; a hidden section never loads its thread. */
.iori-main:not(.iori-main--post) .kawa-comments {
  display: none;
}
`],
  ],
  locales: {
    root: {
      label: '简体中文',
      lang: 'zh-CN',
    },
  },
  themeConfig: {
    logo: {
      text: 'Trantor',
      mark: {
        light: '/logo-light.svg',
        dark: '/logo-dark.svg',
        alt: '川陀',
      },
    },
    author: {
      name: '沈青川',
      link: 'https://trantor.dokduk.cc/about',
    },
    posts: {
      recentDays: 180,
    },
    nav: [
      { text: '文章', link: '/posts/' },
      { text: '标签', link: '/tags/' },
      { text: '关于', link: '/about' },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/ShenQingchuan' },
      { icon: 'x', link: 'https://x.com/shenqingchuan' },
    ],
    projects: [
      {
        name: 'KawaPress',
        description: '以 Vue 为核心的静态站点生成器',
        link: 'https://github.com/kawapress/kawapress',
        icon: { svg: themedLogoImg('/logos/kawapress.png', '/logos/kawapress-dark.png', 'KawaPress') },
      },
      {
        name: 'astryx-vue',
        description: 'Astryx 设计语言的 Vue 实现',
        link: 'https://github.com/astryx-vue/astryx-vue',
        icon: { svg: logoImg('/logos/astryx-vue.svg', 'astryx-vue', 20) },
      },
      {
        name: 'skills',
        description: '像老板一样指挥 Agent 的技能管理框架',
        link: 'https://github.com/ShenQingchuan/skills',
        icon: { svg: logoImg('/logos/skills-boss.png', 'skills', 24) },
      },
      {
        name: 'Vue Vine',
        description: '另一种编写 Vue 组件的方式',
        link: 'https://github.com/vue-vine/vue-vine',
        icon: { svg: logoImg('/logos/vue-vine.png', 'Vue Vine') },
      },
    ],
    translation: {
      endpoint: '/api/translations',
      sourceLang: 'zh-CN',
      sourceLabel: '中文（原文）',
      languages: [
        { code: 'en', label: 'English' },
        { code: 'ja', label: '日本語' },
        { code: 'ko', label: '한국어' },
        { code: 'fr', label: 'Français' },
        { code: 'de', label: 'Deutsch' },
        { code: 'es', label: 'Español' },
      ],
    },
    footer: {
      license: 'CC BY-NC-SA 4.0',
      since: 2026,
    },
  },
})
