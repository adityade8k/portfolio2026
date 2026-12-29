import { DEFAULT_PALETTE } from './utils.js';

const [paper, red, blue, yellow, ink] = DEFAULT_PALETTE;
const sections = { projects: 'Projects', teaching: 'Teaching & Research', experiments: 'Experiments' };
const gap = 0.08;
const highlights = [
  ['liveBallData', 'StanceBeam', 'Cricket'],
  ['xrToneSynthesizerBeatSequencer', 'VR Synth'],
  ['walkthrough3d', '3D Walkthroughs', '3D Tour'],
];

// Each rectangle belongs to the same x/z lattice as the infinite field.
// The two orientations use the same content, with different physical cuts.
export function boardSize(page, portrait) {
  if (page.id === 'home') return portrait ? [6, 14.2] : [13.2, 9.8];
  if (page.id === 'tags') return portrait ? [7.2, 13] : [13.2, 9];
  if (page.projectDetails) return portrait ? [7.2, 14] : [13.2, 8];
  return [7.2, 10];
}

function board(page, portrait) {
  const [width, depth] = boardSize(page, portrait);
  const blocks = [];
  function put(id, rect, face, color, height, props = {}) {
    const [x, z, w, d] = rect;
    blocks.push({
      id: page.id + '-' + id, face, height, color,
      type: props.action ? 'interaction' : face ? 'content' : 'filler',
      worldX: x + (w - width) / 2, worldZ: z + (d - depth) / 2,
      worldW: w - gap, worldD: d - gap, ...props,
    });
  }
  return { blocks, put };
}

export function homeBoard(page, portrait, pages) {
  const { blocks, put } = board(page, portrait);
  const data = name => page.blocks.find(b => b.id === 'home-' + name);
  const key = (name, rect, face, color, height) => {
    const { content, action } = data(name);
    const count = pages.find(p => p.id === action?.target)?.projectItems?.length;
    put(name, rect, face, color, height, { content, action, count });
  };

  if (portrait) {
    key('title', [0, 0, 6, 2.1], 'name', paper, 1.58);
    key('intro', [0, 2.1, 6, 3.2], 'intro', paper, 1.58);
    key('projects', [0, 5.3, 6, 2.25], 'primary', red, 1.95);
    key('teaching', [0, 7.55, 6, 1.5], 'section', blue, 1.76);
    key('experiments', [0, 9.05, 6, 1.5], 'section', yellow, 1.76);
    key('about', [0, 10.55, 2.15, 1.45], 'utility', paper, 1.5);
    key('explore-tags', [2.15, 10.55, 3.85, 1.45], 'utility', paper, 1.5);
  } else {
    key('title', [0, 0, 7.2, 2.3], 'name', paper, 1.62);
    key('intro', [0, 2.3, 7.2, 3.05], 'intro', paper, 1.62);
    key('about', [0, 5.35, 2.4, 1.65], 'utility', paper, 1.8);
    put('bars', [2.4, 5.35, 1.2, 1.65], 'bars', ink, 1.23);
    key('explore-tags', [3.6, 5.35, 3.6, 1.65], 'utility', paper, 1.8);
    key('projects', [7.2, 0, 6, 3.15], 'primary', red, 2.2);
    key('teaching', [7.2, 3.15, 6, 2.15], 'section', blue, 1.96);
    key('experiments', [7.2, 5.3, 6, 1.7], 'section', yellow, 1.96);
  }

  // Print the caption on the same key as the image, so the entire surface
  // works as a shortcut even before its texture has arrived.
  const [width, depth] = boardSize(page, portrait);
  const pitch = width / highlights.length;
  const start = portrait ? 12 : 7;
  highlights.forEach(([target, label, compact], index) => {
    const details = pages.find(p => p.id === target).projectDetails;
    put(target, [pitch * index, start, pitch, depth - start], 'highlight', paper, 1.78, {
      action: { type: 'state', target },
      content: {
        label: portrait && compact ? compact : label,
        src: details.image, alt: details.imageAlt, captionHeight: portrait ? 0.57 : 0.76,
      },
    });
  });
  return blocks;
}

