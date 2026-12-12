import test from 'node:test';
import assert from 'node:assert/strict';
import {StickyProjectionMotion} from '../scripts/better-zen-folders.uc.mjs';

function fixture() {
  const original = () => 'native';
  const strip = {animateItemClose:original};
  const host = {gZenVerticalTabsManager:strip, gZenUIManager:{motion:{}}, document:{hidden:false},
    windowUtils:{getBoundsWithoutFlushing:() => ({height:40})}};
  const motion = new StickyProjectionMotion({host, started:true});
  const tab = {localName:'tab', closing:true, hasAttribute:() => false,
    group:{localName:'zen-folder', isZenFolder:true, hasAttribute:() => false},
    animate:() => ({finished:Promise.resolve('animated')})};
  return {host, strip, motion, original, tab};
}

test('a cancelled folder animation still lets Zen finish removing the tab', async () => {
  const {motion, strip, original, tab} = fixture();
  motion.start();
  assert.equal(await strip.animateItemClose(tab), 'animated');
  tab.animate = () => ({finished:Promise.reject(new Error('cancelled'))});
  await strip.animateItemClose(tab);
  tab.animate = () => { throw new Error('animation unavailable'); };
  assert.equal(strip.animateItemClose(tab), 'native');
  motion.destroy();
  assert.equal(strip.animateItemClose, original);
});

test('native close for unrelated tabs, other animations, hidden windows and reduced motion', () => {
  const {host, motion, strip, tab} = fixture();
  motion.start();
  for (const changes of [{group:null}, {group:{...tab.group, isLiveFolder:true}},
    {group:{...tab.group, hasAttribute:name => name === 'split-view-group'}},
    {closing:false}, {localName:'zen-folder'},
    ...['zen-empty-tab','zen-glance-tab','zen-essential','data-bzf-motion'].map(key =>
      ({hasAttribute:name => name === key}))]) {
    assert.equal(strip.animateItemClose({...tab, ...changes}), 'native');
  }
  host.gReduceMotion = true;
  assert.equal(strip.animateItemClose(tab), 'native');
  host.gReduceMotion = false;
  host.document.hidden = true;
  assert.equal(strip.animateItemClose(tab), 'native');
  const later = strip.animateItemClose = () => 'other';
  motion.destroy();
  assert.equal(strip.animateItemClose, later);
});

test('leave read-only close implementations alone', () => {
  const {motion, strip, original} = fixture();
  Object.freeze(strip);
  motion.start();
  motion.destroy();
  assert.equal(strip.animateItemClose, original);
});
