import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../scripts/better-zen-folders.uc.mjs';
import {makePreferenceFixture} from './fakes.mjs';

test('palette choices persist independently, invalid edits retain the last valid colour',()=>{
  assert.equal(typeof api.folderColorSwatches,'function');
  const f=makePreferenceFixture();
  const prefs=new api.BetterZenFoldersPreferences(api.createBrowserPreferenceAdapters(f.host));prefs.start();
  const defaults=api.folderColorSwatches(prefs);
  assert.equal(defaults.length,8);assert.deepEqual(defaults[0],['Red','#e76565']);
  const change=(key,value)=>{f.set('better-zen-folders.'+key,value);prefs.observe(null,'nsPref:changed','better-zen-folders.'+key);};
  change('preset-colour-1','#ABCDEF');
  assert.deepEqual(api.folderColorSwatches(prefs)[0],['Swatch 1','#abcdef']);
  assert.deepEqual(api.folderColorSwatches(prefs).slice(1),defaults.slice(1));
  change('preset-colour-1','red');assert.equal(prefs.get('palette1'),'#abcdef');
  change('preset-colour-1','#e76565');assert.deepEqual(api.folderColorSwatches(prefs),defaults);
  prefs.destroy();
});

test('invalid stored palette values fall back independently on startup',()=>{
  const f=makePreferenceFixture();f.set('better-zen-folders.custom-palette-enabled',true);
  f.set('better-zen-folders.preset-colour-1','url(private)');f.set('better-zen-folders.preset-colour-2','#123456');
  const prefs=new api.BetterZenFoldersPreferences(api.createBrowserPreferenceAdapters(f.host));prefs.start();
  assert.equal(prefs.get('palette1'),'#e76565');assert.equal(prefs.get('palette2'),'#123456');
  assert.equal(f.warnings.length,1);prefs.destroy();
});

// The settings-window palette editor is tested in palette-settings.test.mjs.
