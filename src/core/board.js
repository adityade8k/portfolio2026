import { DEFAULT_PALETTE } from './utils.js';
import { getWorkCaption, getWorkIndexItems, isCataloguePage, workCategories } from './projectNavigation.js';

const [paper, red, blue, yellow, ink] = DEFAULT_PALETTE;
const tagColors = { topic: red, organization: blue, year: yellow };
const gap = 0.08;
const highlights = [
  ['liveBallData', 'StanceBeam', 'Cricket'],
  ['xrToneSynthesizerBeatSequencer', 'VR Synth'],
  ['architecturalVisualizationVr', 'Architecture in VR', 'Architecture'],
];

// Each rectangle belongs to the same x/z lattice as the infinite field.
// The two orientations use the same content, with different physical cuts.
export function boardSize(page, portrait, compact = false) {
  if (page.id === 'home') return portrait ? [6, 14.2] : [13.2, 9.8];
  if (isCataloguePage(page.id)) {
    // Give small tag collections a frame sized for their covers. Keep the
    // same footprint on every page so that the controls never move.
    if (page.id.startsWith('tag:')) {
      const count = page.projectItems.length;
      if (portrait && count <= 1) return [7.2, count ? 8.4 : 6.4];
      if (!portrait && !compact) {
        if (count <= 1) return [10.8, count ? 8.7 : 6.4];
        if (count <= 3) return [count === 2 ? 15.6 : 19.2, 7.65];
        if (count <= 6) return [15.4, 11.6];
      }
    }
    return portrait ? [7.2, 14.6] : compact ? [14.4, 5.9] : [19.2, 11];
  }
  if (page.id === 'tags') return portrait ? [7.2, 14] : compact ? [14.4, 7.4] : [15.2, 10.4];
  if (page.projectDetails) return portrait ? [7.2, 14] : [13.2, 8];
  return [7.2, 10];
}

