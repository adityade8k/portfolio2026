import { DEFAULT_PALETTE } from './utils.js';
import { getWorkIndexItems } from './projectNavigation.js';

export const resultsPerPage = 3;
const [paper, red, blue, yellow, ink] = DEFAULT_PALETTE;

export function resultBlocks(id, title, backTarget, count) {
  const blocks = [
    { id: id + '-accent', type: 'content', gridRect: [5, 0, 1, 2], color: red, face: 'hash' },
    { id: id + '-base', type: 'filler', gridRect: [0, 8, 1, 2], color: paper, face: 'bars' },
    {
      id: id + '-back', type: 'interaction', gridRect: [0, 0, 1, 2], color: ink, face: 'back',
      content: { label: 'BACK', fontWeight: 700 }, action: { type: 'back', target: backTarget },
    },
    {
      id: id + '-title', type: 'content', subtype: 'header', gridRect: [1, 0, 4, 2], face: 'heading',
      content: { text: title, textAlign: 'left', fontWeight: 700, fontSize: 0.46 },
    },
    {
      id: id + '-home', type: 'interaction', gridRect: [5, 8, 1, 2], color: ink, face: 'home',
      content: { label: 'HOME', fontWeight: 700 }, action: { type: 'state', target: 'home' },
    },
  ];
  if (count > resultsPerPage) {
    for (const [name, x, direction] of [['prev', 1, -1], ['next', 4, 1]]) {
      blocks.push({
        id: id + '-' + name, type: 'interaction', gridRect: [x, 8, 1, 2], color: yellow, face: x === 1 ? 'previous' : 'next',
        content: { label: name.toUpperCase() },
        action: { type: 'carousel', direction },
      });
    }
  } else if (!count) {
    blocks.push({ id: id + '-empty-base', type: 'filler', gridRect: [1, 8, 4, 2], color: yellow });
  }
  return blocks.map(block => ({ ...block, height: block.action ? 1.88 : 1.65 }));
}

// Keep the controls fixed. A single match gets the full image width.
export function resultRows(page, pages, pageIndex) {
  const items = getWorkIndexItems(page, pages);
  if (!items.length) return [{
    id: page.id + '-empty', type: 'content', face: 'description', gridRect: [0, 2, 6, 6],
    content: { text: 'No projects yet.\nThis tag is ready for future work.', fontSize: 0.36, textAlign: 'left' },
  }];
  const count = Math.ceil(items.length / resultsPerPage);
  const start = pageIndex * resultsPerPage;
  const blocks = [{
    id: 'projects-counter', type: 'content', face: 'counter', gridRect: count > 1 ? [2, 8, 2, 2] : [1, 8, 4, 2],
    resultCount: items.length,
    content: { text: `${pageIndex + 1} / ${count}`, fontWeight: 700, fontSize: 0.36 },
  }];
  const batch = items.slice(start, start + resultsPerPage);
  const single = batch.length === 1;
  const rowDepth = 6 / batch.length;
  batch.forEach((item, index) => {
    const y = 2 + index * rowDepth;
    const shared = { type: 'interaction', action: { type: 'state', target: item.target } };
    blocks.push({
      ...shared, id: 'projects-' + item.id + '-thumb', subtype: 'image',
      gridRect: single ? [0, 2, 6, 4] : [0, y, 2, rowDepth], color: [red, blue, yellow][index],
      content: { src: item.thumbnail, alt: item.title, imageScale: single ? 0.97 : 0.92 },
    }, {
      ...shared, id: 'projects-' + item.id + '-title', subtype: 'text',
      gridRect: single ? [0, 6, 6, 2] : [2, y, 4, rowDepth], color: paper, face: 'result',
      content: { label: item.title, textAlign: 'left', fontWeight: 700, fontSize: 0.34, lineHeight: 1.1 },
    });
  });
  return blocks.map(block => ({ ...block, carouselDynamic: true, height: 1.7 }));
}
