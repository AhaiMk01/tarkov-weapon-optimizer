// The canvas colours in src/index.css paint before antd tokens exist, so they must equal each palette's colorBgLayout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { contrastRatio } from '../../src/theme/contrast';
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
  if (scheme === 'dark') continue;

  test(`${id}: weapons and parts stand on a dark stage, the same as in their hover preview, and text on it reaches 4.5:1`, () => {
    const selector = `:root[data-theme='${id}']`;
    const stage = valueOf(selector, '--stage-bg')!;
    assert.equal(stage, palette.colorBgSpotlight);
    for (const name of ['--stage-text', '--stage-muted']) assert.ok(contrastRatio(valueOf(selector, name)!, stage) >= 4.5, name);
  });
}