function addTagRows(put, details, bounds) {
  const [x, z, w, h] = bounds;
  const metadata = details.metadata ?? details.modal?.metadata ?? {};
  const tags = [details.tags ?? [], metadata.organizations ?? [], metadata.years ?? []]
    .flatMap((values, group) => values.map(v => ({
      label: String(v.label ?? v), tag: v.id ?? v, kind: ['topic','organization','year'][group],
    })));
  if (!tags.length) {
    put('tag-bars', bounds, 'bars', paper, 1.2);
    return;
  }
  // Each key can take two lines. Give long unbroken words first claim
  // on the row so neighboring multi-word labels wrap before type shrinks.
  const weights = tags.map(({ label }) => {
    const longest = Math.max(...label.split(/\s+/).map(word => word.length));
    return Math.max(longest, Math.ceil(label.length * 0.64)) + 3;
  });
  const total = weights.reduce((a,b) => a + b, 0);
  const rows = [[]];
  let running = 0;
  for (const [i, tag] of tags.entries()) {
    const weight = weights[i];
    if (total > 31 && rows.length === 1 && running && 2 * running + weight > total) rows.push([]);
    rows.at(-1).push({ ...tag, weight });
    running += weight;
  }
  let n = 0;
  rows.forEach((row, i) => {
    let left = x;
    const units = row.reduce((sum, item) => sum + item.weight, 0);
    for (const item of row) {
      const width = w * item.weight / units;
      put('tag-' + n++, [left, z + i * h / rows.length, width, h / rows.length], 'tag', paper, 1.58, {
        metadataKind: item.kind, content: { text: item.label }, action: { type: 'tag', tag: item.tag },
      });
      left += width;
    }
  });
}

export function projectBoard(page, portrait) {
  const { blocks, put } = board(page, portrait);
  const details = page.projectDetails;
  const nav = page.projectNavigation;
  const [width] = boardSize(page, portrait);
  const row = 1.1;
  const backWidth = portrait ? 1.8 : 2;
  const arrowWidth = portrait ? 1.04 : 1.35;
  const end = portrait ? width : 9.85;
  put('back', [0, 0, backWidth, row], 'back', ink, 1.86, {
    action: { type: 'back', target: nav.backTarget ?? 'home' }, content: { label: 'Back' },
  });
  put('category', [backWidth, 0, end - arrowWidth * 2 - backWidth, row], 'category', paper, 1.86, {
    action: { type: 'state', target: nav.categoryId },
    content: { text: sections[nav.categoryId] }, number: nav.index + 1, count: nav.count,
  });
  for (const [index, target] of [nav.previousPageId, nav.nextPageId].entries()) {
    const dir = index ? 'next' : 'previous';
    put(dir + '-project', [end - arrowWidth * (2 - index), 0, arrowWidth, row], dir, yellow, 1.86, {
      action: { type: 'project', target },
    });
  }
  put('explore-tags', portrait ? [4.05, 12.9, 3.15, 1.1] : [end, 0, width - end, row],
    'utility', paper, 1.81, { content: { label: 'Explore by tags' }, action: { type: 'state', target: 'tags' } });
  const pitch = width / nav.count;
  nav.pageIds.forEach((id, i) => {
    const current = i === nav.index;
    put('page-' + (i + 1), [pitch * i, row, pitch, portrait ? 0.4 : 0.35], null, current ? red : paper, current ? 1.77 : 1.65, {
      subtype: 'pageIndicator', isCurrentPage: current, pageIndex: i, action: { type: 'project', target: id },
    });
  });

  if (portrait) put('bars', [0, 12.9, 4.05, 1.1], 'bars', paper, 1.25);
  const title = { content: { text: details.tileTitle ?? details.title } };
  if (details.placeholder && !details.modal) {
    const titleRect = portrait ? [0, 1.5, 7.2, 6] : [0, 1.45, 9.85, 4.65];
    if (details.presentation?.layout === 'fillers') {
      const [x, z, w, d] = titleRect;
      put('blue', [x, z, w / 3, d * 2 / 3], null, blue, 1.65);
      put('yellow', [x, z + d * 2 / 3, w / 3, d / 3], null, yellow, 1.65);
      put('paper', [x + w / 3, z, w * 2 / 3, d], null, paper, 1.65);
    } else {
      put('title', titleRect, 'headline', paper, 1.65, title);
    }
    put('accent', portrait ? [0, 9.5, 7.2, 3.4] : [9.85, 1.45, 3.35, 6.55],
      null, nav.categoryId === 'teaching' ? blue : red, 1.65);
    addTagRows(put, details, portrait ? [0, 7.5, 7.2, 2] : [0, 6.1, 9.85, 1.9]);
    return blocks;
  }

  const image = portrait ? [0, 3.1, 7.2, 4] : [0, 1.45, 7.2, 4.65];
  put('hero', image, null, paper, 1.65, {
    type: 'content', subtype: 'image',
    content: { src: details.image, alt: details.imageAlt, fit: 'contain', imageScale: 0.985 },
  });
  put('title', portrait ? [0, 1.5, 7.2, 1.6] : [7.2, 1.45, 6, 1.85],
    'headline', paper, 1.65, title);
  put('description', portrait ? [0, 7.1, 7.2, 2.4] : [7.2, 3.3, 6, 2.8],
    'description', paper, 1.65, { content: { text: details.textBlocks[0] } });
  const hasLink = Boolean(details.link?.url);
  put('more', portrait ? [0, 9.5, hasLink ? 4.65 : 7.2, 1.4] : [7.2, 6.1, hasLink ? 4 : 6, 1.9],
    'more', red, 2.02, { type: 'moreInfo', content: { label: 'View details' }, modal: details.modal });
  if (hasLink) put('link', portrait ? [4.65, 9.5, 2.55, 1.4] : [11.2, 6.1, 2, 1.9],
    'external', blue, 1.86, {
      content: { label: details.link.label, device: page.id === 'xrToneSynthesizerBeatSequencer' ? 'Meta Quest' : null },
      action: { type: 'link', url: details.link.url },
    });
  addTagRows(put, details, portrait ? [0, 10.9, 7.2, 2] : [0, 6.1, 7.2, 1.9]);
  return blocks;
}

