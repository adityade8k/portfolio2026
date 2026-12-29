import assert from 'node:assert/strict';
import test from 'node:test';
import { getNewestProjectItems, getPageIdFromHash, getProjectNavigation, getWorkCaption, getWorkIndexItems, isWorkCategory, resolveCategoryPageId } from '../src/core/projectNavigation.js';

const item = (target, extra = {}) => ({ target, ...extra });
const detail = (id, years) => ({ id, projectDetails: { metadata: { years } } });
const targets = (items) => items.map(({ target }) => target);

function freezeTree(value) {
  Object.freeze(value);
  Object.values(value).forEach((entry) => {
    if (entry && typeof entry === 'object' && !Object.isFrozen(entry)) freezeTree(entry);
  });
  return value;
}

test('gallery ordering uses the newest project year and puts undated projects last', () => {
  const category = { id: 'projects', projectItems: [item('recent'), item('old'), item('undated'), item('middle')] };
  const pages = [category, detail('recent', ['2026']), detail('old', [2019]), detail('undated', []), detail('middle', ['2024'])];
  assert.deepEqual(targets(getNewestProjectItems(category, pages)), ['recent', 'middle', 'old', 'undated']);
});

test('only the three work categories open the directory, never a tag result or detail route', () => {
  for (const id of ['projects', 'experiments', 'teaching']) assert.equal(isWorkCategory(id), true);
  for (const id of [null, 'tags', 'tag:xr-vr', 'tag:projects', 'powaiYear1']) assert.equal(isWorkCategory(id), false);
});

test('route hashes retain project IDs and normalize encoded or plain tag links', () => {
  assert.equal(getPageIdFromHash('#/liveBallData'), 'liveBallData');
  assert.equal(getPageIdFromHash('#about'), 'about');
  assert.equal(getPageIdFromHash('#/walkthrough3d'), 'architecturalVisualizationVr');
  assert.equal(getPageIdFromHash('#/tag%3ATHREE.JS'), 'tag:three-js');
  assert.equal(getPageIdFromHash('#/tag:Teaching%20%26%20Research'), 'tag:teaching-research');
});

test('empty or malformed route hashes can fall back to Home', () => {
  for (const hash of ['', '#/', '#/%E0%A4%A', '#/tag%3A', '#/tag%3A%21']) {
    assert.equal(getPageIdFromHash(hash), null, hash);
  }
});

test('catalogue and gallery prioritize documented cases over newer posters and placeholders', () => {
  const category = { id: 'teaching', projectItems: ['old', 'new', 'poster', 'pending'].map(id => item(id)) };
  const poster = detail('poster', [2025]);
  poster.projectDetails.modal = { sections: [{ type: 'image' }] };
  const pending = detail('pending', [2026]);
  pending.projectDetails.placeholder = true;
  const pages = freezeTree([category, detail('old', [2022]), detail('new', [2024]), poster, pending]);
  assert.deepEqual(targets(getNewestProjectItems(category, pages)), ['pending', 'poster', 'new', 'old']);
  const order = ['new', 'old', 'poster', 'pending'];
  assert.deepEqual(targets(getWorkIndexItems(category, pages)), order);
  assert.equal(resolveCategoryPageId(pages, 'teaching'), order[0]);
  for (const [index, id] of order.entries()) {
    const navigation = getProjectNavigation(pages, id);
    assert.deepEqual(navigation.pageIds, order);
    assert.equal(navigation.index, index);
    assert.equal(navigation.previousPageId, order.at(index - 1));
    assert.equal(navigation.nextPageId, order[(index + 1) % order.length]);
  }
});

test('work captions normalize tile titles and use a year range and credited role', () => {
  const caption = getWorkCaption({
    title: 'Workshop', tileTitle: '  Programming\nWorkshop ',
    metadata: { years: [2022, '2023', { label: '2024' }], role: 'Workshop  facilitator' },
    tags: ['P5.JS'],
  });
  assert.deepEqual(caption, {
    title: 'Programming Workshop', period: '2022–2024', role: 'Workshop facilitator',
    subtitle: '2022–2024 · Workshop facilitator',
  });
  assert.equal(getWorkCaption({
    tileSubtitle: 'A hands-on programming workshop',
    metadata: { years: [2024], role: 'Workshop facilitator' },
  }).subtitle, '2024 · A hands-on programming workshop');
});

test('work captions fall back to two tags, then the intro heading, without dangling separators', () => {
  const caption = getWorkCaption({
    tileTitle: 'VR Synth +\nStep Sequencer', tags: ['THREE.JS', { label: 'TONE.JS' }, 'XR / VR'],
    modal: { metadata: { years: [2025] }, introHeading: 'Making music through spatial interfaces.' },
  });
  assert.deepEqual(caption, {
    title: 'VR Synth + Step Sequencer', period: '2025', role: 'THREE.JS · TONE.JS',
    subtitle: '2025 · THREE.JS · TONE.JS',
  });
  const origami = getWorkCaption({ title: 'Origami', tags: [], modal: { introHeading: 'Folded paper studies' } });
  assert.equal(origami.subtitle, 'Folded paper studies');
  assert.deepEqual(getWorkCaption({}), { title: '', period: '', role: '', subtitle: '' });
});

