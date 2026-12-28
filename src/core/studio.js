import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { DEFAULT_PALETTE } from './utils.js';

const [paper, red, blue, yellow, ink] = DEFAULT_PALETTE;
const turn = 2 * Math.PI;

// The model is built on an 8 × 8 plan. Coordinates here are the left,
// bottom, and back edges of each part, so adjoining planes share a datum.
function solid(parent, geometry, color, x, y, z, stroke = 0.025) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
    color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  }));
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  if (stroke) {
    const edges = new THREE.EdgesGeometry(geometry, 20);
    const outline = new LineSegments2(
      new LineSegmentsGeometry().fromEdgesGeometry(edges),
      new LineMaterial({ color: ink, linewidth: stroke, worldUnits: true }),
    );
    edges.dispose();
    outline.raycast = () => {};
    mesh.add(outline);
  }
  return mesh;
}

function box(parent, color, x, y, z, w, h, d, stroke) {
  return solid(parent, new THREE.BoxGeometry(w, h, d), color,
    x + w / 2, y + h / 2, z + d / 2, stroke);
}

function disc(parent, color, x, y, z, r, h) {
  return solid(parent, new THREE.CylinderGeometry(r, r, h, 80), color, x, y + h / 2, z);
}

function gateway(parent) {
  // One continuous extrusion keeps the inner curve smooth from either side.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0, 3.5);
  shape.lineTo(4, 3.5);
  shape.lineTo(4, 0);
  shape.lineTo(3.09, 0);
  shape.lineTo(3.09, 1.45);
  shape.absarc(2, 1.45, 1.09, 0, Math.PI, false);
  shape.lineTo(0.91, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1.45, bevelEnabled: false, curveSegments: 40 });
  solid(parent, geometry, red, 0, 1.9, 1);
  box(parent, red, 0, 0, 1, 4, 1.9, 1.45);
  box(parent, paper, 0, 0, 2.45, 4, 1.9, 1.05);
  box(parent, ink, 0, 0, 3.5, 1, 1.9, 3.5);
  box(parent, red, 3, 0, 3.5, 1, 1.9, 3.5);
  for (let n = 0; n < 8; n++) {
    box(parent, paper, 1, 0, 3.5 + n * 0.4375, 2, 1.9 * (8 - n) / 8, 0.4375);
  }
  return solid(parent, new THREE.SphereGeometry(0.72, 64, 40), ink, 2, 3.01, 2.32, 0);
}

function observatory(parent) {
  box(parent, paper, 4, 0, 0, 1, 4, 3.5);
  box(parent, blue, 5, 0, 0, 3, 3.05, 3.5);
  box(parent, paper, 5, 3.05, 0, 3, 0.25, 3.5);
  box(parent, ink, 4, 0, 3.5, 4, 0.62, 1);
  // Longitudes and parallels are round wires, not a texture on a sphere.
  const globe = new THREE.Group();
  parent.add(globe);
  globe.position.set(6.5, 4.96, 1.75);
  globe.rotation.z = -Math.PI / 8;
  const radius = 1.42;
  const loop = (r, height) => solid(globe, new THREE.TorusGeometry(r, 0.015, 6, 96), ink, 0, height, 0, 0);
  for (let i = 0; i < 9; i++) loop(radius, 0).rotation.y = Math.PI * i / 9;
  for (let i = -5; i <= 5; i++) {
    const a = i * Math.PI / 12;
    loop(radius * Math.cos(a), radius * Math.sin(a)).rotation.x = Math.PI / 2;
  }
  solid(globe, new THREE.SphereGeometry(0.74, 64, 40), blue, 0, 0, 0, 0);
  return globe;
}

function turntable(parent) {
  box(parent, paper, 4, 0, 4.5, 1, 1.3, 2.5);
  for (let i = 0; i < 6; i++) {
    box(parent, ink, 4.15, 1.3, 4.8 + 0.34 * i, 0.7, 0.018, 0.09, 0);
  }
  box(parent, yellow, 5, 0, 4.5, 3, 1.3, 3.5);
  box(parent, paper, 1, 0, 7, 4, 0.18, 1);
  for (let i = 0; i < 8; i++) {
    box(parent, ink, 1 + i * 0.5, 0.18, 7 + 0.5 * (i % 2), 0.5, 0.012, 0.5, 0);
  }
  const stack = new THREE.Group();
  parent.add(stack);
  stack.position.set(6.5, 1.3, 6.25);
  disc(stack, ink, 0, 0, 0, 1.16, 0.16);
  disc(stack, yellow, 0, 0.16, 0, 1.16, 1.04);
  disc(stack, ink, 0, 1.2, 0, 0.55, 0.035);
  box(stack, ink, -0.046, 1.2, -1.16, 0.092, 0.035, 0.7, 0);
  for (let i = 0; i < 21; i++) {
    const a = i * turn / 24;
    const l = i % 5 ? 0.1 : 0.2;
    const mark = box(parent, ink, 6.48, 1.3, 6.25 - l / 2, 0.04, 0.02, l, 0);
    mark.position.x -= 1.34 * Math.sin(a);
    mark.position.z -= 1.34 * Math.cos(a);
    mark.rotation.y = a;
  }
  return stack;
}

export function createStudio(page) {
  const studio = new THREE.Group();
  studio.name = 'page-home';
  const pieces = new Map();
  for (const [target, build] of [['projects', gateway], ['teaching', observatory], ['experiments', turntable]]) {
    const blockData = page.blocks.find(b => b.action?.target === target);
    const piece = new THREE.Group();
    piece.position.set(-4, 0, -4);
    piece.userData = { isBlockMesh: true, blockData, originalY: 0, originalHeight: 1 };
    studio.add(piece);
    const movingPart = build(piece);
    piece.traverse(child => { if (child.isMesh) child.userData.studioPiece = piece; });
    pieces.set(target, { piece, movingPart });
  }

  studio.userData.update = (time, active, reduced) => {
    for (const [target, { piece, movingPart }] of pieces) {
      const lift = target === active ? 0.34 : 0;
      piece.position.y = THREE.MathUtils.lerp(piece.position.y, lift, reduced ? 1 : 0.15);
      if (target === 'projects') movingPart.position.y = 3.01 + (reduced ? 0 : 0.21 * Math.sin(time * 0.0017));
      if (target === 'teaching') movingPart.rotation.y = reduced ? 0 : time * 0.00019;
      if (target === 'experiments') movingPart.rotation.y = 0.55 + piece.position.y * 4;
    }
  };
  return studio;
}
