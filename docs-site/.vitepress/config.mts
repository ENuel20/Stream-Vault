import { defineConfig } from 'vitepress'

export default defineConfig({
  title: 'Stream Vault',
  description:
    'Real-time programmable payment streams on Stellar Soroban. Lock any SAC token, vest it linearly with an optional cliff, and let recipients withdraw as it unlocks.',
  base: '/Stream-Vault/',
  lang: 'en-US',
  lastUpdated: true,
  cleanUrls: true,
  head: [
    ['link', { rel: 'icon', href: '/Stream-Vault/favicon.svg' }],
    ['meta', { name: 'theme-color', content: '#6a5ae0' }],
    [
      'meta',
      {
        name: 'description',
        content:
          'Developer documentation for Stream Vault — programmable payment streams on Stellar Soroban.',
      },
    ],
  ],
  themeConfig: {
    logo: '/favicon.svg',
    siteTitle: 'Stream Vault',
    nav: [
      { text: 'Docs', link: '/introduction', activeMatch: '^/(introduction|getting-started|concepts|architecture)' },
      { text: 'Build', link: '/api', activeMatch: '^/(api|integration|frontend|cli|recipes|events)' },
      { text: 'Operate', link: '/deployment', activeMatch: '^/(deployment|operations|security|testing)' },
      { text: 'Help', link: '/troubleshooting', activeMatch: '^/(troubleshooting|glossary|contributing)' },
      { text: 'Cask Protocol', link: 'https://github.com/cask-protocol' },
    ],
    sidebar: [
      {
        text: 'Start here',
        items: [
          { text: 'Introduction', link: '/introduction' },
          { text: 'Quickstart', link: '/getting-started' },
          { text: 'Core concepts', link: '/concepts' },
          { text: 'Architecture', link: '/architecture' },
        ],
      },
      {
        text: 'Build',
        items: [
          { text: 'Contract API reference', link: '/api' },
          { text: 'TypeScript integration', link: '/integration' },
          { text: 'Frontend app', link: '/frontend' },
          { text: 'CLI cookbook', link: '/cli' },
          { text: 'Recipes', link: '/recipes' },
          { text: 'Events & indexing', link: '/events' },
        ],
      },
      {
        text: 'Operate',
        items: [
          { text: 'Deployment', link: '/deployment' },
          { text: 'Operations runbook', link: '/operations' },
          { text: 'Security model', link: '/security' },
          { text: 'Testing', link: '/testing' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Troubleshooting', link: '/troubleshooting' },
          { text: 'Glossary', link: '/glossary' },
          { text: 'Contributing', link: '/contributing' },
        ],
      },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/cask-protocol/Stream-Vault' },
    ],
    search: { provider: 'local' },
    editLink: {
      pattern:
        'https://github.com/cask-protocol/Stream-Vault/edit/main/docs-site/:path',
      text: 'Edit this page',
    },
    lastUpdated: {
      text: 'Updated',
      formatOptions: { dateStyle: 'medium' },
    },
    outline: { level: [2, 3], label: 'On this page' },
    docFooter: { prev: 'Previous', next: 'Next' },
    footer: {
      message:
        'A Cask Protocol project. Testnet software, unaudited — review the security model before mainnet use.',
      copyright: 'MIT Licensed · Cask Protocol',
    },
  },
})
