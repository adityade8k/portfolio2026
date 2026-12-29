import * as THREE from 'three';
import { DEFAULT_PALETTE } from './utils.js';

const [paper, , blue, yellow, ink] = DEFAULT_PALETTE;
const pad = n => String(n).padStart(2, '0');
const titleCase = text => text.toLowerCase().replace(/\s+/g, ' ').replace(/(^|& )\w/g, c => c.toUpperCase());

// Keep corner previews scoped to the destination, tag kind or reading plate.
const corners = {
  name: 'bottom-left',
  intro: 'top-left',
  projects: 'bottom-left',
  teaching: 'top-right',
  experiments: 'bottom-left',
  about: 'bottom-left',
  tags: 'bottom-right',
  headline: 'bottom-left',
  description: 'top-left',
  more: 'bottom-left',
  external: 'bottom-left',
  heading: 'bottom-left',
  tagSection: 'bottom-left',
  topic: 'bottom-left',
  organization: 'bottom-left',
  year: 'bottom-right',
  tagHeading: 'bottom-left',
};

function textRole({ face, action, tagKind }) {
  if (face === 'tag') return tagKind;
  if (face === 'group' || face === 'tab') return 'tagSection';
  return face === 'primary' || face === 'section' || face === 'utility' ? action?.target : face;
}

// For local layout experiments, redraw only the affected textures. The same
// role keeps its alignment when a new project or orientation is loaded.
export function previewCorner(group, hit) {
  const role = textRole(hit.object.userData.blockData);
  if (!corners[role] || hit.face.normal.y <= 0) return;
  const { x, y } = hit.uv;
  corners[role] = (y > 0.5 ? 'top-' : 'bottom-') + (x < 0.5 ? 'left' : 'right');
  group.traverse(({ userData: { blockData, print } }) => {
    if (!print || textRole(blockData) !== role) return;
    const map = print.material.map;
    drawPrint(blockData, map.image);
    map.needsUpdate = true;
  });
}

// Reprint just the two affected keys when browsing the catalogue in place.
export function selectWork(group, target) {
  for (const { userData: { blockData, mesh } } of group.children) {
    if (blockData?.face !== 'work') continue;
    const selected = blockData.action.target === target;
    if (Boolean(blockData.selected) === selected) continue;
    blockData.selected = selected;
    const map = mesh.userData.print.material.map;
    drawPrint(blockData, map.image);
    map.needsUpdate = true;
  }
}

