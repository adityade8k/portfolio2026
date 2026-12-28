import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getProjectTags, normalizeTag } from '../src/core/projectTags.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { timeline } from '../src/data/timeline.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));

test('timeline features work and study in reverse order by start year', () => {
  assert.deepEqual(new Set(timeline.map((row) => row.kind)), new Set(['work', 'study']));
  assert.equal(new Set(timeline.map((row) => row.organization)).size, timeline.length);
  const starts = timeline.map((row) => Number.parseInt(row.dates, 10));
  assert.ok(starts.every((year, index) => year <= (starts[index - 1] ?? Infinity)));
});

test('each timeline row links to an organization with work in the active galleries', () => {
  const { tags } = createTagsPage(data);
  const pages = new Map(data.pages.map((page) => [page.id, page]));
  const activeTags = new Set(['projects', 'experiments', 'teaching'].flatMap((category) =>
    pages.get(category).projectItems.flatMap((item) => getProjectTags(pages.get(item.target).projectDetails)),
  ).map(normalizeTag));

  for (const { organization, tag } of timeline) {
    assert.equal(tags.find((entry) => entry.id === tag)?.kind, 'organization', organization);
    assert.ok(activeTags.has(tag), organization);
  }
});