function board(page, portrait, compact) {
  const [width, depth] = boardSize(page, portrait, compact);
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
  return { blocks, put, width, depth };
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

export function catalogueCapacity(portrait, compact) {
  return portrait ? 5 : compact ? 4 : 10;
}

function addPageIndicators(put, [x, z, w, d], count, activeIndex, actionForPage) {
  const pitch = w / count;
  for (let i = 0; i < count; i++) {
    const current = i === activeIndex;
    put('page-' + (i + 1), [x + pitch * i, z, pitch, d], null, current ? red : paper, current ? 1.77 : 1.65, {
      subtype: 'pageIndicator', isCurrentPage: current, pageIndex: i, action: actionForPage(i),
    });
  }
}

function addCataloguePager(put, [x, z, w, d], arrowWidth, pageCount, currentPage) {
  put('previous', [x, z, arrowWidth, d], 'previous', yellow, 1.86, {
    action: { type: 'cataloguePage', direction: -1 },
  });
  addPageIndicators(put, [x + arrowWidth, z, w - 2 * arrowWidth, d], pageCount, currentPage,
    i => ({ type: 'cataloguePage', pageIndex: i }));
  put('next', [x + w - arrowWidth, z, arrowWidth, d], 'next', yellow, 1.86, {
    action: { type: 'cataloguePage', direction: 1 },
  });
}

const state = target => ({ type: 'state', target });

function addCategoryHeader(put, page, find, { width, header, edge, navDepth, portrait }) {
  put('home', [0, 0, edge, navDepth], 'indexNav', ink, 1.87, {
    content: { label: 'Home' }, action: state('home'),
  });
  put('tags', [width - edge, 0, edge, navDepth], 'indexNav', paper, 1.87, {
    content: { label: 'Tags' }, action: state('tags'),
  });
  const tabTop = portrait ? navDepth : 0;
  let x = portrait ? 0 : edge;
  const tabWidth = (width - 2 * x) / (portrait ? 3 : 3.5);
  Object.entries(workCategories).forEach(([target, title], i) => {
    const active = target === page.id;
    const span = tabWidth * (active && !portrait ? 1.5 : 1);
    put('tab-' + target, [x, tabTop, span, header - tabTop], 'indexTab', [red, blue, yellow][i],
      active ? 2.13 : 1.81, {
        content: { label: portrait && target === 'teaching' ? 'Teaching' : title },
        count: find(target).projectItems.length, active, action: active ? null : state(target),
      });
    x += span;
  });
}

function addTagHeader(put, page, { width, header, edge, navDepth, portrait }, pagerWidth) {
  put('back', [0, 0, edge, navDepth], 'back', ink, 1.87, {
    content: { label: 'Back' }, action: { type: 'back', target: page.backTarget ?? 'tags' },
  });
  put('home', [width - edge, 0, edge, navDepth], 'home', paper, 1.87, {
    content: { label: 'Home' }, action: state('home'),
  });
  const x = portrait ? 0 : edge;
  const z = portrait ? navDepth : 0;
  const color = tagColors[page.tagKind] ?? red;
  put('tag', [x, z, width - x * 2 - pagerWidth, header - z], 'tagHeading', color, 1.98, {
    content: { text: page.title }, count: page.projectItems.length,
  });
}

export function catalogueBoard(page, portrait, pages, { compact = false, pageIndex = 0 } = {}) {
  const { blocks, put, width, depth } = board(page, portrait, compact);
  const find = id => pages.find(p => p.id === id);
  const capacity = catalogueCapacity(portrait, compact);
  const all = getWorkIndexItems(page, pages);
  const tagged = page.id.startsWith('tag:');
  // Category galleries have their own Next/Previous navigation. A tag can
  // cross galleries, so every match must be reachable on the board itself.
  const pageCount = portrait || compact || tagged ? Math.ceil(all.length / capacity) : 1;
  const paged = pageCount > 1;
  const currentPage = paged ? (pageIndex % pageCount + pageCount) % pageCount : 0;
  const start = currentPage * capacity;
  const items = all.slice(start, start + capacity).map(({ target }) => {
    const details = find(target).projectDetails;
    const src = details.placeholder ? null : details.image;
    return { target, src, alt: details.imageAlt, fit: details.presentation?.thumbnailFit, ...getWorkCaption(details) };
  });

  const header = portrait ? 2.55 : compact ? 1.26 : 1.52;
  const edge = portrait ? 1.75 : compact ? 1.64 : 2.16;
  const navDepth = portrait ? 1.14 : header;
  const frame = { width, header, edge, navDepth, portrait };
  const footer = paged && (portrait || compact) ? (portrait ? 1.46 : 1.18) : 0;
  const pagerWidth = paged && !footer ? 6.2 : 0;
  if (portrait) put('title', [edge, 0, width - edge * 2, navDepth], 'heading', paper, 1.77,
    { content: { text: 'Catalog' } });
  if (tagged) addTagHeader(put, page, frame, pagerWidth);
  else addCategoryHeader(put, page, find, frame);
  if (footer) {
    addCataloguePager(put, [0, depth - footer, width, footer], portrait ? edge : width / 4, pageCount, currentPage);
  } else if (pagerWidth) {
    addCataloguePager(put, [width - edge - pagerWidth, 0, pagerWidth, header], header, pageCount, currentPage);
  }

  // A cover and its caption share one hit target. Entries without artwork
  // keep their own title and metadata on a solid key.
  function work(index, rect, hero = false) {
    const item = items[index];
    const [, , w, d] = rect;
    // A lone cover on a landscape phone fits better beside its caption.
    const stacked = hero && Boolean(item.src) && w / d < 2.5;
    const captionHeight = tagged ? Math.max(1.67, d * 0.28) : 1.67;
    const art = !item.src ? null : stacked
      ? [w - 0.2, d - captionHeight]
      : [Math.min(w * 0.36, d * 1.47) - 0.16, d - 0.2];
    const color = item.src ? paper : [blue, paper, red, paper, yellow][index % 5];
    put('work-' + item.target, rect, 'work', color, hero ? 1.88 : 1.73, {
      content: { ...item, art, stacked }, action: state(item.target),
    });
  }

  const body = depth - header - footer;
  if (!items.length) {
    put('empty', [0, header, width, body], 'headline', paper, 1.65, {
      content: { text: 'No projects yet.' },
    });
    return blocks;
  }
  if (portrait || compact || items.length < 5) {
    const columns = portrait ? 1 : tagged && items.length === 3 ? 3 : 2;
    const pitch = body / Math.ceil(items.length / columns);
    items.forEach((item, i) => {
      const row = Math.floor(i / columns);
      const span = width / Math.min(columns, items.length - row * columns);
      work(i, [i % columns * span, header + row * pitch, span, pitch], pitch >= 4);
    });
    return blocks;
  }

  // Read the three covers across the top, then down to the bottom left.
  const twoColumns = items.length <= 6;
  const left = twoColumns ? width / 2 : 5.6;
  const middle = twoColumns ? width - left : 6.2;
  const half = body / 2;
  work(0, [0, header, left, half], true);
  work(1, [left, header, middle, half], true);
  work(2, [0, header + half, left, half], true);
  const below = twoColumns ? items.length - 3 : tagged ? 2 : Math.round((items.length - 3) / 3);
  const right = items.length - 3 - below;
  for (let i = 0; i < below; i++) {
    const pitch = half / below;
    work(3 + i, [left, header + half + i * pitch, middle, pitch]);
  }
  for (let i = 0; i < right; i++) {
    const pitch = body / right;
    work(3 + below + i, [left + middle, header + i * pitch, width - left - middle, pitch]);
  }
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
    content: { text: workCategories[nav.categoryId] }, number: nav.index + 1, count: nav.count,
  });
  for (const [index, target] of [nav.previousPageId, nav.nextPageId].entries()) {
    const dir = index ? 'next' : 'previous';
    put(dir + '-project', [end - arrowWidth * (2 - index), 0, arrowWidth, row], dir, yellow, 1.86, {
      action: { type: 'project', target },
    });
  }
  put('explore-tags', portrait ? [4.05, 12.9, 3.15, 1.1] : [end, 0, width - end, row],
    'utility', paper, 1.81, { content: { label: 'Explore by tags' }, action: { type: 'state', target: 'tags' } });
  addPageIndicators(put, [0, row, width, portrait ? 0.4 : 0.35], nav.count, nav.index,
    i => ({ type: 'project', target: nav.pageIds[i] }));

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
  const fit = details.presentation?.heroFit ?? 'contain';
  put('hero', image, null, paper, 1.65, {
    type: 'content', subtype: 'image',
    content: { src: details.image, alt: details.imageAlt, fit, imageScale: fit === 'cover' ? 1 : 0.985 },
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

export function directoryBoard(page, portrait, selected = 'topic', compact = false) {
  const { blocks, put, width, depth } = board(page, portrait, compact);
  const tabbed = portrait || compact;
  // On landscape phones, the portrait tabs fit alongside the title.
  const inline = compact && !portrait;
  const header = 1.4;
  const titleWidth = inline ? width / 2 : width;
  const sectionTop = inline ? 0 : header;
  const bodyTop = sectionTop + header;
  const tabColumns = inline ? 4 : 2;
  const groups = [
    ['topic', 'Topics', tabbed ? 1.9 : 8.1, 3],
    ['organization', 'Organizations', tabbed ? 3.4 : 3.5, 1],
    ['year', 'Years', tabbed ? 1.9 : 3.6, 2],
  ];
  put('back', [0, 0, 1.9, header], 'back', ink, 1.85, {
    action: { type: 'back', target: page.backTarget }, content: { label: 'Back' },
  });
  put('title', [1.9, 0, titleWidth - 1.9, header], 'heading', paper, 1.85, {
    content: { text: 'Explore by tags' },
  });
  let x = inline ? titleWidth : 0;
  for (const [kind, label, span, desktopColumns] of groups) {
    const tags = page.tags.filter(tag => tag.kind === kind);
    const active = tabbed && selected === kind;
    put('group-' + kind, [x, sectionTop, span, header], tabbed ? 'tab' : 'group',
      tagColors[kind], active ? 2.04 : 1.85, {
        content: { text: label }, count: tags.length, active,
        action: tabbed ? { type: 'tagSection', kind } : null,
      });
    const left = tabbed ? 0 : x;
    x += span;
    if (tabbed && !active) continue;

    // Put the short Years row first to give the newest year more space.
    const columns = tabbed ? tabColumns : desktopColumns;
    const rows = Math.ceil(tags.length / columns);
    const rowDepth = (depth - bodyTop) / rows;
    const firstRowSize = kind === 'year' ? tags.length % columns || columns : columns;
    let start = 0;
    for (let row = 0; row < rows; row++) {
      const rowSize = row === 0 ? firstRowSize : columns;
      const items = tags.slice(start, start + rowSize);
      start += rowSize;
      const w = (tabbed ? width : span) / items.length;
      for (const [i, item] of items.entries()) {
        put('tag-' + item.id, [left + i * w, bodyTop + row * rowDepth, w, rowDepth], 'tag', paper, 1.76,
          { content: { text: item.label }, action: { type: 'tag', tag: item.id }, tagKind: kind, tabbed,
            empty: page.emptyTagIds?.includes(item.id) });
      }
    }
  }
  return blocks;
}
