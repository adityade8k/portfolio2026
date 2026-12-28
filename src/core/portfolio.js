import { getNewestProjectItems, getProjectNavigation } from './projectNavigation.js';
import { normalizeTag } from './projectTags.js';

const categories = ['projects', 'teaching', 'experiments'];
const colors = ['red', 'blue', 'yellow'];
const pad = n => String(n).padStart(2, '0');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function arrow(direction = 'right') {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('class', 'arrow arrow--' + direction);
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<path fill="none" stroke="currentColor" stroke-width="2" d="M1 12h21M13 3l9 9-9 9"/>';
  return icon;
}

function link(pageId, text, className) {
  const a = el('a', className, text);
  a.href = pageId === 'home' ? '#/' : '#/' + encodeURIComponent(pageId);
  a.dataset.page = pageId;
  return a;
}

function external(url, text, className) {
  const a = el('a', className, text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.append(arrow('up'));
  return a;
}

function button(name, className, action) {
  const b = el('button', className, name);
  b.type = 'button';
  b.dataset.view = action;
  return b;
}

function tagLink(tag, text = tag) {
  const a = link('tag:' + normalizeTag(tag), text, 'tag-link');
  a.dataset.tag = tag;
  return a;
}

function tagDirectoryLink() {
  const a = link('tags', 'Explore by tags', 'tags-link');
  const glyph = el('span', 'hash');
  glyph.setAttribute('aria-hidden', 'true');
  a.prepend(glyph);
  return a;
}

export function createPortfolio(pages, { navigate, onView, onHighlight }) {
  const root = document.querySelector('#portfolio');
  const header = root.querySelector('.primary');
  const index = root.querySelector('.index');
  const home = pages.find(p => p.id === 'home');
  const about = pages.find(p => p.id === 'about').overlay;
  const resume = about.sections.find(s => s.type === 'link' && s.url.endsWith('.pdf'));
  const getLabel = target => home.blocks.find(block => block.action?.target === target).content.label
    .toLowerCase().replace(/\n/g, ' ').replace(/(^|& )\w/g, letter => letter.toUpperCase());

  root.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const control = event.target.closest('[data-view], [data-page]');
    if (!control) return;
    event.preventDefault();
    const { page, tag, view } = control.dataset;
    const origin = { x: event.clientX, y: event.clientY };
    if (page) navigate(page, tag, origin);
    else onView(view, origin);
  });
  for (const event of ['pointerover', 'focusin', 'pointerout', 'focusout']) {
    index.addEventListener(event, e => {
      const row = e.target.closest('.category');
      if (!row || row.contains(e.relatedTarget)) return;
      onHighlight(event.endsWith('out') ? null : row.dataset.page);
    });
  }

  function renderHeader(active) {
    header.replaceChildren();
    if (active !== 'home') {
      const sections = el('div', 'sections');
      for (const target of categories) {
        const a = link(target, getLabel(target));
        a.dataset.color = colors[categories.indexOf(target)];
        if (target === active) a.setAttribute('aria-current', 'page');
        sections.append(a);
      }
      const tags = link('tags', 'Tags');
      if (active === 'tags') tags.setAttribute('aria-current', 'page');
      sections.append(tags);
      header.append(sections);
    }
    header.append(link('about', getLabel('about')));
    if (resume) header.append(external(resume.url, 'Résumé'));
  }

  function renderHome() {
    const intro = el('div', 'introduction');
    intro.append(el('h1', '', about.title), el('p', '', home.blocks.find(b => b.id === 'home-intro').content.text));
    const nav = el('nav', 'categories');
    nav.setAttribute('aria-label', 'Portfolio sections');
    categories.forEach((target, i) => {
      const a = link(target, '', 'category');
      a.dataset.color = colors[i];
      const count = pages.find(p => p.id === target).projectItems.length;
      a.append(el('span', 'swatch'), el('span', 'category-label', getLabel(target)), el('sup', '', pad(count)), arrow());
      nav.append(a);
    });
    index.append(intro, nav, tagDirectoryLink());
  }

  function renderProject(page, navigation, backTarget) {
    const { categoryId, index: selected, pageIds, previousPageId, nextPageId } = navigation;
    const details = page.projectDetails;
    const group = el('div', 'section-heading');
    const heading = el('h1', '', getLabel(categoryId));
    const nav = el('nav', 'pager');
    for (const [id, dir, name] of [[previousPageId, 'left', 'Previous'], [nextPageId, 'right', 'Next']]) {
      const a = link(id);
      a.setAttribute('aria-label', name + ' project');
      a.append(arrow(dir));
      nav.append(a);
      if (dir === 'left') nav.append(el('span', '', pad(selected + 1) + ' / ' + pad(pageIds.length)));
    }
    group.append(heading, nav);
    const list = el('ol', 'work-list');
    pageIds.forEach((id, i) => {
      const item = pages.find(p => p.id === id).projectDetails;
      const row = el('li');
      const title = link(id, '', 'work-title');
      title.append(el('span', 'work-number', pad(i + 1)), el('span', '', item.tileTitle ?? item.title));
      row.append(title);
      if (i === selected) {
        row.className = 'selected';
        title.setAttribute('aria-current', 'page');
        row.append(el('p', 'summary', details.textBlocks?.[0]));
        const actions = el('div', 'actions');
        const more = button('More info', 'read', 'details');
        more.append(arrow());
        actions.append(more);
        if (details.link?.url) actions.append(external(details.link.url, details.link.label || 'Visit'));
        row.append(actions);
      }
      list.append(row);
    });
    const links = el('div', 'work-links');
    if (backTarget?.startsWith('tag:')) {
      const back = link(backTarget, 'Tag results', 'back');
      back.prepend(arrow('left'));
      index.append(back);
    }
    links.append(tagDirectoryLink());
    index.append(group, list, links);
  }

  function renderDirectory(page) {
    index.append(el('h1', '', 'Explore by tags'));
    const catalog = el('div', 'catalog');
    for (const [kind, label] of [['topic', 'Topic'], ['organization', 'Organization'], ['year', 'Year']]) {
      const group = el('section');
      group.append(el('h2', '', label));
      for (const tag of page.tags.filter(t => t.kind === kind)) group.append(tagLink(tag.id, tag.label));
      catalog.append(group);
    }
    index.append(catalog);
  }

  function renderResults(page) {
    const back = link('tags', 'All tags', 'back');
    back.prepend(arrow('left'));
    index.append(back, el('h1', '', page.title));
    const list = el('ol', 'results');
    getNewestProjectItems(page, pages).forEach(item => {
      const row = el('li');
      const a = link(item.target);
      const thumb = el('img');
      thumb.src = item.thumbnail;
      thumb.alt = '';
      a.append(thumb, el('span', '', item.title), arrow());
      row.append(a);
      list.append(row);
    });
    if (!list.children.length) index.append(el('p', '', 'No projects yet. This tag is ready for future work.'));
    index.append(list);
  }

  function setTitle(page) {
    const label = page.projectDetails?.title ?? page.title ?? 'Explore by tags';
    document.title = page.id === 'home' ? about.title + ' — Creative Technologist & Design Educator'
      : (page.id === 'about' ? 'About' : label) + ' — ' + about.title;
  }

  function render(page, backTarget) {
    const focused = document.activeElement;
    const pagerAction = focused.closest('.pager') && focused.getAttribute('aria-label');
    const restoreFocus = root.contains(focused) && focused.matches(':focus-visible');
    const navigation = getProjectNavigation(pages, page.id);
    const active = navigation?.categoryId ?? (page.id === 'home' ? 'home' : 'tags');
    root.dataset.section = active;
    root.dataset.color = colors[categories.indexOf(active)] ?? 'red';
    renderHeader(active);
    index.replaceChildren();
    if (active === 'home') renderHome();
    else if (navigation) renderProject(page, navigation, backTarget);
    else if (page.id === 'tags') renderDirectory(page);
    else if (page.id.startsWith('tag:')) renderResults(page);
    else index.append(el('h1', '', page.projectDetails?.title ?? page.title), link('home', 'Home'));
    root.scrollTop = 0;
    index.scrollTop = 0;
    const selected = index.querySelector('.selected');
    if (selected && index.clientHeight) {
      const delta = selected.getBoundingClientRect().bottom - index.getBoundingClientRect().bottom;
      if (delta > 0) index.scrollTop = delta + 12;
    }
    if (restoreFocus) {
      const next = (pagerAction && index.querySelector(`.pager [aria-label="${pagerAction}"]`)) ??
        index.querySelector('.selected .work-title') ?? index.querySelector('h1');
      if (next) {
        if (next.tagName === 'H1') next.tabIndex = -1;
        next.focus({ preventScroll: true });
      }
    }
    setTitle(page);
  }

  return {
    render,
    setTitle,
    showPoster(page) {
      root.classList.add('no-webgl');
      const stage = root.querySelector('.stage');
      const src = page.id === 'home' ? '/images/studio.png' : page.projectDetails?.image;
      stage.hidden = !src;
      if (!src) return;
      const image = el('img', 'poster');
      image.src = src;
      image.alt = page.projectDetails?.imageAlt ?? '';
      stage.replaceChildren(image);
    },
    highlight(target) {
      for (const row of index.querySelectorAll('.category')) row.classList.toggle('active', row.dataset.page === target);
    },
    setReading(reading) {
      root.dataset.reading = String(reading);
      root.querySelector('[data-view="top"]').textContent = reading ? '3D view' : 'Top view';
    },
  };
}
