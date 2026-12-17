// @ts-check
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import starlightLinksValidator from 'starlight-links-validator';
import { remarkBaseLinks } from './src/plugins/remark-base-links.mjs';

const base = '/querykeep';

// https://astro.build/config
export default defineConfig({
  site: 'https://yarychh.github.io',
  base,
  vite: {
    plugins: [
      {
        // The site lives under the base path. In dev, send a bare `/` there instead of a 404.
        // Astro puts its own base handler at the front of the stack in a post hook, so this
        // plugin runs last (`enforce: 'post'`) and puts itself in front of that.
        name: 'querykeep-dev-base-redirect',
        apply: 'serve',
        enforce: 'post',
        configureServer(server) {
          return () => {
            server.middlewares.stack.unshift({
              route: '',
              handle: (request, response, next) => {
                if (request.url !== '/') return next();

                response.writeHead(302, { Location: `${base}/` });
                response.end();
              },
            });
          };
        },
      },
    ],
  },
  markdown: {
    remarkPlugins: [[remarkBaseLinks, { base }]],
  },
  redirects: {
    '/why/': `${base}/concepts/why/`,
    '/guides/state/': `${base}/concepts/state/`,
    '/guides/admission/': `${base}/concepts/admission/`,
    '/guides/limits/': `${base}/concepts/limits/`,
    '/guides/persistence/': `${base}/guides/persist-snapshots/`,
    '/guides/recipes/': `${base}/guides/rate-limits/`,
    '/reference/api/': `${base}/reference/client/`,
  },
  integrations: [
    starlight({
      plugins: [starlightLinksValidator()],
      title: 'Querykeep',
      description:
        'Shared in-memory snapshots of asynchronous sources, with admission and retries.',
      favicon: '/favicon.svg',
      customCss: [
        '@fontsource/doto/800.css',
        '@fontsource-variable/instrument-sans',
        '@fontsource-variable/jetbrains-mono',
        './src/styles/theme.css',
      ],
      components: {
        SiteTitle: './src/components/SiteTitle.astro',
      },
      expressiveCode: {
        themes: ['vesper', 'github-light'],
        defaultProps: { wrap: true },
        styleOverrides: {
          borderRadius: '6px',
          codeFontFamily: 'var(--sl-font-mono)',
          frames: { shadowColor: 'transparent' },
        },
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/yarychh/querykeep',
        },
      ],
      editLink: {
        baseUrl: 'https://github.com/yarychh/querykeep/edit/main/apps/docs/',
      },
      lastUpdated: true,
      sidebar: [
        {
          label: 'Start',
          items: [
            { label: 'Quickstart', slug: 'start/quickstart' },
            { label: 'Share a rate-limited source', slug: 'start/share-a-source' },
          ],
        },
        {
          label: 'Demos',
          items: [
            { label: 'Playground', slug: 'demo/playground' },
            { label: 'Live TfL board', slug: 'demo/live-board' },
          ],
        },
        {
          label: 'Concepts',
          items: [
            { label: 'Why Querykeep', slug: 'concepts/why' },
            { label: 'How a query runs', slug: 'concepts/lifecycle' },
            { label: 'Admission', slug: 'concepts/admission' },
            { label: 'Reading state', slug: 'concepts/state' },
            { label: 'Owners and control', slug: 'concepts/control' },
            { label: 'Limits', slug: 'concepts/limits' },
          ],
        },
        {
          label: 'Guides',
          items: [
            { label: 'Retry after a 429', slug: 'guides/rate-limits' },
            { label: 'Share one query across modules', slug: 'guides/share-a-query' },
            { label: 'Pause while the tab is hidden', slug: 'guides/pause-when-hidden' },
            { label: 'Persist snapshots', slug: 'guides/persist-snapshots' },
            { label: 'Combine queries', slug: 'guides/combine-queries' },
            { label: 'Log and measure with events$', slug: 'guides/observe-events' },
            { label: 'Use with React', slug: 'guides/react' },
            { label: 'Use with Angular', slug: 'guides/angular' },
          ],
        },
        {
          label: 'Reference',
          items: [
            { label: 'Client', slug: 'reference/client' },
            { label: 'Query', slug: 'reference/query' },
            { label: 'State and events', slug: 'reference/state-and-events' },
            { label: 'Keys and retries', slug: 'reference/keys-and-retries' },
            { label: 'Errors', slug: 'reference/errors' },
          ],
        },
      ],
    }),
  ],
});
