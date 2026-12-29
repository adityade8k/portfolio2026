import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boardSize, homeBoard, catalogueBoard, projectBoard, directoryBoard } from '../src/core/board.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { getProjectNavigation, getWorkCaption, getWorkIndexItems } from '../src/core/projectNavigation.js';
import { hasBlockAction } from '../src/core/readingView.js';
import { DEFAULT_PALETTE } from '../src/core/utils.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const { pages } = data;
const byId = new Map(pages.map(page => [page.id, page]));
const galleryItems = pages.flatMap(page => page.projectItems ?? []);

test('recent projects, experiments and workshops each have one visible destination in their own category', () => {
  const categories = {
    projects: [
      'makerSpaceWebsiteRevamp', 'astralProjection', 'thodaAurBhuno', 'mementoMoriClock', 'mouseCameraAction',
      'natureOfCodeBranchNotebook', 'threeDPrinterDashboard',
    ],
    experiments: [
      'empireStateBuildingSimulator', 'shardGenerator', 'ccnycPoster', 'k12XrSketch', 'whatADogDreamsOf',
      'lotusFlowersEverywhere', 'portraitChallenge', 'lightPaintingRobot', 'inverseKinematics',
      'giberishIsOurCommonLanguage',
    ],
    teaching: ['reTheTalkingRobot', 'nyuK12XrCohort2026', 'threejsWorkshopNyuTandonMakerspaceDesignLab'],
  };
  for (const [category, targets] of Object.entries(categories)) {
    for (const target of targets) {
      const matches = galleryItems.filter(item => item.target === target);
      assert.equal(matches.length, 1, target);
      assert.equal(getProjectNavigation(pages, target).categoryId, category);
      assert.equal(matches[0].title, byId.get(target).projectDetails.title);
      assert.ok(!byId.get(category).hiddenProjectItems?.some(item => item.target === target));
    }
  }
});

function checkBoard(page, portrait, blocks, compact = false) {
  const [width, depth] = boardSize(page, portrait, compact);
  const ids = new Set();
  for (const [i, a] of blocks.entries()) {
    assert.ok(!ids.has(a.id), `Duplicate block ID ${a.id}`);
    ids.add(a.id);
    assert.ok(a.worldW > 0 && a.worldD > 0 && a.height > 0, a.id);
    assert.ok(2 * Math.abs(a.worldX) + a.worldW <= width + 1e-8, a.id);
    assert.ok(2 * Math.abs(a.worldZ) + a.worldD <= depth + 1e-8, a.id);
    assert.equal(hasBlockAction(a), ['interaction', 'moreInfo'].includes(a.type), a.id);
    for (const b of blocks.slice(i + 1)) {
      assert.ok(2 * Math.abs(a.worldX - b.worldX) >= a.worldW + b.worldW ||
        2 * Math.abs(a.worldZ - b.worldZ) >= a.worldD + b.worldD, `${a.id} overlaps ${b.id}`);
    }
  }
}

function checkCatalogue(page, portrait, blocks, compact = false) {
  checkBoard(page, portrait, blocks, compact);
  const [width, depth] = boardSize(page, portrait, compact);
  // Reconstruct each original rectangle before its half-seam was cut on all sides.
  const gap = 0.08;
  const area = blocks.reduce((sum, b) => sum + (b.worldW + gap) * (b.worldD + gap), 0);
  assert.ok(Math.abs(width * depth - area) < 1e-8, `${page.id} does not fill the board`);
  for (const block of blocks) {
    assert.notEqual(block.face, 'pending');
    assert.doesNotMatch(Object.values(block.content ?? {}).join(' '), /details\s+pending/i);
    if (block.content?.src) {
      const [w, d] = block.content.art;
      assert.ok(w > 0 && w <= block.worldW, block.id);
      assert.ok(d > 0 && d <= block.worldD, block.id);
    }
  }
}

