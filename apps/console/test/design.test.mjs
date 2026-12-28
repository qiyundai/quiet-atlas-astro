import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

test('Component CSS uses declared tokens and the shared breakpoints', async () => {
  const files = (await readdir('src', { recursive: true })).filter(path => path.endsWith('.css'));
  const styles = await Promise.all(files.map(path => readFile(join('src', path), 'utf8')));
  const tokens = await readFile('src/styles/tokens.css', 'utf8');
  const queries = new Set(tokens.match(/@media [^{]+/g));
  const declared = new Set([...styles.join('\n').matchAll(/(--[\w-]+)\s*:/g)].map(match => match[1]));

  for (const [index, css] of styles.entries()) {
    const file = files[index];
    for (const [, name] of css.matchAll(/var\((--[\w-]+)\s*\)/g)) {
      assert.ok(declared.has(name), `${file} references undefined ${name}`);
    }
    if (file.endsWith('tokens.css')) continue;
    for (const media of css.match(/@media [^{]+/g) ?? []) assert.ok(queries.has(media), file + ' ' + media);
    const declarations = css.replace(/@media [^{]+/g, '');
    assert.doesNotMatch(declarations, /#[\da-f]{3,8}\b|(?:rgb|hsl|oklch)a?\(|\d(?:px|rem|em|ch|vw|vh|ms|s)\b/i, file);
  }
});