test('placeholder captions use only supplied dates, roles and tags', () => {
  const pending = { placeholder: true, modal: { introHeading: 'Documentation coming soon.' } };
  assert.equal(getWorkCaption(pending).subtitle, '');
  assert.equal(getWorkCaption({ placeholder: true }).subtitle, '');
  const dated = { ...pending, metadata: { years: [2026] } };
  assert.equal(getWorkCaption(dated).subtitle, '2026');
  assert.equal(getWorkCaption({ ...dated, tags: ['XR / VR'] }).subtitle, '2026 · XR / VR');
  assert.equal(getWorkCaption({ ...pending, metadata: { role: 'Instructor' }, tags: ['XR / VR'] }).subtitle, 'Instructor');
});

test('multiple years, full year ranges, and structured labels or IDs sort by their latest explicit year', () => {
  const category = { id: 'teaching', projectItems: [item('multiple'), item('range'), item('label'), item('id'), item('ongoing')] };
  const pages = [
    category,
    detail('multiple', ['2020', 2025, '2022']),
    detail('range', ['2021–2024']),
    detail('label', [{ label: '2023 / 2026' }]),
    detail('id', [{ id: 'year-2027', label: 'Commission' }]),
    detail('ongoing', ['2020–ongoing'])
  ];
  assert.deepEqual(targets(getNewestProjectItems(category, pages)), ['id', 'label', 'multiple', 'range', 'ongoing']);
});

test('equal years and undated projects retain reverse-authored order without mutating source items', () => {
  const category = { id: 'experiments', projectItems: [item('a'), item('unknown-a'), item('b'), item('unknown-b'), item('c')] };
  const pages = freezeTree([category, detail('a', ['2024']), detail('b', [2024]), detail('c', ['2024']), detail('unknown-a', []), detail('unknown-b', ['Ongoing'])]);
  const result = getNewestProjectItems(category, pages);
  assert.deepEqual(targets(result), ['c', 'b', 'a', 'unknown-b', 'unknown-a']);
  assert.deepEqual(targets(category.projectItems), ['a', 'unknown-a', 'b', 'unknown-b', 'c']);
  assert.equal(result[0], category.projectItems[4]);
});

test('item metadata and item years remain usable when no page collection is supplied', () => {
  const category = { projectItems: [
    item('metadata', { metadata: { years: ['2024'] } }),
    item('years', { years: [2026] }),
    item('year', { year: '2025' }),
    item('undated')
  ] };
  assert.deepEqual(targets(getNewestProjectItems(category)), ['years', 'year', 'metadata', 'undated']);
});

test('detail metadata takes precedence over item dates and modal metadata is a supported fallback', () => {
  const category = { id: 'projects', projectItems: [
    item('authoritative', { years: ['2030'] }), item('modal'), item('undated', { years: ['2040'] })
  ] };
  const pages = [
    category,
    detail('authoritative', ['2023']),
    { id: 'modal', projectDetails: { modal: { metadata: { years: ['2024'] } } } },
    detail('undated', [])
  ];
  assert.deepEqual(targets(getNewestProjectItems(category, pages)), ['modal', 'authoritative', 'undated']);
});

test('missing dates preserve legacy reverse order and empty categories fall back to Home', () => {
  assert.deepEqual(targets(getNewestProjectItems({ projectItems: [item('a'), item('b'), item('c')] })), ['c', 'b', 'a']);
  assert.deepEqual(getNewestProjectItems(), []);
  assert.deepEqual(getNewestProjectItems({ projectItems: [] }), []);
  assert.equal(resolveCategoryPageId([{ id: 'projects', projectItems: [] }], 'projects'), 'home');
  assert.equal(resolveCategoryPageId([], 'teaching'), 'home');
  assert.equal(resolveCategoryPageId([], 'about'), 'about');
});

test('entry targets, page indicators, and Next/Previous use the same chronological order with wraparound', () => {
  const category = { id: 'projects', projectItems: [item('new'), item('old'), item('middle')] };
  const pages = [category, detail('new', [2026]), detail('old', [2020]), detail('middle', [2024])];
  assert.equal(resolveCategoryPageId(pages, 'projects'), 'new');
  const expected = ['new', 'middle', 'old'];
  for (const [index, id] of expected.entries()) {
    const navigation = getProjectNavigation(pages, id);
    assert.equal(navigation.categoryId, 'projects');
    assert.equal(navigation.index, index);
    assert.equal(navigation.count, 3);
    assert.deepEqual(navigation.pageIds, expected);
    assert.equal(navigation.previousPageId, expected[(index + 2) % 3]);
    assert.equal(navigation.nextPageId, expected[(index + 1) % 3]);
  }
  assert.equal(getProjectNavigation(pages, 'about'), null);
});

test('a single dated project wraps to itself', () => {
  const category = { id: 'teaching', projectItems: [item('only')] };
  const navigation = getProjectNavigation([category, detail('only', [2026])], 'only');
  assert.equal(navigation.previousPageId, 'only');
  assert.equal(navigation.nextPageId, 'only');
  assert.equal(navigation.index, 0);
});
