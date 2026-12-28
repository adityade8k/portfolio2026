import { DEFAULT_PALETTE } from './utils.js';
import { getNewestProjectItems } from './projectNavigation.js';

export const resultsPerPage = 3;
const [paper, red, blue, yellow, ink] = DEFAULT_PALETTE;

export function resultBlocks(id, title, backTarget, count) {
  const blocks = [
    { id: id + '-accent', type: 'filler', gridRect: [5, 0, 1, 2], color: red },
    { id: id + '-base', type: 'filler', gridRect: [0, 8, 1, 2], color: yellow },
    {
      id: id + '-back', type: 'interaction', gridRect: [0, 0, 1, 2], color: ink,
      content: { label: 'BACK', fontWeight: 700 }, action: { type: 'back', target: backTarget },
    },
    {
      id: id + '-title', type: 'content', subtype: 'header', gridRect: [1, 0, 4, 2],
      content: { text: title, textAlign: 'left', fontWeight: 700, fontSize: 0.46 },
    },
    {
      id: id + '-home', type: 'interaction', gridRect: [5, 8, 1, 2], color: paper,
      content: { label: 'HOME', fontWeight: 700 }, action: { type: 'state', target: 'home' },
    },
  ];
  if (count > resultsPerPage) {
    for (const [name, x, icon, direction] of [['prev', 1, 'left', -1], ['next', 4, 'right', 1]]) {
      blocks.push({
        id: id + '-' + name, type: 'interaction', gridRect: [x, 8, 1, 2], color: blue,
        content: { label: name.toUpperCase(), iconSrc: '/icons/arrow-' + icon + '.svg' },
        action: { type: 'carousel', direction },
      });
    }
  }
  return blocks;
}

// The controls stay put while only the three two-cell rows and counter swap.
export function resultRows(page, pages, pageIndex) {
  const items = getNewestProjectItems(page, pages);
  if (!items.length) return [{
    id: page.id + '-empty', type: 'content', subtype: 'text', gridRect: [1, 3, 4, 3],
    content: { text: 'No projects yet.\nThis tag is ready for future work.', fontSize: 0.36, textAlign: 'left' },
  }];
  const count = Math.ceil(items.length / resultsPerPage);
  const start = pageIndex * resultsPerPage;
  const blocks = [{
    id: 'projects-counter', type: 'content', subtype: 'text', gridRect: [2, 8, 2, 2],
    content: { text: `${pageIndex + 1} / ${count}`, fontWeight: 700, fontSize: 0.36 },
  }];
  items.slice(start, start + resultsPerPage).forEach((item, index) => {
    const y = 2 + index * 2;
    const shared = { type: 'interaction', action: { type: 'state', target: item.target } };
    blocks.push({
      ...shared, id: 'projects-' + item.id + '-thumb', subtype: 'image',
      gridRect: [0, y, 2, 2], color: [red, blue, yellow][index],
      content: { src: item.thumbnail, alt: item.title, imageScale: 0.92 },
    }, {
      ...shared, id: 'projects-' + item.id + '-title', subtype: 'text', gridRect: [2, y, 4, 2], color: paper,
      content: { label: item.title, textAlign: 'left', fontWeight: 700, fontSize: 0.34, lineHeight: 1.1 },
    });
  });
  return blocks.map(block => ({ ...block, carouselDynamic: true, height: 1.7 }));
}
