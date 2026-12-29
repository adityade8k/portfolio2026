import { boardSize } from './board.js';
import { getWorkIndexItems, workCategories } from './projectNavigation.js';

const columnGap = 6;
const rowPitch = 20;
const sectionGap = 12;
const categoryZ = -22;
const tagsZ = 22;
const resultSections = [
  [['topic', 'Topics', 5]],
  [['organization', 'Organizations', 3], ['year', 'Years', 3]],
];

// Use the widest version to place a board, so changing orientation only
// rearranges the keys within it and never moves its position on the map.
function reserveWidth(page) {
  return Math.ceil(Math.max(...[[false, false], [false, true], [true, false]]
    .map(([portrait, compact]) => boardSize(page, portrait, compact)[0])));
}

function measureGrid(pages, columns, header) {
  const widths = Array(columns).fill(0);
  pages.forEach((page, index) => {
    const column = index % columns;
    widths[column] = Math.max(widths[column], reserveWidth(page));
  });
  let right = 0;
  const centers = widths.map(width => {
    const center = right + width / 2;
    right += width + columnGap;
    return center;
  });
  const gridWidth = right - columnGap;
  return {
    width: Math.max(gridWidth, header ? reserveWidth(header) : 0),
    positions: pages.map((page, index) => ({
      page, x: centers[index % columns] - gridWidth / 2, row: Math.floor(index / columns),
    })),
  };
}

function placeSections(sections, place) {
  const width = sections.reduce((sum, section) => sum + section.width, 0) +
    Math.max(0, sections.length - 1) * sectionGap;
  let left = -width / 2;
  for (const section of sections) {
    place(section, left + section.width / 2);
    left += section.width + sectionGap;
  }
}

export function createSiteMap(pages, { portrait = false, compact = false } = {}) {
  const entries = new Map();
  const labels = [];
  const byId = new Map(pages.map(page => [page.id, page]));
  const bounds = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, height: 2.4 };

  function add(page, x, z, minimumDepth = 0) {
    // Adjacent boards keep a clear aisle even after rounding their centers.
    x = Math.round(x);
    const [width, boardDepth] = boardSize(page, portrait, compact);
    const depth = Math.max(boardDepth, minimumDepth);
    entries.set(page.id, { x, z, width, depth });
    bounds.minX = Math.min(bounds.minX, x - width / 2);
    bounds.maxX = Math.max(bounds.maxX, x + width / 2);
    bounds.minZ = Math.min(bounds.minZ, z - depth / 2);
    bounds.maxZ = Math.max(bounds.maxZ, z + depth / 2);
  }

  const home = byId.get('home');
  if (home) {
    add(home, 0, 0);
    labels.push({ text: 'Home', pageId: home.id, x: 0, z: 0 });
  }

  const projects = new Set();
  const categories = [];
  for (const [id, text] of Object.entries(workCategories)) {
    const page = byId.get(id);
    if (!page) continue;
    const children = [];
    for (const item of getWorkIndexItems(page, pages)) {
      const child = byId.get(item.target);
      if (child && !projects.has(child.id)) {
        projects.add(child.id);
        children.push(child);
      }
    }
    const columns = Math.max(1, Math.ceil(children.length / 4));
    categories.push({ ...measureGrid(children, columns, page), page, text });
  }
  placeSections(categories, ({ page, text, positions }, centerX) => {
    add(page, centerX, categoryZ);
    labels.push({ text, pageId: page.id, x: Math.round(centerX), z: categoryZ });
    for (const item of positions) add(item.page, centerX + item.x, categoryZ - (item.row + 1) * rowPitch);
  });

  const directory = byId.get('tags');
  if (directory) {
    add(directory, 26, tagsZ);
    labels.push({ text: 'Explore by tags', pageId: directory.id, x: 26, z: tagsZ });
  }
  const results = resultSections.map(section => {
    const groups = section.flatMap(([kind, text, rows]) => {
      const children = (directory?.tags ?? []).filter(tag => tag.kind === kind)
        .map(tag => byId.get(`tag:${tag.id}`)).filter(Boolean);
      return children.length ? [{ ...measureGrid(children, Math.ceil(children.length / rows)), text }] : [];
    });
    return { groups, width: Math.max(0, ...groups.map(group => group.width)) };
  }).filter(section => section.groups.length);
  placeSections(results, ({ groups }, centerX) => {
    let z = tagsZ + 24;
    for (const { text, positions } of groups) {
      labels.push({ text, x: Math.round(centerX), z: z - 12 });
      for (const item of positions) add(item.page, centerX + item.x, z + item.row * rowPitch);
      z += (positions.at(-1).row + 1) * rowPitch + 4;
    }
  });

  const other = [...byId.values()].filter(page => !entries.has(page.id) &&
    page.template !== 'overlay' && !page.id.startsWith('tag:'));
  if (other.length) {
    const { width, positions } = measureGrid(other, Math.ceil(other.length / 2));
    // Legacy layouts can have controls outside their regular ten-unit frame.
    const centerX = -(home ? reserveWidth(home) : 0) / 2 - columnGap - width / 2;
    for (const item of positions) add(item.page, centerX + item.x, item.row * rowPitch, 12);
    labels.push({ text: 'More work', x: Math.round(centerX), z: 10 });
  }

  // Unknown tag URLs share a spare position and stay out of the main map.
  const lastRow = Math.max(0, ...[...entries.values()].map(entry => entry.z));
  const fallback = { x: 0, z: lastRow + 24 };
  return { entries, bounds, labels, fallback };
}
