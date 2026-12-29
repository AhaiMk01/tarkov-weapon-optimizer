import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyText } from '../../src/components/common/copyText';

const real = { navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator')!, document: Object.getOwnPropertyDescriptor(globalThis, 'document') };
afterEach(() => {
  Object.defineProperty(globalThis, 'navigator', real.navigator);
  if (real.document) Object.defineProperty(globalThis, 'document', real.document);
  else Reflect.deleteProperty(globalThis, 'document');
});

function browser({ writeText, execCommand }: { writeText?: (text: string) => Promise<void>; execCommand: () => boolean }) {
  const page = { fields: [] as { value: string }[], selected: '', copied: [] as string[] };
  const document = {
    createElement: () => {
      const field = { value: '', style: {}, select: () => { page.selected = field.value; }, remove: () => { page.fields = page.fields.filter(f => f !== field); } };
      return field;
    },
    body: { appendChild: (field: { value: string }) => page.fields.push(field) },
    execCommand: () => {
      const done = execCommand();
      if (done) page.copied.push(page.selected);
      return done;
    },
  };
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: writeText && { writeText } }, configurable: true });
  return page;
}
const denied = () => Promise.reject(new Error('NotAllowedError'));

test('a text goes to the clipboard, and the selection is left alone', async () => {
  const written: string[] = [];
  const page = browser({ writeText: async text => { written.push(text); }, execCommand: () => true });
  assert.equal(await copyText('Test gun'), true);
  assert.deepEqual(written, ['Test gun']);
  assert.deepEqual(page.copied, []);
});

test('a refused or missing clipboard falls back to a selection that leaves nothing on the page', async () => {
  for (const writeText of [denied, undefined]) {
    const page = browser({ writeText, execCommand: () => true });
    assert.equal(await copyText('Test gun'), true);
    assert.deepEqual(page.copied, ['Test gun']);
    assert.deepEqual(page.fields, []);
  }
});

test('a copy that fails both ways is reported as failed and never throws', async () => {
  for (const execCommand of [() => false, () => { throw new Error('blocked'); }]) {
    const page = browser({ writeText: denied, execCommand });
    assert.equal(await copyText('Test gun'), false);
    assert.deepEqual(page.fields, []);
  }
});