test('desktop Projects places the first two entries across the top, then the third at bottom left', () => {
  const page = byId.get('projects');
  const keys = catalogueBoard(page, false, pages).filter(b => b.face === 'work');
  assert.deepEqual(keys.slice(0, 3).map(b => b.action.target),
    ['threeDPrinterDashboard', 'astralProjection', 'mementoMoriClock']);
  const [first, second, third] = keys;
  assert.equal(first.worldX, third.worldX);
  assert.ok(first.worldZ < third.worldZ);
  assert.ok(first.worldX < second.worldX && keys.some(key => key.worldX > second.worldX));
  const left = key => key.worldX - key.worldW / 2;
  const top = key => key.worldZ - key.worldD / 2;
  const bottom = key => key.worldZ + key.worldD / 2;
  assert.ok(Math.abs(left(first) - Math.min(...keys.map(left))) < 1e-8);
  assert.ok(Math.abs(top(first) - Math.min(...keys.map(top))) < 1e-8);
  assert.ok(Math.abs(top(first) - top(second)) < 1e-8);
  assert.ok(Math.abs(bottom(third) - Math.max(...keys.map(bottom))) < 1e-8);
});

const catalogueViews = [
  ['desktop', false, false, 10],
  ['portrait', true, false, 5],
  ['compact landscape', false, true, 4],
];

function checkCataloguePager(blocks, pageIndex, total) {
  const [paper, red, , yellow] = DEFAULT_PALETTE;
  const controls = blocks.filter(b => b.action?.type === 'cataloguePage');
  const indicators = blocks.filter(b => b.subtype === 'pageIndicator').sort((a, b) => a.worldX - b.worldX);
  const previous = blocks.find(b => b.face === 'previous');
  const next = blocks.find(b => b.face === 'next');
  assert.ok(!blocks.some(b => b.face === 'range'));
  if (total === 1) {
    assert.equal(controls.length, 0);
    assert.equal(indicators.length, 0);
    assert.ok(!previous && !next);
    return;
  }
  assert.equal(controls.length, total + 2);
  assert.equal(indicators.length, total);
  assert.ok(previous && next);
  assert.deepEqual(previous.action, { type: 'cataloguePage', direction: -1 });
  assert.deepEqual(next.action, { type: 'cataloguePage', direction: 1 });
  assert.equal(previous.color, yellow);
  assert.equal(next.color, yellow);
  assert.equal(previous.worldZ, next.worldZ);
  assert.ok(blocks.filter(b => b.face === 'work').every(b => b.worldZ < previous.worldZ));
  for (const [index, cube] of indicators.entries()) {
    const active = index === pageIndex;
    assert.ok(previous.worldX < cube.worldX && cube.worldX < next.worldX);
    assert.equal(cube.worldZ, previous.worldZ);
    assert.equal(cube.pageIndex, index);
    assert.equal(cube.isCurrentPage, active);
    assert.equal(cube.color, active ? red : paper);
    if (!active) assert.ok(cube.height < indicators[pageIndex].height);
    assert.deepEqual(cube.action, { type: 'cataloguePage', pageIndex: index });
  }
}

function checkCataloguePages(page, collection, portrait, compact, limit) {
  const targets = getWorkIndexItems(page, collection).map(item => item.target);
  const total = portrait || compact ? Math.ceil(targets.length / limit) : 1;
  const render = pageIndex => catalogueBoard(page, portrait, collection, { compact, pageIndex });
  const pagerGeometry = sheet => sheet.filter(b => b.action?.type === 'cataloguePage')
    .map(b => [b.action, b.worldX, b.worldZ, b.worldW, b.worldD]);
  const sheets = [];
  const keys = [];
  for (let pageIndex = 0; pageIndex < total; pageIndex++) {
    const blocks = render(pageIndex);
    checkCatalogue(page, portrait, blocks, compact);
    checkCataloguePager(blocks, pageIndex, total);
    const work = blocks.filter(b => b.face === 'work');
    const offset = pageIndex * limit;
    assert.deepEqual(work.map(b => b.action.target), targets.slice(offset, offset + limit));
    sheets.push(blocks);
    keys.push(...work);
    assert.deepEqual(pagerGeometry(blocks), pagerGeometry(sheets[0]));
  }
  assert.deepEqual(render(-1), sheets.at(-1));
  assert.deepEqual(render(total), sheets[0]);
  return { first: sheets[0], keys };
}

for (const [view, portrait, compact, limit] of catalogueViews.filter(([, p, c]) => p || c)) {
  test(`${view} arrows and page cubes appear after ${limit} projects and wrap through a one-item last page`, () => {
    const source = byId.get('projects');
    for (const size of [limit - 1, limit, limit + 1]) {
      const page = { ...source, projectItems: source.projectItems.slice(0, size) };
      const collection = pages.map(p => p === source ? page : p);
      const { keys } = checkCataloguePages(page, collection, portrait, compact, limit);
      assert.equal(keys.length, size);
    }
  });
}

