import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { generateLayout, TILE_GRID } from '../src/core/layoutEngine.js';
import { getWorkIndexItems } from '../src/core/projectNavigation.js';
import { getProjectTags, normalizeTag } from '../src/core/projectTags.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { resultBlocks, resultRows, resultsPerPage } from '../src/core/tagResults.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const pages = new Map(data.pages.map(page => [page.id, page]));
const items = ['projects', 'experiments', 'teaching'].flatMap(id => pages.get(id).projectItems);
const results = createTagsPage(data).tags.map(({ id, label }) => {
  const projectItems = items.filter(item =>
    getProjectTags(pages.get(item.target).projectDetails).map(normalizeTag).includes(id));
  const blocks = resultBlocks(`tag:${id}`, label, 'tags', projectItems.length);
  return { id: `tag:${id}`, template: 'projectList', blocks, projectItems };
});

test('XR results lead with the documented instrument and include the workshop and Astral Projection', () => {
  const page = results.find(page => page.id === 'tag:xr-vr');
  const count = Math.ceil(page.projectItems.length / resultsPerPage);
  const targets = Array.from({ length: count }, (_, i) => resultRows(page, data.pages, i))
    .flat()
    .filter(row => row.face === 'result').map(row => row.action.target);
  assert.equal(targets[0], 'xrToneSynthesizerBeatSequencer');
  assert.deepEqual(targets.slice(-2), ['nyuK12XrCohort2026', 'astralProjection']);
});

test('tag pages pair each thumbnail with its title in work index order and paginate only when needed', () => {
  for (const page of results) {
    const expected = getWorkIndexItems(page, data.pages);
    const count = Math.ceil(expected.length / resultsPerPage);
    assert.ok(page.blocks.every(b => !b.carouselDynamic), page.id);
    const arrows = page.blocks.filter(b => b.action?.type === 'carousel');
    assert.deepEqual(arrows.map(b => b.action.direction), count > 1 ? [-1, 1] : [], page.id);
    assert.equal(page.blocks.find(b => b.action?.type === 'back').action.target, 'tags');
    if (!count) {
      const rows = resultRows(page, data.pages, 0);
      assert.equal(rows.length, 1);
      assert.match(rows[0].content.text, /no projects/i);
    }
    for (let index = 0; index < count; index++) {
      const [counter, ...rows] = resultRows(page, data.pages, index);
      assert.ok([counter, ...rows].every(b => b.carouselDynamic), page.id);
      assert.equal(counter.content.text, `${index + 1} / ${count}`);
      const batch = expected.slice(index * resultsPerPage, (index + 1) * resultsPerPage);
      assert.deepEqual(rows.map(b => b.action.target), batch.flatMap(item => [item.target, item.target]), page.id);
      assert.deepEqual(rows.map(b => b.content.src ?? b.content.label), batch.flatMap(item => [item.thumbnail, item.title]));
    }
  }
});

test('swapping only dynamic rows, fillers and counter preserves a full collision-free grid', () => {
  const { cols, rows } = TILE_GRID;
  for (const page of results) {
    const count = Math.max(1, Math.ceil(page.projectItems.length / resultsPerPage));
    let fixed;
    for (let index = 0; index < count; index++) {
      const blocks = [...page.blocks, ...resultRows(page, data.pages, index)];
      const layout = generateLayout({ ...page, blocks }, { fillerRings: 0 });
      if (count > 1) {
        assert.deepEqual(layout.filter(b => !b.carouselDynamic).map(b => b.id).sort(), page.blocks.map(b => b.id).sort());
      }
      fixed ??= layout.filter(b => !b.carouselDynamic);
      const frame = [...fixed, ...layout.filter(b => b.carouselDynamic)];
      for (const block of blocks) assert.ok(frame.some(b => b.id === block.id), block.id);
      const cells = new Set();
      for (const block of frame) {
        for (let y = block.gridY; y < block.gridY + block.gridH; y++) {
          for (let x = block.gridX; x < block.gridX + block.gridW; x++) {
            assert.ok(x >= 0 && x < cols && y >= 0 && y < rows);
            const cell = y * cols + x;
            assert.ok(!cells.has(cell), `${page.id} page ${index + 1} overlaps at ${x},${y}`);
            cells.add(cell);
          }
        }
      }
      assert.equal(cells.size, cols * rows, page.id);
    }
  }
});
