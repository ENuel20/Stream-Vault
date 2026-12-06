import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Stream Vault',
  description: 'Real-time programmable payment streams on Soroban',
  base: '/Stream-Vault/',
  head: [
    ['link', { rel: 'icon', href: '/Stream-Vault/favicon.svg' }],
  ],
  themeConfig: {
    logo: '/favicon.svg',
    siteTitle: 'Stream Vault',
    nav: [
      { text: 'Guide', link: '/getting-started' },
      { text: 'API', link: '/api' },
      { text: 'Deployment', link: '/deployment' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/getting-started' },
          { text: 'Architecture', link: '/architecture' },
          { text: 'Frontend', link: '/frontend' },
          { text: 'Deployment', link: '/deployment' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Contract API', link: '/api' },
          { text: 'Contributing', link: '/contributing' },
        ],
      },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/ENuel20/Stream-Vault' },
    ],
    search: { provider: 'local' },
    editLink: {
      pattern:
        'https://github.com/ENuel20/Stream-Vault/edit/main/docs-site/:path',
      text: 'Suggest changes to this page',
    },
    footer: {
      message: 'MIT Licensed',
      copyright: 'Stellar Stream Vault',
    },
  },
})
