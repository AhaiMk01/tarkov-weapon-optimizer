// antd's algorithms change palette colours before they paint, so everything here reads the resolved tokens, not the palette files.
// antd paints Typography type="secondary" with colorTextTertiary, so all three text tiers are readable text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { theme } from 'antd';
import { antdTheme } from '../../src/theme/antdTheme';
import { contrastRatio, flatten } from '../../src/theme/contrast';
import { spotlightAmber, themes, type ThemeId } from '../../src/theme/themes';
import { seriesPalette } from '../../src/theme/seriesPalette';

const ACCENTS = ['colorPrimary', 'colorLink', 'colorSuccess', 'colorWarning', 'colorError', 'colorInfo'] as const;
const TEXTS = ['colorText', 'colorTextSecondary', 'colorTextTertiary', 'colorTextPlaceholder'] as const;

function paintedOn(id: ThemeId) {
  const config = antdTheme(id);
  const token = theme.getDesignToken(config);
  const surfaces = {
    page: token.colorBgLayout,
    panel: token.colorBgContainer,
    'inset on panel': flatten(token.colorFillQuaternary, token.colorBgContainer),
    overlay: token.colorBgElevated,
    'inset on overlay': flatten(token.colorFillQuaternary, token.colorBgElevated),
  };
  return { token, surfaces, components: config.components! };
}

function assertContrast(label: string, foreground: string, background: string, least: number) {
  const ratio = contrastRatio(foreground, background);
  assert.ok(ratio >= least, `${label}: ${foreground} on ${background} is ${ratio.toFixed(2)}, needs ${least}`);
}

test('the app has four dark themes and two light ones', () => {
  const schemes = Object.values(themes).map(t => t.scheme);
  assert.equal(schemes.filter(s => s === 'dark').length, 4);
  assert.equal(schemes.filter(s => s === 'light').length, 2);
});

for (const id of Object.keys(themes) as ThemeId[]) {
  const { scheme, palette } = themes[id];
  const { token, surfaces, components } = paintedOn(id);

  test(`${id}: text and accent-coloured text reach 4.5:1 on every surface`, () => {
    for (const name of [...TEXTS, ...ACCENTS]) {
      for (const [surface, background] of Object.entries(surfaces)) assertContrast(`${name} on ${surface}`, token[name], background, 4.5);
    }
  });

  test(`${id}: text reaches 4.5:1 on selected and status fills, tooltips and tags`, () => {
    for (const fill of ['colorPrimaryBg', 'colorErrorBg', 'colorWarningBg', 'colorSuccessBg', 'colorInfoBg'] as const) {
      assertContrast(`colorText on ${fill}`, token.colorText, token[fill], 4.5);
    }
    assertContrast('accent on colorPrimaryBg', token.colorPrimary, token.colorPrimaryBg, 4.5);
    assertContrast('barter badge', spotlightAmber, token.colorBgSpotlight, 4.5);
    assertContrast('short name on a part icon', token.colorTextLightSolid, token.colorBgSpotlight, 4.5);
    assertContrast('tooltip', components.Tooltip?.colorTextLightSolid as string, components.Tooltip?.colorBgSpotlight as string, 4.5);
    for (const name of ['blue', 'green', 'gold', 'orange', 'red', 'cyan'] as const) assertContrast(`${name} tag`, token[`${name}-7`], token[`${name}-1`], 4.5);
  });

  test(`${id}: the accents paint exactly as the palette declares them`, () => {
    for (const name of ACCENTS) assert.equal(token[name], palette[name], name);
  });

  test(`${id}: buttons, links, toggles and sliders share one accent`, () => {
    const { Segmented, Slider } = components;
    for (const painted of [token.colorLink, Segmented?.itemSelectedBg, Slider?.trackBg, Slider?.handleColor, Slider?.dotActiveBorderColor]) {
      assert.equal(painted, token.colorPrimary);
    }
  });

  test(`${id}: text on filled controls reaches 4.5:1, and the selected pill stands out from its track`, () => {
    const { Button, Segmented } = components;
    assertContrast('primary button', Button?.primaryColor as string, token.colorPrimary, 4.5);
    assertContrast('primary button, hover', Button?.primaryColor as string, token.colorPrimaryHover, 4.5);
    assertContrast('danger button', Button?.dangerColor as string, token.colorError, 4.5);
    assertContrast('selected toggle', Segmented?.itemSelectedColor as string, Segmented?.itemSelectedBg as string, 4.5);
    assertContrast('unselected toggle', token.colorTextLabel, token.colorBgLayout, 4.5);
    assertContrast('pill on track', Segmented?.itemSelectedBg as string, token.colorBgLayout, 3);
  });

  test(`${id}: each surface tier is lighter than the one below, and the hairline shows on a panel`, () => {
    const luminance = (color: string) => contrastRatio(color, '#000000');
    assert.ok(luminance(surfaces.page) < luminance(surfaces.panel), 'page < panel');
    assert.ok(luminance(surfaces.panel) < luminance(surfaces.overlay), 'panel < overlay');
    assertContrast('hairline', token.colorBorderSecondary, surfaces.panel, 1.2);
  });

  test(`${id}: chart series reach 3:1 on the canvas and on a panel`, () => {
    const count = scheme === 'light' ? 20 : 6;
    for (const color of seriesPalette(token, count)) {
      assertContrast('series on the canvas', color, surfaces.page, 3);
      assertContrast('series on a panel', color, surfaces.panel, 3);
    }
  });
}
