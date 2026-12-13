import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTerm} from '../src/normalize.mjs';
test('normalization preserves displayed text and chooses script without guessing mixed input',()=>{
  assert.equal(normalizeTerm('  שלום!  ').query,'שלום');
  assert.equal(normalizeTerm('שָׁלוֹם').withoutNiqqud,'שלום');
  assert.equal(normalizeTerm('hello').language,'en');
  assert.equal(normalizeTerm('שלום hello').language,null);
  assert.equal(normalizeTerm('日本').language,null);
  assert.equal(normalizeTerm('!').status,'empty');
});
test('a phrase split across lines stays two words in the search field and the request',()=>{
  for(const [selection,expected] of [['spring\r\ngarden','spring garden'],['בית\n  ספר','בית ספר']]){
    const term=normalizeTerm(selection);
    assert.equal(term.original,expected);
    assert.equal(term.query,expected);
  }
  assert.equal(normalizeTerm('a'+'\n'.repeat(99)+'b').status,'too-long');
});
test('length is bounded by Unicode code points before any request',()=>{
  assert.equal(normalizeTerm('a'.repeat(101)).status,'too-long');
  assert.equal(normalizeTerm('a'.repeat(100)).query.length,100);
  assert.equal(normalizeTerm('').status,'empty');
});