test('larger collections retain the desktop overview, mobile pages and full gallery navigation', () => {
  const source = byId.get('projects');
  for (let size = 20; size <= 35; size++) {
    const page = { ...source, projectItems: [] };
    const expanded = pages.map(p => p === source ? page : p);
    for (let i = 0; i < size; i++) {
      const item = source.projectItems[i % source.projectItems.length];
      const id = item.target + '-' + i;
      page.projectItems.push({ ...item, id, target: id });
      expanded.push({ ...byId.get(item.target), id });
    }
    const targets = getWorkIndexItems(page, expanded).map(item => item.target);
    for (const [, portrait, compact, limit] of catalogueViews) {
      const { keys } = checkCataloguePages(page, expanded, portrait, compact, limit);
      assert.equal(keys.length, portrait || compact ? size : limit);
    }
    for (const [index, target] of targets.entries()) {
      const nav = getProjectNavigation(expanded, target);
      assert.equal(nav.count, size);
      assert.deepEqual(nav.pageIds, targets);
      assert.equal(nav.previousPageId, targets[(index + size - 1) % size]);
      assert.equal(nav.nextPageId, targets[(index + 1) % size]);
    }
  }
});

const categories = ['projects', 'teaching', 'experiments'];
for (const [view, portrait, compact, limit] of catalogueViews) {
  for (const id of categories) {
    test(`${view} ${id} board shows up to ${limit} entries in catalogue order`, () => {
      const page = byId.get(id);
      const { first, keys } = checkCataloguePages(page, pages, portrait, compact, limit);
      for (const target of ['home', 'tags', ...categories.filter(category => category !== id)]) {
        const key = first.find(b => b.action?.target === target);
        assert.deepEqual(key?.action, { type: 'state', target });
        if (categories.includes(target)) assert.equal(key.count, byId.get(target).projectItems.length);
      }
      const active = first.filter(b => b.active);
      assert.equal(active.length, 1);
      assert.ok(!active[0].action);
      assert.equal(active[0].count, page.projectItems.length);

      for (const key of keys) {
        const target = key.action.target;
        assert.equal(key.action.type, 'state');
        const details = byId.get(target).projectDetails;
        const { title, subtitle, src, alt, art } = key.content;
        const caption = getWorkCaption(details);
        assert.equal(title, caption.title, target);
        assert.equal(subtitle, caption.subtitle, target);
        if (details.placeholder || !details.image) {
          assert.ok(!src && !art, target);
        } else {
          assert.equal(src, details.image, target);
          assert.equal(alt, details.imageAlt, target);
        }
      }
    });
  }
}

for (const [view, portrait, compact] of catalogueViews) {
  test(`${view} directory exposes every tag once with its original label and destination`, () => {
    const directory = createTagsPage(data, { backTarget: 'powaiYear1' });
    const kinds = ['topic', 'organization', 'year'];
    const tabbed = portrait || compact;
    const displayed = [];
    for (const selected of tabbed ? kinds : [undefined]) {
      const blocks = directoryBoard(directory, portrait, selected, compact);
      checkCatalogue(directory, portrait, blocks, compact);
      assert.equal(blocks.find(b => b.face === 'back').action.target, directory.backTarget);
      const sections = blocks.filter(b => b.face === (tabbed ? 'tab' : 'group'));
      assert.deepEqual(sections.map(b => b.count), kinds.map(kind => directory.tags.filter(t => t.kind === kind).length));
      assert.deepEqual(sections.filter(b => b.action?.type === 'tagSection').map(b => b.action.kind), tabbed ? kinds : []);
      assert.deepEqual(sections.filter(b => b.active).map(b => b.action.kind), tabbed ? [selected] : []);
      const keys = blocks.filter(b => b.face === 'tag');
      const topics = keys.filter(b => b.tagKind === 'topic');
      if (topics.length) {
        const columns = portrait ? 2 : compact ? 4 : 3;
        const centers = row => row.map(b => b.worldX);
        assert.deepEqual(centers(topics.slice(0, columns)), centers(topics.slice(columns, 2 * columns)));
      }
      const years = keys.filter(b => b.tagKind === 'year');
      if (years.length) {
        assert.equal(years[0].action.tag, '2027');
        assert.equal(years[0].empty, false);
        assert.equal(years.at(-1).action.tag, '2019');
        assert.ok(years.slice(1).every(year => year.worldW < years[0].worldW));
      }
      for (const block of keys) {
        if (tabbed) assert.equal(block.tagKind, selected);
        assert.equal(block.empty, directory.emptyTagIds.includes(block.action.tag));
        displayed.push({ id: block.action.tag, label: block.content.text, kind: block.tagKind });
      }
    }
    assert.deepEqual(displayed, directory.tags);
  });
}

