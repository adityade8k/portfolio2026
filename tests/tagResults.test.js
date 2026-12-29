import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boardSize, catalogueBoard } from '../src/core/board.js';
import { getWorkCaption, getWorkIndexItems, isCataloguePage } from '../src/core/projectNavigation.js';
import { getProjectTags, normalizeTag } from '../src/core/projectTags.js';
import { hasBlockAction } from '../src/core/readingView.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { createTagProjectPage } from '../src/core/tagResults.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const byId = new Map(data.pages.map(page => [page.id, page]));
const directory = createTagsPage(data);
const items = ['projects', 'experiments', 'teaching'].flatMap(id => byId.get(id).projectItems);
const targets = entries => entries.map(item => item.target);

test('topic, organization and year filters match the active work in the directory exactly', () => {
  for (const { id, label, kind } of directory.tags) {
    const page = createTagProjectPage(data, id);
    assert.equal(page.id, 'tag:' + id);
    assert.ok(isCataloguePage(page.id));
    assert.equal(page.title, label);
    assert.equal(page.tagKind, kind);
    assert.equal(page.backTarget, 'tags');
    const matches = items.filter(({ target }) =>
      getProjectTags(byId.get(target).projectDetails).some(value => normalizeTag(value) === id));
    assert.deepEqual(targets(page.projectItems).sort(), targets(matches).sort(), label);
    assert.equal(page.projectItems.length === 0, directory.emptyTagIds.includes(id), label);
  }
});

test('year filters use the authored dates for the printer dashboard, Powai, and animation', () => {
  const latest = createTagProjectPage(data, '2027');
  assert.equal(latest.tagKind, 'year');
  assert.deepEqual(targets(latest.projectItems), ['threeDPrinterDashboard']);
  assert.ok(targets(createTagProjectPage(data, '2025').projectItems).includes('powaiYear1'));
  assert.ok(!targets(createTagProjectPage(data, '2026').projectItems).includes('powaiYear1'));
  assert.ok(targets(createTagProjectPage(data, '2020').projectItems).includes('animatedVideoProduction'));
  const earliest = createTagProjectPage(data, '2019');
  assert.equal(earliest.tagKind, 'year');
  assert.deepEqual(targets(earliest.projectItems).sort(), ['animatedVideoProduction', 'plasticSweeper']);
});

test('XR results normalize the tag and show the VR kitchen and instrument before older work and placeholders', () => {
  const page = createTagProjectPage({ ...data, pages: [...data.pages, directory] }, '  XR / VR ', 'astralProjection');
  assert.equal(page.id, 'tag:xr-vr');
  assert.equal(page.title, 'XR / VR');
  assert.equal(page.backTarget, 'astralProjection');
  const blocks = catalogueBoard(page, false, data.pages);
  assert.equal(blocks.find(b => b.action?.type === 'back')?.action.target, 'astralProjection');
  const displayed = blocks.filter(b => b.face === 'work').map(b => b.action.target);
  assert.deepEqual(displayed.slice(0, 2), ['thodaAurBhuno', 'xrToneSynthesizerBeatSequencer']);
  assert.deepEqual(displayed.slice(-2), ['nyuK12XrCohort2026', 'astralProjection']);
});

test('a result listed twice appears once and keeps the organization label from modal metadata', () => {
  const organization = { id: 'studio-1', label: 'Studio One' };
  const projectDetails = { modal: { metadata: { organizations: [organization] } } };
  const sample = { pages: [
    { id: 'projects', projectItems: [{ target: 'included' }] },
    { id: 'teaching', projectItems: [{ target: 'included' }] },
    { id: 'included', projectDetails },
    { id: 'unlisted', projectDetails },
  ] };
  const page = createTagProjectPage(sample, 'studio-1');
  assert.equal(page.title, organization.label);
  assert.equal(page.tagKind, 'organization');
  assert.deepEqual(targets(page.projectItems), ['included']);
});

