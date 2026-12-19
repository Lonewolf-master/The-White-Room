const fs = require('node:fs');
const assert = require('node:assert/strict');
const html = fs.readFileSync(new URL('../index.html', `file://${__filename}`), 'utf8');

assert.match(html, /lobby\.style\.display\s*=\s*visible\s*\?\s*'none'\s*:\s*'block'/,
  'setMatchVisibility must clear the inline lobby display when a match becomes visible');
assert.match(html, /layout\.style\.display\s*=\s*visible\s*\?\s*''\s*:\s*'none'/,
  'setMatchVisibility must reveal the board layout when a match becomes visible');
assert.match(html, /setMatchVisibility\(true\);\s*renderRailPortraits\(\);/,
  'the New Match action must explicitly transition to the active board view');
assert.match(html, /body:not\(\.no-active-match\) #academyLobby\{display:none!important\}/,
  'the CSS must keep the lobby hidden during an active match');
assert.match(html, /\.academy-lobby\{[\s\S]*?overflow-y:auto;overflow-x:hidden;/,
  'the lobby must scroll vertically without horizontal overflow');
console.log('PASS: match visibility and lobby overflow regression checks');