for (const portrait of [false, true]) {
  const view = portrait ? 'portrait' : 'desktop';
  test(`${view} home fits its board and keeps Projects primary with every authored destination`, () => {
    const home = byId.get('home');
    const blocks = homeBoard(home, portrait, pages);
    checkBoard(home, portrait, blocks);
    assert.deepEqual(blocks.filter(b => b.face === 'primary').map(b => b.action.target), ['projects']);
    const highlights = blocks.filter(b => b.face === 'highlight');
    assert.deepEqual(highlights.map(b => b.action.target), ['liveBallData', 'xrToneSynthesizerBeatSequencer', 'architecturalVisualizationVr']);
    for (const key of highlights) {
      const { projectDetails } = byId.get(key.action.target);
      assert.equal(key.action.type, 'state');
      assert.equal(key.content.src, projectDetails.image);
      assert.ok(key.content.label && key.worldD > key.content.captionHeight);
    }
    for (const source of home.blocks) {
      const block = blocks.find(b => b.id === source.id);
      assert.deepEqual(block.content, source.content);
      assert.deepEqual(block.action, source.action);
      assert.equal(block.count, byId.get(source.action?.target)?.projectItems?.length);
    }
  });

  test(`${view} project boards fit all gallery pages and preserve navigation, tags and details`, () => {
    for (const { target } of galleryItems) {
      const page = byId.get(target);
      const details = page.projectDetails;
      const nav = { ...getProjectNavigation(pages, target), backTarget: 'tag:srishti' };
      const blocks = projectBoard({ ...page, projectNavigation: nav }, portrait);
      checkBoard(page, portrait, blocks);
      const face = name => blocks.find(b => b.face === name);
      assert.deepEqual(face('back').action, { type: 'back', target: nav.backTarget });
      assert.deepEqual(face('utility').action, { type: 'state', target: 'tags' });
      assert.deepEqual(face('previous').action, { type: 'project', target: nav.previousPageId });
      assert.deepEqual(face('next').action, { type: 'project', target: nav.nextPageId });
      assert.equal(face('category').number, nav.index + 1);
      assert.equal(face('category').count, nav.count);
      assert.deepEqual(face('category').action, { type: 'state', target: nav.categoryId });
      const indicators = blocks.filter(b => b.subtype === 'pageIndicator');
      assert.deepEqual(indicators.map(b => b.action.target), nav.pageIds);
      assert.deepEqual(indicators.filter(b => b.isCurrentPage).map(b => b.action.target), [target]);
      if (details.presentation?.layout === 'fillers') {
        assert.ok(blocks.some(b => b.type === 'filler'));
        assert.ok(blocks.every(b => b.action || b.type === 'filler' || b.face === 'bars'), target);
      } else {
        assert.equal(face('headline').content.text, details.tileTitle ?? details.title);
      }
      if (details.placeholder && !details.modal) {
        assert.equal(face('more'), undefined);
        assert.equal(face('description'), undefined);
        assert.ok(!blocks.some(b => b.subtype === 'image' || b.type === 'moreInfo'));
      } else {
        assert.equal(face('more').type, 'moreInfo');
        assert.equal(face('more').content.label, 'View details');
        assert.deepEqual(face('more').modal, details.modal);
      }
      assert.deepEqual(face('external')?.action, details.link?.url ? { type: 'link', url: details.link.url } : undefined);
      const metadata = details.metadata ?? details.modal?.metadata ?? {};
      for (const [kind, values] of [['topic', details.tags], ['organization', metadata.organizations], ['year', metadata.years]]) {
        const tags = blocks.filter(b => b.metadataKind === kind);
        assert.deepEqual(tags.map(b => b.action), (values ?? []).map(v => ({ type: 'tag', tag: v.id ?? v })), target);
        assert.deepEqual(tags.map(b => b.content.text), (values ?? []).map(v => String(v.label ?? v)), target);
      }
    }
  });
}
