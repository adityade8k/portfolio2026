import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createGridBlocks, getBlockFootprints, getLayoutFootprints, InfiniteGrid } from '../src/core/infiniteGrid.js';

test('grid cells keep their positions and heights when the viewport moves away and returns', () => {
  const small = createGridBlocks({ minX: -3, maxX: 2, minZ: -2, maxZ: 3 });
  const large = createGridBlocks({ minX: -8, maxX: 8, minZ: -8, maxZ: 8 });
  const byPosition = new Map(large.map((block) => [`${block.x},${block.z}`, block]));
  small.forEach((block) => assert.deepEqual(byPosition.get(`${block.x},${block.z}`), block));
  assert.ok(small.every((block) => block.height < 0.9));
});

test('every grid patch is tiled completely, apart from the intentional narrow gaps', () => {
  for (let z = -5; z <= 5; z++) {
    for (let x = -5; x <= 5; x++) {
      const blocks = createGridBlocks({ minX: x, maxX: x, minZ: z, maxZ: z });
      const area = blocks.reduce((total, block) => total + (block.width + 0.08) * (block.depth + 0.08), 0);
      assert.ok(Math.abs(area - 4.8) < 0.000001);
    }
  }
});

test('a board reserves the same grid area before and after its blocks mount', () => {
  const group = new THREE.Group();
  group.position.set(32, -0.72, -46);
  const layout = [
    { worldX: -2, worldZ: 0, worldW: 3, worldD: 4 },
    { worldX: 2, worldZ: 0, worldW: 3, worldD: 4 },
    { worldX: 0, worldZ: 4, worldW: 2, worldD: 2, gapX: 0.12, outsideProject: true },
    { worldX: -1, worldZ: 6, worldW: 1, worldD: 1, outsideProject: true, subtype: 'pageIndicator' },
    { worldX: 1, worldZ: 6, worldW: 1, worldD: 1, outsideProject: true, subtype: 'pageIndicator' },
  ];
  for (const blockData of layout) {
    const block = new THREE.Group();
    block.position.set(blockData.worldX, 0, blockData.worldZ);
    block.userData = { blockData, mesh: new THREE.Mesh() };
    group.add(block);
  }
  assert.deepEqual(getLayoutFootprints(layout, group.position), getBlockFootprints([group]));
});

test('the grid covers every viewport corner across phone, desktop, and the full gallery journey', () => {
  const grid = new InfiniteGrid();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const intersection = new THREE.Vector3();
  for (const aspect of [390 / 844, 613 / 724, 1440 / 1000, 3440 / 1440]) {
    const size = Math.max(12.8, 12.4 / aspect);
    const camera = new THREE.OrthographicCamera(-size * aspect / 2, size * aspect / 2, size / 2, -size / 2, 0.1, 500);
    for (const x of [0, 20, 50, 97]) {
      const target = new THREE.Vector3(x, 0.6, -x * 0.577);
      camera.position.copy(target).add(new THREE.Vector3(3, 8, 5));
      camera.lookAt(target);
      grid.update(camera);
      const bounds = JSON.parse(grid.lastBounds);
      for (const nx of [-1, 1]) for (const ny of [-1, 1]) {
        ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
        ray.ray.intersectPlane(plane, intersection);
        assert.ok(intersection.x > bounds.minX * 2.4 && intersection.x < (bounds.maxX + 1) * 2.4);
        assert.ok(intersection.z > bounds.minZ * 2 && intersection.z < (bounds.maxZ + 1) * 2);
      }
      assert.ok(grid.blocks.count > 0);
      assert.equal(grid.edges.geometry.instanceCount, grid.blocks.count);
    }
  }
});

test('the zoomed-out grid covers the full viewport within its instance budget and leaves every board clear', () => {
  const grid = new InfiniteGrid();
  const capacity = grid.blocks.instanceMatrix.count;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const point = new THREE.Vector3();
  const boards = [];
  for (let row = -3; row <= 3; row++) {
    for (let column = -3; column <= 3; column++) {
      const x = column * 22;
      const z = row * 19;
      boards.push({ minX: x - 7.2, maxX: x + 7.2, minZ: z - 6.6, maxZ: z + 6.6 });
    }
  }
  grid.setExclusions(boards);

  for (const aspect of [320 / 844, 1440 / 900, 3440 / 1440]) {
    const height = Math.max(145, 160 / aspect);
    const width = height * aspect;
    const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 500);
    camera.position.set(4, 190, 16);
    camera.lookAt(0, 0, 0);
    grid.update(camera);

    const bounds = JSON.parse(grid.lastBounds);
    assert.ok(bounds.patchScale > 1);
    assert.ok(grid.blocks.count > 0 && grid.blocks.count <= capacity);
    assert.equal(grid.edges.geometry.instanceCount, grid.blocks.count);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      assert.ok(ray.ray.intersectPlane(plane, point));
      assert.ok(point.x > bounds.minX * 2.4 * bounds.patchScale);
      assert.ok(point.x < (bounds.maxX + 1) * 2.4 * bounds.patchScale);
      assert.ok(point.z > bounds.minZ * 2 * bounds.patchScale);
      assert.ok(point.z < (bounds.maxZ + 1) * 2 * bounds.patchScale);
    }
    for (const block of grid.renderedBlocks) {
      const overlap = boards.some((board) => block.x - block.width / 2 < board.maxX &&
        block.x + block.width / 2 > board.minX && block.z - block.depth / 2 < board.maxZ &&
        block.z + block.depth / 2 > board.minZ);
      assert.equal(overlap, false);
    }
  }
});
