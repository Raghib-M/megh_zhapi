import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCollectionPairKey,
  buildNoteRippleLinks,
  extractWikiLinks,
  layoutLotusPondNodes,
} from './lotusAndStars.ts';

test('extracts unique [[linked]] note titles in Bangla, English, and Banglish', () => {
  const text = 'আজকে [[বর্ষার কবিতা]] পড়লাম, সাথে [[Monsoon List]] ও আবার [[বর্ষার কবিতা]]।';
  assert.deepEqual(extractWikiLinks(text), ['বর্ষার কবিতা', 'Monsoon List']);
  assert.deepEqual(extractWikiLinks('সাধারণ নোট, কোনো লিংক নেই'), []);
});

test('builds deduplicated ripple edges between matching lotus pond notes', () => {
  const notes = [
    { id: 'n1', title: 'বর্ষার কবিতা', content: 'আরও দেখুন [[শরতের ছায়া]] এবং [[অজানা]]' },
    { id: 'n2', title: 'শরতের ছায়া', content: 'ফিরে যান [[বর্ষার কবিতা]] ও নিজেকে [[শরতের ছায়া]]' },
    { id: 'n3', title: 'একাকী পাতা', content: '[[বর্ষার কবিতা]] [[বর্ষার কবিতা]]' },
  ];
  const edges = buildNoteRippleLinks(notes);
  assert.equal(edges.length, 3);
  assert.deepEqual(
    edges.map((e) => `${e.fromId}->${e.toId}`),
    ['n1->n2', 'n2->n1', 'n3->n1']
  );
});

test('places lotus pond leaves within safe bounds and prioritizes pinned bloom size', () => {
  const leaves = layoutLotusPondNodes([
    { id: 'a', title: 'পিন করা', pinned: true, content: '' },
    { id: 'b', title: 'সাধারণ', pinned: false, content: '' },
    { id: 'c', title: 'তৃতীয়', pinned: false, content: '' },
  ]);
  assert.equal(leaves.length, 3);
  assert.ok(leaves[0].radius > leaves[1].radius);
  for (const leaf of leaves) {
    assert.ok(leaf.xPct >= 12 && leaf.xPct <= 88);
    assert.ok(leaf.yPct >= 18 && leaf.yPct <= 82);
  }
});

test('normalizes star collection pair keys symmetrically', () => {
  assert.equal(buildCollectionPairKey('star-b', 'star-a'), 'star-a::star-b');
  assert.equal(buildCollectionPairKey('star-a', 'star-b'), 'star-a::star-b');
});
