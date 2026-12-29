import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../..', import.meta.url)) });
const errorsIn = async (code: string, filePath = 'src/components/Probe.tsx') => {
  const [{ messages }] = await eslint.lintText(code, { filePath });
  return messages.filter(m => m.ruleId === 'no-restricted-syntax').length;
};
const tag = (attributes: string) => `import { Tag } from 'antd'\nexport const Probe = ({ bad, c }: { bad: boolean; c: string }) => <Tag ${attributes}>{String(bad) + c}</Tag>\n`;

test('a Tag may not name an antd colour, directly or through a condition', async () => {
  for (const color of ['gold', 'geekblue', 'red', 'blue-inverse', 'processing']) assert.equal(await errorsIn(tag(`color="${color}"`)), 1, color);
  assert.equal(await errorsIn(tag("color={bad ? 'red' : 'green'}")), 2);
  assert.equal(await errorsIn(tag('')), 0);
  assert.equal(await errorsIn(tag('color={c}')), 0);
});

test('a hex colour is allowed only under src/theme', async () => {
  for (const value of ["'#fff'", "'#1677ff'", "'1px solid #1677ff80'", '`0 0 4px #000`']) assert.equal(await errorsIn(`export const x = ${value}\n`), 1, value);
  assert.equal(await errorsIn("export const x = 'grip#1'\n"), 0);
  assert.equal(await errorsIn("export const x = '#1677ff'\n", 'src/theme/probe.ts'), 0);
});