export function directoryBoard(page, portrait, selected = 'topic') {
  const { blocks, put } = board(page, portrait);
  const [width, depth] = boardSize(page, portrait);
  const groups = [
    ['topic', 'Topics', 7.2, 3, red],
    ['organization', 'Organizations', 4.2, 1, blue],
    ['year', 'Years', 1.8, 1, yellow],
  ];
  put('back', [0, 0, 1.9, 1.4], 'back', ink, 1.85, {
    action: { type: 'back', target: page.backTarget }, content: { label: 'Back' },
  });
  put('title', [1.9, 0, width - 1.9, 1.4], 'heading', paper, 1.65, {
    content: { text: 'Explore by tags' },
  });
  let x = 0;
  for (const [kind, label, span, cols, accent] of groups) {
    const groupWidth = portrait ? (kind === 'organization' ? 3.4 : 1.9) : span;
    const active = selected === kind;
    put('group-' + kind, [x, 1.4, groupWidth, 1.05], portrait ? 'tab' : 'group',
      portrait && active ? ink : paper, portrait && !active ? 1.84 : 1.6,
      { content: { text: label }, accent, action: portrait ? { type: 'tagSection', kind } : null });
    const left = portrait ? 0 : x;
    x += groupWidth;
    if (portrait && !active) continue;

    const tags = page.tags.filter(tag => tag.kind === kind);
    const columns = portrait ? (kind === 'topic' ? 3 : 2) : cols;
    const rows = Math.ceil(tags.length / columns);
    const rowDepth = (depth - 2.45) / rows;
    for (let row = 0; row < rows; row++) {
      const items = tags.slice(row * columns, row * columns + columns);
      const weights = items.map(t => t.label.length + 6);
      const units = weights.reduce((a, b) => a + b);
      let start = left;
      for (const [i, item] of items.entries()) {
        const w = (portrait ? width : span) * weights[i] / units;
        put('tag-' + item.id, [start, 2.45 + row * rowDepth, w, rowDepth], 'tag', paper, 1.76,
          { content: { text: item.label }, action: { type: 'tag', tag: item.id }, tagKind: kind,
            empty: page.emptyTagIds?.includes(item.id), accent });
        start += w;
      }
    }
  }
  return blocks;
}
