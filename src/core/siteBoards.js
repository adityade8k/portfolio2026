import * as THREE from 'three';
import { gridRestHeight } from './infiniteGrid.js';
import { DEFAULT_PALETTE } from './utils.js';

const unitBlock = new THREE.BoxGeometry(1, 1, 1);
const previewMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
const transform = new THREE.Object3D();
const color = new THREE.Color();
const screenCenter = new THREE.Vector3();

export const tileRiseDuration = 860;
export const tileRiseStagger = 56;
const maxRiseStagger = 620;

export function getTileHeight(fullHeight, progress) {
  return THREE.MathUtils.lerp(Math.min(fullHeight, gridRestHeight), fullHeight, progress);
}

export function createBoardPreview(blocks, progress = 0) {
  const preview = new THREE.InstancedMesh(unitBlock, previewMaterial, blocks.length);
  for (const [index, block] of blocks.entries()) {
    const height = getTileHeight(block.height, progress);
    transform.position.set(block.worldX, height / 2, block.worldZ);
    transform.scale.set(block.worldW, height, block.worldD);
    transform.updateMatrix();
    preview.setMatrixAt(index, transform.matrix);
    preview.setColorAt(index, color.set(block.color === DEFAULT_PALETTE[0] ? '#ece4d3' : block.color));
  }
  preview.instanceMatrix.needsUpdate = true;
  preview.computeBoundingBox();
  // Culling needs room for the whole travel and the small spring overshoot.
  preview.boundingBox.min.y = 0;
  preview.boundingBox.max.y = Math.max(0, ...blocks.map(block => block.height)) + 0.2;
  preview.boundingSphere = preview.boundingBox.getBoundingSphere(new THREE.Sphere());
  return preview;
}

export class BoardRise {
  constructor(blocks, progress = 0) {
    this.blocks = blocks;
    this.progress = progress;
    this.startedAt = null;
    this.delays = new Float32Array(blocks.length);
    this.heights = blocks.map(block => getTileHeight(block.height, progress));
    this.tileIndices = new Map(blocks.map((block, index) => [block.id, index]));
  }

  applyToDetails(details) {
    if (!details) return;
    for (const tile of details.children) {
      const index = this.tileIndices.get(tile.userData.blockData.id);
      if (index !== undefined) {
        tile.scale.y = this.heights[index] / tile.userData.mesh.userData.originalHeight;
      }
    }
  }

  update(board, camera, now, reduceMotion) {
    const { group, preview, details } = board;
    const progress = getBoardProgress(camera, group.position);
    const wasRising = this.startedAt !== null;

    if (progress > 0 && this.progress === 0 && !reduceMotion) {
      const right = camera.matrixWorld.elements;
      const stagger = Math.min(tileRiseStagger, maxRiseStagger / Math.max(1, this.blocks.length - 1));
      this.blocks.map((block, index) => ({ index, screenX: block.worldX * right[0] + block.worldZ * right[2] }))
        .sort((a, b) => b.screenX - a.screenX)
        .forEach(({ index }, order) => { this.delays[index] = order * stagger; });
      this.startedAt = now;
      this.endsAt = now + tileRiseDuration + (this.blocks.length - 1) * stagger;
    }
    if (progress === 0 || reduceMotion || now >= this.endsAt) this.startedAt = null;
    if (!wasRising && this.startedAt === null && this.progress === progress) return false;
    this.progress = progress;

    for (const [index, block] of this.blocks.entries()) {
      const elapsed = this.startedAt === null ? tileRiseDuration : now - this.startedAt - this.delays[index];
      const height = getTileHeight(block.height, progress * easeTileSpring(elapsed / tileRiseDuration));
      this.heights[index] = height;
      // Grow upward from the floor while keeping the same footprint.
      preview.instanceMatrix.array[index * 16 + 5] = height;
      preview.instanceMatrix.array[index * 16 + 13] = height / 2;
    }
    preview.instanceMatrix.needsUpdate = true;
    this.applyToDetails(details);
    return this.startedAt !== null;
  }
}

export function easeTileSpring(progress) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const damping = 7;
  const frequency = 7.8;
  return 1 - Math.exp(-damping * progress) * (
    Math.cos(frequency * progress) + damping / frequency * Math.sin(frequency * progress)
  );
}

export function getBoardProgress(camera, position) {
  screenCenter.set(position.x, 1.25, position.z).project(camera);
  if (Math.abs(screenCenter.z) >= 1) return 0;
  const edge = Math.max(Math.abs(screenCenter.x), Math.abs(screenCenter.y));
  return 1 - THREE.MathUtils.smoothstep(edge, 0.78, 1.18);
}
