import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { createStudio } from '../src/core/studio.js';
import { TransitionManager } from '../src/core/transitionManager.js';

const { pages } = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const home = pages.find(page => page.id === 'home');

test('the arch, globe and dial route ray hits to their authored home actions', () => {
  const studio = createStudio(home);
  studio.updateMatrixWorld();
  for (const [x, z, target] of [[-2, -2.25, 'projects'], [2.5, -2.25, 'teaching'], [2.5, 2.25, 'experiments']]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObjects(studio.children, true);
    const piece = hit.object.userData.studioPiece;
    assert.equal(piece.userData.blockData, home.blocks.find(block => block.action?.target === target));
    piece.traverse(child => {
      if (child.isMesh) assert.ok(child.userData.studioPiece === piece, target);
    });
  }
});

test('hover lifts one section and reduced motion stops idle animation', () => {
  const studio = createStudio(home);
  const { update } = studio.userData;
  for (const piece of studio.children) {
    update(500, piece.userData.blockData.action.target, true);
    assert.deepEqual(studio.children.filter(child => child.position.y > 0), [piece]);
  }
  const pose = () => {
    studio.updateMatrixWorld();
    const matrices = [];
    studio.traverse(child => matrices.push(...child.matrixWorld.elements));
    return matrices;
  };
  update(1000, null, true);
  assert.ok(studio.children.every(child => child.position.y === 0));
  const rest = pose();
  update(2000, null, true);
  assert.deepEqual(pose(), rest);
  update(3000, null, false);
  assert.notDeepEqual(pose(), rest);
});

test('page transitions lower the entire sculpture below the floor and restore its shape', () => {
  const studio = createStudio(home);
  const manager = new TransitionManager();
  const bounds = () => new THREE.Box3().setFromObject(studio);
  const original = bounds();
  manager.setGroupProgress(studio, 0);
  assert.ok(bounds().max.y < manager.floorY);
  manager.setGroupProgress(studio, 0.5);
  const midway = bounds();
  assert.ok(midway.max.y > manager.floorY && midway.max.y < original.max.y);
  manager.setGroupProgress(studio, 1);
  assert.deepEqual(bounds(), original);
});