// Print in world units on the top face itself. The same measured type and
// arrow geometry scale with the key, including during camera moves and zooms.
function drawPrint(block, canvas) {
  const { worldW: w, worldD: d, face } = block;
  const color = block.selected ? (block.color === yellow ? ink : yellow) : block.color;
  const [edge, align] = corners[textRole(block)]?.split('-') ?? [];
  const oppositeX = inset => align === 'right' ? inset : w - inset;
  const oppositeY = inset => edge === 'bottom' ? inset : d - inset;
  const density = Math.min(170, 1900 / Math.max(w, d));
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(d * density);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(canvas.width / w, canvas.height / d);
  const fg = color === blue || color === ink ? paper : ink;
  const label = block.content?.text ?? block.content?.label ?? '';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, d);
  ctx.fillStyle = ctx.strokeStyle = fg;

  function type(text, x, y, maxW, maxH, size, { weight = 700, tracking = -0.035,
    lineHeight = 1.04, wrap = false, mono = false, align = 'left', edge } = {}) {
    if (!text) return;
    let lines, metrics, leading;
    // Canvas uses CSS pixel font sizes. Work in a larger typesetting space
    // to avoid sub-pixel rounding and browser minimum font sizes.
    ctx.save();
    ctx.translate(x, y);
    const stretch = face === 'intro' || face === 'description' ? 1.08 : 1.12;
    maxH /= stretch;
    ctx.scale(0.01, 0.01 * stretch);
    for (let attempt = 0; attempt < 24; attempt++) {
      ctx.font = weight + ' ' + Math.round(size * 100) + 'px ' +
        (mono ? 'Menlo, Consolas, monospace' : 'UniversPortfolio, Helvetica, sans-serif');
      ctx.letterSpacing = (tracking * size * 100) + 'px';
      lines = [];
      for (const paragraph of text.split('\n')) {
        let line = '';
        for (const word of paragraph.split(' ')) {
          const next = line ? line + ' ' + word : word;
          if (wrap && line && ctx.measureText(next).width > maxW * 100) {
            lines.push(line);
            line = word;
          } else line = next;
        }
        lines.push(line);
      }
      metrics = lines.map(line => ctx.measureText(line));
      leading = size * lineHeight * 100;
      const width = Math.max(...metrics.map(m => edge ? m.actualBoundingBoxLeft + m.actualBoundingBoxRight : m.width));
      const height = (lines.length - 1) * leading + (edge
        ? metrics[0].actualBoundingBoxAscent + metrics.at(-1).actualBoundingBoxDescent
        : size * 92);
      if (width <= maxW * 100 && height <= maxH * 100) break;
      size *= 0.965;
    }
    // Pin the visible glyphs, including descenders on the last wrapped line.
    const span = (lines.length - 1) * leading;
    const first = edge === 'top' ? metrics[0].actualBoundingBoxAscent
      : edge === 'bottom' ? -span - metrics.at(-1).actualBoundingBoxDescent
      : (ctx.measureText('H').actualBoundingBoxAscent - span) / 2;
    if (!edge) ctx.textAlign = align;
    lines.forEach((line, i) => {
      const offset = !edge ? 0 : align === 'right' ? -metrics[i].actualBoundingBoxRight : metrics[i].actualBoundingBoxLeft;
      ctx.fillText(line, offset, first + i * leading);
    });
    ctx.restore();
  }

  function cornerText(text, x, y, size, { maxW = w - x * 2, maxH = d - y * 2, ...style } = {}) {
    type(text, align === 'right' ? w - x : x, edge === 'bottom' ? d - y : y,
      maxW, maxH, size, { ...style, edge, align });
  }

  function arrow(x, y, length, direction = 0, weight = 0.105) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(direction);
    ctx.scale(length, length);
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(-0.5, 0);
    ctx.lineTo(0.46, 0);
    ctx.moveTo(0.065, -0.405);
    ctx.lineTo(0.47, 0);
    ctx.lineTo(0.065, 0.405);
    ctx.stroke();
    ctx.restore();
  }
  const countStyle = { mono: true, tracking: 0.015 };
  function cornerCount(text, margin, width, size) {
    type(text, oppositeX(margin), oppositeY(margin), width, size, size, {
      ...countStyle, align: align === 'right' ? 'left' : 'right', edge: edge === 'bottom' ? 'top' : 'bottom',
    });
  }
  const center = { align: 'center' };
  const inset = w > 6 ? 0.37 : 0.27;
  switch (face) {
    case 'name':
      cornerText(label.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()), inset, 0.24, 1.65, { tracking: -0.047 });
      break;
    case 'intro':
    case 'description':
      cornerText(label, inset, 0.27, face === 'intro' ? 0.38 : 0.368,
        { weight: 400, tracking: -0.012, lineHeight: 1.19, wrap: true });
      break;
    case 'headline':
      cornerText(label, inset, 0.17, d > 3 ? 1.2 : 0.71, { wrap: true });
      break;
    case 'highlight': {
      const compact = w < 3;
      const y = d - block.content.captionHeight / 2;
      const size = compact ? 0.3 : 0.42;
      const margin = compact ? 0.11 : 0.18;
      type(label, margin, y, w - margin * 3 - size, block.content.captionHeight * 0.8, size);
      arrow(w - margin - size / 2, y, size);
      break;
    }
    case 'indexNav': {
      const home = block.action.target === 'home';
      if (home) arrow(w * 0.22, d / 2, w * 0.23, Math.PI, 0.13);
      else type('#', w * 0.13, d / 2, w * 0.2, d * 0.6, 0.44, countStyle);
      type(label, w * 0.4, d / 2, w * 0.53, d * 0.65, 0.43);
      break;
    }
    case 'indexTab': {
      const narrow = w < 2.6;
      const size = narrow ? 0.34 : block.active ? 0.68 : 0.45;
      const n = narrow ? 0.26 : 0.31;
      const y = narrow ? d * 0.64 : d * 0.48;
      type(label, 0.15, y, w - (narrow ? 0.3 : 0.98), d * (narrow ? 0.44 : 0.7), size, { wrap: !narrow });
      type(pad(block.count), w - 0.16, narrow ? 0.29 : y, 0.57, 0.42, n,
        { ...countStyle, align: 'right' });
      if (block.active) ctx.fillRect(0.15, d - 0.17, w - 0.3, 0.075);
      break;
    }
    case 'tagHeading': {
      const narrow = w < 8;
      const size = narrow ? 0.5 : 0.69;
      const margin = narrow ? 0.18 : 0.23;
      const count = narrow ? pad(block.count) : block.count + (block.count === 1 ? ' project' : ' projects');
      const reserve = narrow ? 0.73 : 2.65;
      cornerText('#\u2009' + label, margin, margin, size, { maxW: w - 2 * margin - reserve, wrap: true });
      cornerCount(count, margin, reserve - 0.12, 0.34);
      break;
    }
    case 'work': {
      const { art, stacked, title, subtitle, period, role } = block.content;
      const caption = period && title.includes(period) ? role : subtitle;
      // On a short final page, make the title the artwork for an entry
      // without a cover. Leave the bottom corner for its open arrow.
      if (!art && d > 3) {
        const mark = Math.min(d * 0.28, w * 0.36);
        type(title, 0.28, 0.3, w - 0.56, d - mark - 0.85, Math.min(1.6, d * 0.21),
          { edge: 'top', wrap: true });
        type(caption, 0.28, d - 0.3, w - mark - 0.84, mark, 0.38,
          { edge: 'bottom', weight: 400, wrap: true });
        arrow(w - 0.28 - mark / 2, d - 0.3 - mark / 2, mark);
        break;
      }
      const left = art && !stacked ? art[0] + 0.23 : 0.17;
      const top = stacked ? art[1] + 0.19 : 0.17;
      const width = w - left - 0.16;
      const height = d - top - 0.16;
      const large = height > 1.75 || width > 6;
      const mark = large ? 0.4 : 0.3;
      const titleSize = large ? 0.47 : stacked ? 0.394 : 0.35;
      const style = { edge: 'top', tracking: -0.025, wrap: true };
      const captionHeight = height * (large ? 0.36 : 0.42);
      const textGap = height * (stacked ? 0.08 : 0.05);
      const titleHeight = caption
        ? Math.min(height * (stacked ? 0.62 : 0.53), height - captionHeight - textGap)
        : height;
      type(title, left, top, width - mark - 0.11, titleHeight, titleSize, style);
      arrow(w - 0.16 - mark / 2, top + mark / 2, mark, 0, 0.12);
      type(caption, left, d - 0.16, width, captionHeight, large ? 0.33 : 0.275,
        { edge: 'bottom', wrap: true, weight: 400, tracking: -0.01, lineHeight: 1.1 });
      break;
    }
    case 'primary': {
      const tall = d > 2.6;
      const size = tall ? 1.38 : 0.68;
      // Keep the count and arrow together on the free edge.
      cornerText(titleCase(label), 0.29, 0.21, 1.12, { maxH: d - (tall ? 1.72 : 1.12) });
      type(pad(block.count), tall ? 0.59 : 0.57, oppositeY(tall ? 0.49 : 0.44),
        0.68, 0.65, tall ? 0.5 : 0.42, { ...countStyle, ...center });
      arrow(w - 0.32 - size / 2, oppositeY(tall ? 0.87 : 0.48), size, 0, 0.125);
      break;
    }
    case 'section': {
      const teaching = block.action.target === 'teaching';
      const text = teaching ? 'Teaching\n& Research' : titleCase(label);
      const x = oppositeX(0.59);
      const margin = d < 1.5 ? 0.16 : 0.24;
      cornerText(text, 0.29, margin, 0.72, { maxW: w - 1.45, tracking: -0.034, lineHeight: 1 });
      type(pad(block.count), x, margin + 0.17, 0.68, 0.55, 0.39, { ...countStyle, ...center });
      arrow(x, d - margin - 0.26, 0.57, 0, 0.125);
      break;
    }
    case 'more': {
      const compact = d < 1.5;
      cornerText(label, 0.23, 0.21, 0.68, { maxW: w - (compact ? 1.15 : 0.46) });
      arrow(oppositeX(0.55), oppositeY(compact ? 0.48 : 0.53), compact ? 0.56 : 0.67, 0, 0.14);
      break;
    }
    case 'external': {
      const { device } = block.content;
      cornerText(titleCase(label), 0.17, device && edge === 'bottom' ? 0.59 : 0.21, 0.45, { maxH: 0.48 });
      if (device) cornerText(device, 0.17, edge === 'bottom' ? 0.2 : 0.81, 0.29, { maxH: 0.34 });
      arrow(oppositeX(0.36), oppositeY(0.36), 0.49, -Math.PI / 4);
      break;
    }
    case 'utility': {
      const tags = block.action?.target === 'tags';
      const text = tags ? 'Explore by tags' : titleCase(label);
      const compact = d < 1.2;
      if (tags) type('#', 0.17, oppositeY(compact ? 0.27 : 0.38), 0.35, 0.5, compact ? 0.32 : 0.44, countStyle);
      const size = compact ? 0.35 : tags ? 0.41 : 0.47;
      cornerText(text, 0.2, compact ? 0.11 : 0.21, size, { tracking: -0.025 });
      arrow(tags ? w - 0.4 : oppositeX(0.4), oppositeY(compact ? 0.27 : 0.39), compact ? 0.37 : 0.42);
      break;
    }
    case 'back':
      if (w < 1.4) {
        arrow(w / 2, d * 0.33, 0.53, Math.PI);
        type('Back', w / 2, d * 0.68, w - 0.19, d * 0.42, 0.36, center);
      } else {
        arrow(0.37, d / 2, 0.44, Math.PI);
        type('Back', 0.74, d / 2, w - 0.88, d * 0.65, 0.39);
      }
      break;
    case 'previous':
    case 'next':
      arrow(w / 2, d / 2, Math.min(d, w) * 0.6, face === 'previous' ? Math.PI : 0);
      break;
    case 'category': {
      const compact = w < 4;
      const size = compact ? 0.32 : 0.4;
      for (const row of [-1, 0, 1]) {
        const y = d / 2 + (row - 0.25) * size / 2.8;
        ctx.fillRect(0.14, y, size * 0.18, size * 0.18);
        ctx.fillRect(0.14 + size * 0.32, y, size * 0.68, size * 0.18);
      }
      const x = 0.27 + size;
      type(compact ? label.replace(' & ', '\n& ') : label, x, d * 0.5,
        w - x - (compact ? 1.06 : 1.45), d * 0.8, 0.36, { tracking: -0.012 });
      type(pad(block.number) + '/' + pad(block.count), w - 0.12, d * 0.5, compact ? 0.84 : 1.15,
        d * 0.6, 0.3, { ...countStyle, align: 'right' });
      break;
    }
    case 'group':
    case 'tab': {
      const tab = face === 'tab';
      const margin = 0.15;
      cornerText(label, margin, 0.21, tab ? 0.4 : 0.5, { maxH: d - 0.75 });
      cornerCount(pad(block.count), margin, 0.55, tab ? 0.28 : 0.32);
      if (block.active) ctx.fillRect(margin, edge === 'bottom' ? d - 0.14 : 0.07, w - 2 * margin, 0.07);
      break;
    }
    case 'tag': {
      const text = label.replace(/\s+/g, ' ') + (block.empty ? ' (0)' : '');
      if (block.tagKind) {
        const year = block.tagKind === 'year';
        const size = year ? Math.min(0.94, w * 0.25) : block.tabbed ? 0.4 : 0.35;
        cornerText(text, 0.15, Math.min(0.18, d * 0.17), size,
          { tracking: -0.018, wrap: true, mono: year, lineHeight: 1 });
        break;
      }
      const mark = Math.min(0.27, w * 0.15, d * 0.5);
      ctx.fillStyle = blue;
      type('#', 0.09, d / 2, mark, d * 0.85, mark * 1.3, countStyle);
      ctx.fillStyle = ink;
      type(text, mark + 0.1, d / 2, w - mark - 0.18, d * 0.83, 0.29,
        { weight: 400, tracking: 0, wrap: d > 0.65 });
      break;
    }
    case 'bars': {
      const n = w > 3 ? 16 : 5;
      for (let i = 0; i < n; i++) ctx.fillRect((i + 0.1) * w / n, 0, 0.45 * w / n, d);
      break;
    }
    case 'heading':
      cornerText(label, 0.21, 0.21, w > 6 ? 0.86 : 0.6, { wrap: true });
      break;
    case 'home':
      arrow(w / 2, d * 0.34, 0.41, -Math.PI / 2);
      type('Home', w / 2, d * 0.68, w - 0.15, d * 0.38, 0.34, center);
      break;
  }
  // Only keys have a heavy ink rim. Reading plates keep a hairline seam.
  if (block.action || block.type === 'moreInfo') {
    ctx.strokeStyle = ink;
    ctx.lineWidth = face === 'tag' ? 0.035 : 0.068;
    ctx.strokeRect(0, 0, w, d);
  }
}

export function createPrint(block) {
  const { worldW: w, worldD: d } = block;
  const canvas = document.createElement('canvas');
  drawPrint(block, canvas);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map }));
  mesh.material.addEventListener('dispose', () => map.dispose());
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = block.height / 2 + 0.002;
  return mesh;
}
