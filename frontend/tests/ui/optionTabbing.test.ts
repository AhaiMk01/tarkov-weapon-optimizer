import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabThroughOptions } from '../../src/components/common/optionTabbing';

function page(open = true) {
  let focused = 'box';
  const button = (name: string) => ({ name, focus: () => { focused = name; } });
  const box = button('box');
  const buttons = open ? ['a1', 'a2', 'b1', 'b2'].map(button) : [];
  const options = {
    querySelectorAll: () => buttons,
    querySelector: (selector: string) => buttons.find(b => selector === `[data-option="${b.name[0]}"] button`) ?? null,
  };
  return (key: string, { shift = false, active = null as string | null, from = focused } = {}) => {
    focused = from;
    let moves = true;
    let reachesSelect = true;
    tabThroughOptions({
      key, shiftKey: shift, target: [box, ...buttons].find(b => b.name === from),
      preventDefault: () => { moves = false; }, stopPropagation: () => { reachesSelect = false; },
    }, box, options, active);
    return { focused, moves, reachesSelect };
  };
}

test('Tab goes from the search box to the buttons of the highlighted option, and to the first option when none is highlighted', () => {
  assert.deepEqual(page()('Tab', { active: 'b' }), { focused: 'b1', moves: false, reachesSelect: false });
  assert.deepEqual(page()('Tab'), { focused: 'a1', moves: false, reachesSelect: false });
  assert.deepEqual(page()('Tab', { active: 'gone' }), { focused: 'a1', moves: false, reachesSelect: false });
});

test('between the buttons the browser moves the focus; from either end it goes back to the box, and past the last one it leaves the box', () => {
  const press = page();
  assert.deepEqual(press('Tab', { from: 'a2' }), { focused: 'a2', moves: true, reachesSelect: false });
  assert.deepEqual(press('Tab', { from: 'a1', shift: true }), { focused: 'box', moves: false, reachesSelect: false });
  assert.deepEqual(press('Tab', { from: 'b2' }), { focused: 'box', moves: true, reachesSelect: false });
  assert.deepEqual(press('Escape', { from: 'b1' }), { focused: 'box', moves: false, reachesSelect: false });
});

test('leaving the box never picks the highlighted option, and every other key still reaches the Select', () => {
  assert.deepEqual(page()('Tab', { shift: true, active: 'a' }), { focused: 'box', moves: true, reachesSelect: false });
  assert.deepEqual(page(false)('Tab', { active: 'a' }), { focused: 'box', moves: true, reachesSelect: false });
  for (const key of ['ArrowDown', 'Enter', 'Escape']) assert.deepEqual(page()(key, { active: 'a' }), { focused: 'box', moves: true, reachesSelect: true });
});
