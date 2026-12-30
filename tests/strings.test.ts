import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPart, lettersOf } from '../src/core/clock.js';
import { SCENES } from '../src/core/scenes.js';
import { EN } from '../src/shared/strings.en.js';
import { ES } from '../src/shared/strings.es.js';
import { FR } from '../src/shared/strings.fr.js';
import { PT } from '../src/shared/strings.pt.js';

/** Spanish names come with the drawings; every other language brings its own. The rest of the texts, the types check. */
test('every scene and character has a name in each language', () => {
  for (const words of [EN, FR, PT]) {
    assert.deepEqual(Object.keys(words.scenes).sort(), SCENES.map((s) => s.id).sort());
    assert.deepEqual(Object.keys(words.cast).sort(), SCENES.flatMap((s) => s.cast.map((c) => c.id)).sort());
  }
});

test('the date of any day comes apart in each language', () => {
  for (const { lang } of [ES, EN, FR, PT]) {
    for (let day = 1; day <= 366; day++) {
      const date = new Date(2028, 0, day).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
      for (const { path } of lettersOf('08:05', date)) assert.ok(isPart(path), `${date}: ${path}`);
    }
  }
});
