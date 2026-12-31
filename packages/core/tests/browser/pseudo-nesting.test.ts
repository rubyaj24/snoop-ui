import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'vite';
import { findBrowser, launchBrowser, type Browser, type Page } from './cdp.js';

const browserBinary = await findBrowser();

if (process.env.CI && !browserBinary) {
  throw new Error('The browser gates need Chrome. Install Chrome or set SNOOP_CHROME.');
}

// Tailwind v4 emits variant utilities as natively nested rules. The browser
// reports them through `cssRules` of the parent style rule.
const PAGE = `<!doctype html><html><head><style>
.hover\\:x { &:hover { @media (min-width: 1px) { color: rgb(255, 0, 0); } } }
.flat:hover { color: rgb(0, 0, 255); }
.card { & .title:focus { color: rgb(0, 128, 0); } }
</style></head><body>
<a id="n" class="hover:x" style="color: black">nested</a>
<a id="f" class="flat" style="color: black">flat</a>
</body></html>`;

describe.skipIf(!browserBinary)('forced pseudo-states with nested CSS', () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    const result = await build({
      configFile: false,
      logLevel: 'silent',
      build: {
        write: false,
        minify: false,
        lib: {
          entry: resolve(import.meta.dirname, '../../src/runtime/pseudo.ts'),
          name: 'SnoopPseudo',
          formats: ['iife'],
        },
      },
    });
    const output = (Array.isArray(result) ? result[0] : result) as {
      output: { type: string; code?: string }[];
    };
    const code = output.output.find((chunk) => chunk.type === 'chunk')?.code ?? '';

    browser = await launchBrowser(browserBinary as string);
    page = await browser.newPage(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`);
    await page.evaluate(`${code}; window.__css = SnoopPseudo.buildPseudoCss(document); true`);
  }, 90_000);

  afterAll(async () => {
    await page?.close();
    await browser?.close();
  });

  it('copies the nested hover rule with the parent resolved', async () => {
    const css = await page.evaluate<string>('window.__css');
    expect(css).toContain('data-snoop-pseudo~="hover"');
    expect(css).toContain('color: rgb(255, 0, 0)');
    expect(css).toContain('color: rgb(0, 0, 255)');
  });

  it('changes the computed color when the state is forced', async () => {
    const colors = await page.evaluate<string>(`(() => {
      const style = document.createElement('style');
      style.textContent = window.__css;
      document.head.appendChild(style);
      const read = (id) => {
        const el = document.getElementById(id);
        el.removeAttribute('style');
        const before = getComputedStyle(el).color;
        el.setAttribute('data-snoop-pseudo', 'hover');
        return before + ' -> ' + getComputedStyle(el).color;
      };
      return read('n') + ' | ' + read('f');
    })()`);

    expect(colors).toMatch(/-> rgb\(255, 0, 0\)/);
    expect(colors).toMatch(/-> rgb\(0, 0, 255\)/);
  });
});
