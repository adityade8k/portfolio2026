import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boardSize, homeBoard, projectBoard, directoryBoard } from '../src/core/board.js';
import { createTagsPage } from '../src/core/tagDirectory.js';
import { getProjectNavigation } from '../src/core/projectNavigation.js';
import { hasBlockAction } from '../src/core/readingView.js';

const data = JSON.parse(readFileSync(new URL('../src/data/pages.json', import.meta.url)));
const { pages } = data;
const byId = new Map(pages.map(page => [page.id, page]));
const galleryItems = pages.flatMap(page => page.projectItems ?? []);

test('recent projects, experiments and workshops each have one visible destination in their own category', () => {
  const categories = {
    projects: ['makerSpaceWebsiteRevamp', 'astralProjection', 'thodaAurBhuno', 'mementoMoriClock', 'mouseCameraAction'],
    experiments: [
      'empireStateBuildingSimulator', 'shardGenerator', 'ccnycPoster', 'k12XrSketch', 'whatADogDreamsOf',
      'lotusFlowersEverywhere', 'portraitChallenge', 'lightPaintingRobot', 'inverseKinematics',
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

function checkBoard(page, portrait, blocks) {
  const [width, depth] = boardSize(page, portrait);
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

for (const portrait of [false, true]) {
  const view = portrait ? 'portrait' : 'desktop';
  test(`${view} directory exposes every tag once with its original label and destination`, () => {
    const directory = createTagsPage(data, { backTarget: 'powaiYear1' });
    const kinds = ['topic', 'organization', 'year'];
    const displayed = [];
    for (const selected of portrait ? kinds : [undefined]) {
      const blocks = directoryBoard(directory, portrait, selected);
      checkBoard(directory, portrait, blocks);
      assert.equal(blocks.find(b => b.face === 'back').action.target, directory.backTarget);
      assert.deepEqual(blocks.filter(b => b.action?.type === 'tagSection').map(b => b.action.kind), portrait ? kinds : []);
      for (const block of blocks.filter(b => b.face === 'tag')) {
        if (portrait) assert.equal(block.tagKind, selected);
        displayed.push({ id: block.action.tag, label: block.content.text, kind: block.tagKind });
      }
    }
    assert.deepEqual(displayed, directory.tags);
  });

  test(`${view} home fits its board and keeps Projects primary with every authored destination`, () => {
    const home = byId.get('home');
    const blocks = homeBoard(home, portrait, pages);
    checkBoard(home, portrait, blocks);
    assert.deepEqual(blocks.filter(b => b.face === 'primary').map(b => b.action.target), ['projects']);
    const highlights = blocks.filter(b => b.face === 'highlight');
    assert.deepEqual(highlights.map(b => b.action.target), ['liveBallData', 'xrToneSynthesizerBeatSequencer', 'walkthrough3d']);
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