function checkFrame(page, blocks, portrait, compact) {
  const [width, depth] = boardSize(page, portrait, compact);
  const gap = 0.08;
  const epsilon = 1e-8;
  // Restore the seam before checking that the rectangles exactly tile the board.
  const rects = blocks.map(b => ({ ...b, w: b.worldW + gap, d: b.worldD + gap }));
  assert.equal(new Set(blocks.map(b => b.id)).size, blocks.length, page.id);
  let area = 0;
  for (const [i, a] of rects.entries()) {
    assert.ok(a.worldW > 0 && a.worldD > 0 && a.height > 0, a.id);
    assert.ok(2 * Math.abs(a.worldX) + a.w <= width + epsilon, a.id);
    assert.ok(2 * Math.abs(a.worldZ) + a.d <= depth + epsilon, a.id);
    area += a.w * a.d;
    for (const b of rects.slice(i + 1)) {
      assert.ok(2 * Math.abs(a.worldX - b.worldX) + epsilon >= a.w + b.w ||
        2 * Math.abs(a.worldZ - b.worldZ) + epsilon >= a.d + b.d, a.id + ' overlaps ' + b.id);
    }
  }
  assert.ok(Math.abs(area - width * depth) < epsilon, page.id);
}

function checkPager(blocks, index, count) {
  assert.ok(!blocks.some(b => b.face === 'range' || b.face === 'counter' || b.action?.type === 'carousel'));
  const controls = blocks.filter(b => b.action?.type === 'cataloguePage');
  const cubes = blocks.filter(b => b.subtype === 'pageIndicator');
  assert.equal(controls.length, count === 1 ? 0 : count + 2);
  assert.equal(cubes.length, count === 1 ? 0 : count);
  if (count === 1) return;
  for (const [face, direction] of [['previous', -1], ['next', 1]]) {
    assert.deepEqual(controls.find(b => b.face === face)?.action, { type: 'cataloguePage', direction });
  }
  for (const [pageIndex, cube] of cubes.entries()) {
    assert.deepEqual(cube.action, { type: 'cataloguePage', pageIndex });
    assert.equal(cube.pageIndex, pageIndex);
    assert.equal(cube.isCurrentPage, pageIndex === index);
  }
}

for (const [view, portrait, compact, capacity] of [
  ['desktop', false, false, 10], ['portrait', true, false, 5], ['compact landscape', false, true, 4],
]) {
  test(view + ' tag boards show every match in catalogue order and retain page and return controls', () => {
    for (const { id, label } of directory.tags) {
      const page = createTagProjectPage(data, id);
      const expected = targets(getWorkIndexItems(page, data.pages));
      const count = Math.max(1, Math.ceil(expected.length / capacity));
      const render = pageIndex => catalogueBoard(page, portrait, data.pages, { compact, pageIndex });
      const sheets = Array.from({ length: count }, (_, i) => render(i));
      for (const [index, blocks] of sheets.entries()) {
        checkFrame(page, blocks, portrait, compact);
        checkPager(blocks, index, count);
        const heading = blocks.find(b => b.face === 'tagHeading');
        assert.equal(heading?.content.text, label, id);
        assert.equal(heading.count, expected.length);
        assert.ok(blocks.some(b => b.action?.type === 'back' && b.action.target === 'tags'));
        assert.ok(blocks.some(b => b.action?.type === 'state' && b.action.target === 'home'));
        assert.equal(blocks.some(b => /no projects/i.test(b.content?.text)), !expected.length, id);
        const keys = blocks.filter(b => b.face === 'work');
        const batch = expected.slice(index * capacity, (index + 1) * capacity);
        assert.deepEqual(keys.map(key => key.action.target), batch, id);
        for (const key of keys) {
          assert.ok(hasBlockAction(key), key.id);
          const { target } = key.action;
          const details = byId.get(target).projectDetails;
          const caption = getWorkCaption(details);
          assert.equal(key.action.type, 'state');
          assert.equal(key.content.title, caption.title, target);
          assert.equal(key.content.subtitle, caption.subtitle, target);
          const { src, art, alt } = key.content;
          if (!details.image || details.placeholder) {
            assert.ok(!src && !art, target);
          } else {
            assert.equal(src, details.image, target);
            assert.equal(alt, details.imageAlt, target);
            assert.ok(art[0] > 0 && art[0] <= key.worldW && art[1] > 0 && art[1] <= key.worldD, target);
          }
        }
      }
      if (count > 1) {
        assert.deepEqual(render(-1), sheets.at(-1));
        assert.deepEqual(render(count), sheets[0]);
      }
    }
  });
}
