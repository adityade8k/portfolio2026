import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { gridRestHeight } from '../src/core/infiniteGrid.js';
import { isWorkCategory } from '../src/core/projectNavigation.js';
import { createSiteMap } from '../src/core/siteMap.js';
import { BoardRise, createBoardPreview, getBoardProgress, tileRiseDuration, tileRiseStagger } from '../src/core/siteBoards.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { createTagProjectPage } from '../src/core/tagResults.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const directory = createTagsPage(data);
const sitePages = [...data.pages, directory, ...directory.tags.map(tag => createTagProjectPage(data, tag.id))];

test('all board pages have map positions, with a spare position for unknown tag URLs', () => {
  const unknown = createTagProjectPage(data, 'a-future-tag');
  const { entries, bounds, fallback, labels } = createSiteMap([...sitePages, unknown]);
  assert.deepEqual([...entries.keys()].sort(), sitePages.filter(page => page.template !== 'overlay')
    .map(page => page.id).sort());
  assert.ok(fallback.z > bounds.maxZ);
  assert.deepEqual(labels.filter(label => label.pageId).map(label => label.pageId),
    ['home', 'projects', 'teaching', 'experiments', 'tags']);
});

test('each published project belongs to a work category on the map', () => {
  const { labels } = createSiteMap(sitePages);
  const categoryProjects = data.pages.filter(page => isWorkCategory(page.id))
    .flatMap(page => page.projectItems.map(item => item.target));
  const projectPages = data.pages.filter(page => page.projectDetails).map(page => page.id);
  assert.deepEqual(categoryProjects.sort(), projectPages.sort());
  assert.ok(!labels.some(label => label.text === 'More work'));
});

test('responsive boards keep their positions and fit within the map with space between them', () => {
  const desktop = createSiteMap(sitePages);
  for (const options of [{}, { compact: true }, { portrait: true, compact: true }]) {
    const { entries, bounds, fallback, labels } = createSiteMap(sitePages, options);
    assert.deepEqual(fallback, desktop.fallback);
    assert.deepEqual(labels, desktop.labels);
    const boards = [...entries];
    for (const [index, [id, { x, z, width, depth }]] of boards.entries()) {
      assert.ok(Number.isInteger(x) && Number.isInteger(z), id);
      assert.equal(x, desktop.entries.get(id).x, id);
      assert.equal(z, desktop.entries.get(id).z, id);
      assert.ok(x - width / 2 >= bounds.minX && x + width / 2 <= bounds.maxX, id);
      assert.ok(z - depth / 2 >= bounds.minZ && z + depth / 2 <= bounds.maxZ, id);
      for (const [otherId, other] of boards.slice(index + 1)) {
        assert.ok(Math.abs(x - other.x) > (width + other.width) / 2 ||
          Math.abs(z - other.z) > (depth + other.depth) / 2, `${id} and ${otherId} share board space`);
      }
    }
  }
});

test('a board rises to full height as the camera brings it into view', () => {
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
  camera.position.set(0, 12, 12);
  camera.lookAt(0, 1.25, 0);
  camera.updateMatrixWorld();

  const destination = new THREE.Vector3(15, 0, 0);
  assert.equal(getBoardProgress(camera, destination), 0);
  camera.position.x = 5;
  camera.lookAt(5, 1.25, 0);
  camera.updateMatrixWorld();
  const entering = getBoardProgress(camera, destination);
  assert.ok(entering > 0 && entering < 1);
  camera.position.x = 15;
  camera.lookAt(15, 1.25, 0);
  camera.updateMatrixWorld();
  assert.equal(getBoardProgress(camera, destination), 1);
});

test('tiles grow from filler height, with the camera-right tile rising first', () => {
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
  camera.position.set(12, 12, 0);
  camera.lookAt(0, 1.25, 0);
  camera.updateMatrixWorld();
  const blocks = [
    { id: 'screen-left', worldX: 2, worldZ: 2, height: 2.4, worldW: 1, worldD: 1 },
    { id: 'screen-right', worldX: -2, worldZ: -2, height: 2.4, worldW: 1, worldD: 1 },
    { id: 'short-indicator', worldX: 0, worldZ: 0, height: 0.25, worldW: 1, worldD: 1 },
  ];
  const details = new THREE.Group();
  for (const blockData of blocks) {
    const tile = new THREE.Group();
    const mesh = new THREE.Object3D();
    // Catalogue markers can change height while reusing their original mesh.
    const originalHeight = blockData.id === 'short-indicator' ? 0.35 : blockData.height;
    mesh.userData.originalHeight = originalHeight;
    mesh.position.y = originalHeight / 2;
    tile.add(mesh);
    tile.userData = { blockData, mesh };
    details.add(tile);
  }
  const group = new THREE.Group();
  const preview = createBoardPreview(blocks);
  const board = { group, preview, details };
  const rise = new BoardRise(blocks);
  rise.applyToDetails(details);
  const detailHeight = tile => tile.scale.y * tile.userData.mesh.userData.originalHeight;
  const assertFloorAnchored = () => {
    for (const [index, tile] of details.children.entries()) {
      const height = preview.instanceMatrix.array[index * 16 + 5];
      const center = preview.instanceMatrix.array[index * 16 + 13];
      assert.ok(Math.abs(center - height / 2) < 1e-6);
      assert.equal(tile.position.y, 0);
      assert.ok(Math.abs(height - detailHeight(tile)) < 1e-6);
    }
  };

  group.position.z = 20;
  assert.equal(rise.update(board, camera, 1000, false), false);
  assert.deepEqual(details.children.map(detailHeight), [gridRestHeight, gridRestHeight, 0.25]);
  assertFloorAnchored();
  group.position.z = 0;
  assert.equal(rise.update(board, camera, 1100, false), true);
  rise.update(board, camera, 1100 + tileRiseStagger / 2, false);
  const [left, right] = details.children;
  assert.ok(detailHeight(right) > detailHeight(left));
  assert.equal(detailHeight(left), gridRestHeight);
  assertFloorAnchored();

  rise.update(board, camera, 1100 + tileRiseDuration * 0.4, false);
  assert.ok(detailHeight(right) > blocks[1].height, 'each rising tile has a small overshoot');
  assert.equal(rise.update(board, camera, 1100 + tileRiseDuration + 2 * tileRiseStagger, false), false);
  assert.deepEqual(details.children.map(detailHeight), blocks.map(block => block.height));
  assertFloorAnchored();

  group.position.z = 20;
  rise.update(board, camera, 2300, false);
  assert.deepEqual(details.children.map(detailHeight), [gridRestHeight, gridRestHeight, 0.25]);
  group.position.z = 0;
  assert.equal(rise.update(board, camera, 2400, true), false);
  assert.deepEqual(details.children.map(detailHeight), blocks.map(block => block.height));
  preview.dispose();
});
