'use strict';
const assert = require('node:assert/strict');
const tokenPattern = /%[^%\r\n]+%|\{[^{}\r\n]+\}|&(?:#[0-9a-f]{6}|[0-9a-fk-orx])|§[0-9a-fk-orx]|<[^>\r\n]+>|https?:\/\/[^\s<>"']+/gi;
const stylePattern = /^(?:&(?:#[0-9a-f]{6}|[0-9a-fk-orx])|§[0-9a-fk-orx])$/i;
const isMessageParagraphRow = row => row.file === 'messages.yml' && Array.isArray(row.path)
  && row.path.length > 1 && Number.isInteger(row.path.at(-1));
function signature(lines) {
  const tokens = lines.join('\n').match(tokenPattern) || [];
  const styles = tokens.filter(token => stylePattern.test(token));
  return {
    styles: [...styles].sort(),
    transitions: styles.filter((token, index) => index === 0 || token !== styles[index - 1]),
    protectedText: tokens.filter(token => !stylePattern.test(token))
  };
}
function assertMessageParagraphTokens(source, target, label) {
  assert.ok(Array.isArray(source) && Array.isArray(target)
    && source.every(line => typeof line === 'string') && target.every(line => typeof line === 'string'),
  `Message paragraph must contain strings: ${label}`);
  assert.equal(target.length, source.length, `Message paragraph line count changed: ${label}`);
  assert.deepEqual(signature(target), signature(source), `Message paragraph protected tokens changed: ${label}`);
}
module.exports = { isMessageParagraphRow, assertMessageParagraphTokens };
