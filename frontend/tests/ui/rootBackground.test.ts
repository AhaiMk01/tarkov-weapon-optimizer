// The canvas colours in src/index.css paint before antd tokens exist, so they must equal each palette's colorBgLayout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { themes } from '../../src/theme/themes';

const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/index.css'), 'utf8');

function valueOf(selector: string, property: string): string | undefined {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return undefined;
  const block = css.slice(start, css.indexOf('}', start));
  return new RegExp(`${property}:\\s*([^;]+);`).exec(block)?.[1].trim();
}

for (const [id, { scheme, palette }] of Object.entries(themes)) {
  test(`${id}: the canvas before React loads has the page colour and the colour scheme of the theme`, () => {
    const selector = id === 'dark_onedark' ? ':root' : `:root[data-theme='${id}']`;
    assert.equal(valueOf(selector, 'background-color'), palette.colorBgLayout);
    assert.equal(valueOf(selector, 'color-scheme') ?? valueOf(':root', 'color-scheme'), scheme);
  });
}
