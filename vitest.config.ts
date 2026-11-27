import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'happy-dom',
    environmentOptions: {
      happyDOM: {
        url: 'https://eur-lex.europa.eu/',
        settings: {
          // happy-dom would fetch the stylesheets and scripts of any parsed page, even through
          // DOMParser. Tests must never touch the network. Stylesheets and iframes are off by
          // default since happy-dom 21 and stay off here; each refused iframe is logged on stderr.
          enableCSSFileLoading: false,
          enableIframePageLoading: false,
          disableJavaScriptFileLoading: true,
          handleDisabledFileLoadingAsSuccess: true,
          navigation: {
            disableMainFrameNavigation: true,
            disableChildFrameNavigation: true,
            disableChildPageNavigation: true,
          },
        },
      },
    },
    setupFiles: ['tests/setup.ts'],
    // tests/build reads .output/: `npm test` leaves it out, `npm run test:build` runs it after a build.
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    restoreMocks: true,
    testTimeout: 20000,
  },
});
