import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getProjectTags, normalizeTag } from '../src/core/projectTags.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { timeline, tracks } from '../src/data/timeline.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));

test('timeline distinguishes work, teaching and study in reverse order by start date', () => {
  assert.equal(new Set(timeline.map((row) => row.organization)).size, timeline.length);
  const starts = timeline.map(row => row.start);
  assert.deepEqual(starts, [...starts].sort().reverse());
  assert.deepEqual(Object.fromEntries(timeline.map(row => [row.organization, row.kinds])), {
    'NYU K-12 STEM': ['teaching'],
    'NYU Tandon MakerSpace': ['work'],
    'NYU ITP': ['study'],
    'BITS Design School': ['work', 'teaching'],
    'Cloudworx Studio': ['work'],
    'Srishti Manipal': ['teaching'],
    'Conscious Circle': ['work'],
    'Hoansi Studios': ['work'],
    'Srishti Institute': ['study'],
  });
});

test('simultaneous roles branch without treating adjacent jobs or shared calendar years as overlaps', () => {
  const byName = new Map(timeline.map(row => [row.organization, row]));
  const workshop = byName.get('NYU K-12 STEM');
  assert.equal(workshop.dates, 'Jun–Jul 2026');
  const study = { organization: 'NYU ITP', kind: 'study', through: null };
  assert.deepEqual(workshop.alongside, [
    { organization: 'NYU Tandon MakerSpace', kind: 'work', through: null },
    study,
  ]);
  assert.deepEqual(byName.get('NYU Tandon MakerSpace').alongside, [study]);
  assert.deepEqual(byName.get('NYU ITP').alongside, []);
  assert.deepEqual(byName.get('BITS Design School').alongside, []);
  assert.deepEqual(byName.get('Conscious Circle').alongside, []);
  assert.deepEqual(byName.get('Hoansi Studios').alongside, [
    { organization: 'Srishti Institute', kind: 'study', through: null },
  ]);
  const teaching = workshop.branches.find(b => b.marker);
  assert.equal(tracks[teaching.above], 'work');
  assert.equal(tracks[teaching.below], 'work');
  assert.deepEqual(new Set(workshop.branches.map(b => b.kind)), new Set(tracks));
});

test('the two separate overlaps with guest teaching end at their respective months', () => {
  const teaching = timeline.find(row => row.organization === 'Srishti Manipal');
  const developer = timeline.find(row => row.organization === 'Cloudworx Studio');
  assert.deepEqual(teaching.alongside, [
    { organization: 'Conscious Circle', kind: 'work', through: 'Dec 2022' },
  ]);
  assert.deepEqual(developer.alongside, [
    { organization: 'Srishti Manipal', kind: 'teaching', through: 'Apr 2024' },
  ]);
});

test('a teaching fellowship has both labels but only one role and one path', () => {
  const fellowship = timeline.find(row => row.organization === 'BITS Design School');
  assert.deepEqual(fellowship.kinds, ['work', 'teaching']);
  assert.equal(fellowship.branches.length, 1);
  assert.equal(fellowship.branches[0].marker, true);
  assert.equal(fellowship.branches[0].kind, 'work');
});

test('branch connections meet across rows and mark only the role that starts on that row', () => {
  for (const [i, row] of timeline.entries()) {
    const { branches } = row;
    assert.deepEqual(branches.filter(b => b.marker).map(b => b.kind), [row.kinds[0]]);
    assert.deepEqual(branches.filter(b => !b.marker).map(b => b.kind), row.alongside.map(role => role.kind));
    assert.equal(new Set(branches.map(b => b.lane)).size, branches.length);
    assert.ok(branches.every(b => tracks[b.lane] === b.kind));
    if (i === timeline.length - 1) assert.ok(branches.every(b => b.below === undefined));
    else assert.deepEqual(new Set(branches.map(b => b.below)), new Set(timeline[i + 1].branches.map(b => b.above)));
  }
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
