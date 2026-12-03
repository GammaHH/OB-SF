'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isMessageParagraphRow, assertMessageParagraphTokens } = require('../../BIO engine/scripts/lib/sf5-message-paragraph.cjs');
const source = ['&7初來乍到？閱讀下方指南，了解', '&7Slimefun 的運作方式 - 從 &e新手入門&7 開始', '&7也可瀏覽物品，查詢相關資訊'];
const target = ['&7初來乍到？不妨從 &e新手入門&7 開始，', '&7了解 Slimefun 的基本運作方式', '&7也可以瀏覽各類物品，查閱詳細資訊 :)'];

test('SF5 message paragraph accepts moving the highlighted words between lines', () => {
  assert.doesNotThrow(() => assertMessageParagraphTokens(source, target, 'welcome'));
});

test('SF5 message paragraph rejects missing, added and substituted formatting', () => {
  for (const replacement of ['&7初來乍到？不妨從新手入門開始，', target[0] + '&l', target[0].replace('&e', '&c')]) {
    assert.throws(() => assertMessageParagraphTokens(source, [replacement, ...target.slice(1)], 'welcome'), /protected tokens changed/);
  }
});

test('SF5 message paragraph preserves formatting transition order', () => {
  assert.throws(() => assertMessageParagraphTokens(['&7A &eB &cC', '&7D'], ['&7甲 &c乙 &e丙', '&7丁'], 'order'), /protected tokens changed/);
});

test('SF5 message paragraph preserves placeholder order, URLs and tags', () => {
  const original = ['&7Hello %player%', '&7{count} <item> https://example.com'];
  assert.doesNotThrow(() => assertMessageParagraphTokens(original, ['&7你好 %player% {count}', '&7<item> https://example.com'], 'tokens'));
  for (const candidate of [
    ['&7你好', '&7{count} <item> https://example.com'],
    ['&7{count}', '&7%player% <item> https://example.com'],
    ['&7你好 %player%', '&7{count} <item> https://different.example.com'],
    ['&7你好 %player%', '&7{count} <other> https://example.com']
  ]) assert.throws(() => assertMessageParagraphTokens(original, candidate, 'tokens'), /protected tokens changed/);
});

test('SF5 message paragraph rejects removed rows and non-string content', () => {
  assert.throws(() => assertMessageParagraphTokens(source, target.slice(1), 'rows'), /line count changed/);
  assert.throws(() => assertMessageParagraphTokens(source, [null, ...target.slice(1)], 'type'), /must contain strings/);
});

test('SF5 paragraph scope excludes item lore, Wiki articles and scalar messages', () => {
  assert.equal(isMessageParagraphRow({ file: 'messages.yml', path: ['guide', 'welcome', 'lore', 0] }), true);
  for (const row of [
    { file: 'items.yml', path: ['BATTERY', 'description', 0] },
    { file: 'wiki-items.yml', path: ['BATTERY'] },
    { file: 'messages.yml', path: ['guide', 'title'] }
  ]) assert.equal(isMessageParagraphRow(row), false);
});
