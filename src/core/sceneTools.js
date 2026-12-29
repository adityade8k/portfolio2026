import '../sceneTools.css';
import { externalAnchor, socialLink } from './externalLinks.js';
import { getProjectNavigation, getWorkCaption, getWorkIndexItems, isCataloguePage, isWorkCategory, workCategories } from './projectNavigation.js';
import { getProjectTags, normalizeTag } from './projectTags.js';

const mapKeys = new Map([
  ['Escape', 'map-exit'],
  ['+', 'map-zoom-in'],
  ['=', 'map-zoom-in'],
  ['-', 'map-zoom-out'],
  ['0', 'map-fit'],
  ['ArrowLeft', 'map-left'],
  ['ArrowRight', 'map-right'],
  ['ArrowUp', 'map-up'],
  ['ArrowDown', 'map-down'],
]);

function element(name, text, className) {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(id, text) {
  const node = element('a', text);
  node.href = id === 'home' ? '#/' : '#/' + encodeURIComponent(id);
  node.dataset.page = id;
  return node;
}

function appendArrow(node, arrow) {
  const icon = element('span', arrow, 'scene-arrow');
  icon.setAttribute('aria-hidden', 'true');
  node.append(icon);
}

function external({ label, url }, text = label) {
  const node = externalAnchor(url);
  node.textContent = text;
  appendArrow(node, '↗');
  return node;
}

function tagLink(tag) {
  const id = normalizeTag(tag.id ?? tag);
  const node = link('tag:' + id, tag.label ?? tag);
  node.dataset.tag = id;
  return node;
}

function workList(items, find, currentId) {
  const list = element('ol', '', 'scene-index__list');
  for (const item of items) {
    const { projectDetails: details } = find(item.target);
    const li = element('li');
    const entry = link(item.target);
    if (item.target === currentId) entry.setAttribute('aria-current', 'page');
    const { title, period, role, subtitle } = getWorkCaption(details);
    const caption = element('span', '', 'scene-index__caption');
    caption.append(element('strong', title));
    const line = details.placeholder ? role : subtitle;
    if (line) caption.append(element('small', line));
    if (details.placeholder) {
      entry.append(element('span', period || '—', 'scene-index__mark'));
    } else {
      const img = element('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = details.image;
      entry.append(img);
    }
    entry.append(caption);
    appendArrow(entry, '→');
    li.append(entry);
    list.append(li);
  }
  return list;
}

function placeMapLabel(point, width, height, viewportWidth, viewportHeight, occupied) {
  if (!point || point.x < 0 || point.y < 0 || point.x > viewportWidth || point.y > viewportHeight) return null;
  const padding = 6;
  const gap = 3;
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const x = Math.max(halfWidth + padding, Math.min(point.x, viewportWidth - halfWidth - padding));
  for (const step of [0, -1, 1, -2, 2, -3, 3]) {
    const y = Math.max(halfHeight + padding, Math.min(point.y + step * (height + gap), viewportHeight - halfHeight - padding));
    const bounds = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
    if (occupied.some(other => bounds.left < other.right + gap && bounds.right + gap > other.left &&
        bounds.top < other.bottom + gap && bounds.bottom + gap > other.top)) continue;
    occupied.push(bounds);
    return { x, y };
  }
  return null;
}

export function createSceneTools(pages, { navigate, onView, onBrowse }) {
  const root = document.querySelector('#portfolio');
  const find = id => pages.find(page => page.id === id);
  const about = find('about').overlay;
  const profiles = about.profiles.filter(({ label }) => label === 'Instagram' || label === 'LinkedIn');
  function appendContacts(nav) {
    nav.append(external(about.resume, 'Résumé'));
    nav.append(...profiles.map(socialLink));
  }
  const intro = find('home').blocks.find(block => block.id === 'home-intro').content.text;
  let gallery;
  let current;
  let fallback = false;
  let mapLabels = [];
  let mapLabelLayout;

  const tools = element('div', '', 'scene-tools');
  tools.innerHTML = `
    <nav aria-label="Contact" class="scene-contacts"></nav>
    <button type="button" id="free-view" data-view="free" aria-controls="scene scene-map" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 12h8"/>
      </svg>
      <span>Free View</span>
    </button>
    <div class="scene-map-controls" hidden>
      <p id="map-gesture-hint" class="scene-map__hint">
        <span class="scene-map__mouse-hint">Drag to pan · Scroll to zoom</span>
        <span class="scene-map__touch-hint">Drag to pan · Pinch to zoom</span>
      </p>
      <div class="scene-map-controls__buttons" role="group" aria-label="Map zoom">
        <button type="button" data-view="map-zoom-out" aria-label="Zoom out" aria-keyshortcuts="-" title="Zoom out (−)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
        </button>
        <button type="button" data-view="map-zoom-in" aria-label="Zoom in" aria-keyshortcuts="=" title="Zoom in (+)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-7-7v14"/></svg>
        </button>
        <button type="button" data-view="map-fit" aria-label="Fit site" aria-keyshortcuts="0" title="Fit site (0)">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 8h8v8H8z"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="scene-controls">
      <button type="button" data-view="reset" title="Reset view" aria-label="Reset view" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7"/>
        </svg>
        <span>Reset</span>
      </button>
      <button type="button" data-view="top" aria-label="Flat view">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="var(--yellow)" d="M2 7 12 2 22 7 12 12Z"/>
          <path d="M2 7v10l10 5 10-5V7M12 12v10"/>
        </svg>
        <span>Flat view</span>
      </button>
      <button type="button" aria-haspopup="dialog" aria-controls="scene-index"
        aria-label="Catalog" title="Catalog">
        <svg viewBox="0 0 22 22" aria-hidden="true">
          <path stroke-width="3" d="M1 5h3M1 11h3M1 17h3"/>
          <path d="M7 5h14M7 11h14M7 17h14"/>
        </svg>
        <span>Catalog</span>
      </button>
    </div>`;
  const contacts = tools.querySelector('nav');
  appendContacts(contacts);
  const free = tools.querySelector('#free-view');
  const footerControls = tools.querySelector('.scene-controls');
  const [reset, top, open] = footerControls.querySelectorAll('button');
  const mapControls = tools.querySelector('.scene-map-controls');
  const canvas = root.querySelector('#scene');
  const hint = element('span', 'Drag to rotate', 'scene-hint');
  const status = element('h1', '', 'scene-status');
  status.setAttribute('aria-live', 'polite');
  const map = element('nav', '', 'scene-map');
  map.id = 'scene-map';
  map.setAttribute('aria-label', 'Site map');
  map.setAttribute('aria-describedby', 'map-gesture-hint');
  map.hidden = true;
  const mapTooltip = element('div', '', 'scene-map__tooltip');
  mapTooltip.setAttribute('aria-hidden', 'true');
  mapTooltip.hidden = true;
  map.append(mapTooltip);
  const dialog = element('dialog', '', 'scene-index');
  dialog.id = 'scene-index';
  dialog.setAttribute('aria-labelledby', 'scene-index-title');
  const sheet = element('div', '', 'scene-index__sheet');
  const header = element('header');
  const title = element('h2', 'Catalog');
  title.id = 'scene-index-title';
  const close = element('button', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close catalog');
  close.autofocus = true;
  const nav = element('nav', '', 'scene-index__links');
  nav.setAttribute('aria-label', 'Portfolio');
  const tags = link('tags');
  tags.append(element('span', 'Explore by tags', 'scene-index__long'), element('span', 'Tags', 'scene-index__short'));
  nav.append(link('home', 'Home'), link('about', 'About'), tags);
  appendContacts(nav);
  header.append(title, nav, close);

  const context = element('div', '', 'scene-index__context');
  const filters = element('div', '', 'scene-index__filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Work categories');
  const results = element('div');
  results.id = 'scene-index-results';
  results.setAttribute('aria-live', 'polite');
  for (const [id, label] of Object.entries(workCategories)) {
    const button = element('button');
    button.type = 'button';
    button.dataset.category = id;
    button.setAttribute('aria-controls', results.id);
    const count = String(find(id).projectItems.length).padStart(2, '0');
    button.setAttribute('aria-label', label + ', ' + Number(count));
    const name = element('span', id === 'teaching' ? 'Teaching' : label);
    if (id === 'teaching') name.append(element('span', ' & Research', 'scene-index__long'));
    button.append(name, element('small', count));
    button.addEventListener('click', () => showCategory(id));
    filters.append(button);
  }
  sheet.append(header, context, filters, results);
  dialog.append(sheet);
  root.append(status, tools, hint, map, dialog);

  free.addEventListener('click', () => onView('free'));
  for (const button of mapControls.querySelectorAll('button')) {
    button.addEventListener('click', () => onView(button.dataset.view));
  }
  reset.addEventListener('click', () => {
    if (document.activeElement === reset) top.focus({ preventScroll: true });
    onView('reset');
  });
  top.addEventListener('click', () => onView('top'));
  open.addEventListener('click', () => openIndex());
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  sheet.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const control = event.target.closest('[data-page], [data-view]');
    if (!control) return;
    event.preventDefault();
    const { page, tag, view } = control.dataset;
    const origin = event.detail ? { x: event.clientX, y: event.clientY } : undefined;
    // Return focus before a destination such as About opens another dialog.
    if (dialog.open) dialog.close();
    if (view) onView(view, origin);
    else navigate(page, tag, origin, {
      back: control.hasAttribute('data-back'), galleryStep: control.hasAttribute('data-gallery-step'),
    });
  });
  window.addEventListener('keydown', async event => {
    if (!map.hidden) {
      const action = mapKeys.get(event.key);
      if (!action || viewKeyBlocked(event) || (event.shiftKey && event.key !== '+') ||
          (event.repeat && (action === 'map-exit' || action === 'map-fit')) ||
          event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      event.preventDefault();
      onView(action);
      return;
    }
    const catalogueActive = !fallback && isCataloguePage(current?.id);
    const activate = catalogueActive && event.key === 'Enter' && event.target === canvas;
    if (!activate && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if ((!gallery && !catalogueActive) || viewKeyBlocked(event) || event.repeat || event.shiftKey) return;
    event.preventDefault();
    if (gallery) {
      return navigate(event.key === 'ArrowLeft' ? gallery.previousPageId : gallery.nextPageId,
        undefined, undefined, { galleryStep: true });
    }
    const item = await onBrowse(event.key);
    if (item && isCataloguePage(current.id) && !dialog.open) {
      canvas.focus({ preventScroll: true });
      status.textContent = [item.title, item.subtitle, 'Press Enter to open.'].filter(Boolean).join('. ');
    }
  });

  function viewKeyBlocked(event) {
    return dialog.open || root.inert || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
      document.querySelector('[data-modal-overlay]:not([hidden]), .cricket-details:not([hidden])');
  }

  function currentCategory() {
    return isWorkCategory(current.id) ? current.id : gallery?.categoryId ?? 'projects';
  }

  function openIndex() {
    showCategory(currentCategory());
    if (!dialog.open) {
      open.focus({ preventScroll: true });
      dialog.showModal();
    }
    dialog.scrollTop = 0;
  }

  function showCategory(id) {
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === id));
    }
    const items = getWorkIndexItems(find(id), pages);
    results.replaceChildren(workList(items, find, current.id));
  }

  function setTitle(page) {
    if (dialog.open) dialog.close();
    const label = page.id === 'about' ? 'About' : workCategories[page.id] ?? page.projectDetails?.title ?? page.title ?? 'Explore by tags';
    document.title = page.id === 'home' ? about.title + ' — Creative Technologist & Design Educator'
      : label + ' — ' + about.title;
    status.textContent = document.title;
  }

  function projectSummary(page, backTarget) {
    const details = page.projectDetails;
    const currentWork = element('div', '', 'scene-index__current');
    const panel = element('details');
    panel.open = fallback;
    panel.append(element('summary', details.tileTitle ?? details.title));
    currentWork.append(panel);
    for (const text of details.textBlocks ?? []) panel.append(element('p', text));
    const actions = element('div', '', 'scene-index__links');
    if (details.modal) {
      const more = element('button', 'View details', 'scene-index__details');
      more.type = 'button';
      more.dataset.view = 'details';
      appendArrow(more, '→');
      currentWork.append(more);
    }
    if (details.link?.url) actions.append(external(details.link));
    if (gallery) {
      const previous = link(gallery.previousPageId, '← Previous');
      const next = link(gallery.nextPageId, 'Next →');
      previous.dataset.galleryStep = '';
      next.dataset.galleryStep = '';
      previous.setAttribute('aria-keyshortcuts', 'ArrowLeft');
      next.setAttribute('aria-keyshortcuts', 'ArrowRight');
      actions.append(previous, next);
      if (isCataloguePage(backTarget)) {
        const back = link(backTarget, isWorkCategory(backTarget) ? '← Catalog' : '← Tag results');
        back.dataset.back = '';
        actions.append(back);
      }
    }
    panel.append(actions);
    const tags = getProjectTags(details);
    const links = element('div', '', 'scene-index__tags');
    for (const tag of tags) links.append(tagLink(tag));
    if (tags.length) panel.append(links);
    return currentWork;
  }

  function render(page, backTarget) {
    const focused = sheet.contains(document.activeElement);
    setTitle(page);
    current = page;
    gallery = getProjectNavigation(pages, page.id);
    tools.classList.toggle('is-catalogue', isCataloguePage(page.id));
    context.replaceChildren();
    if (page.id === 'home' && fallback) context.append(element('h3', about.title), element('p', intro));
    if (page.projectDetails) context.append(projectSummary(page, backTarget));
    if (page.backTarget && page.backTarget !== 'home' && page.backTarget !== 'tags') {
      const back = link(page.backTarget, '← Back');
      back.dataset.back = '';
      context.append(back);
    }
    if (page.id === 'tags') {
      for (const [kind, label] of [['topic', 'Topic'], ['organization', 'Organization'], ['year', 'Year']]) {
        const links = element('div', '', 'scene-index__tags');
        for (const tag of page.tags.filter(tag => tag.kind === kind)) {
          const entry = tagLink(tag);
          if (page.emptyTagIds?.includes(tag.id)) entry.append(' (0)');
          links.append(entry);
        }
        context.append(element('h3', label), links);
      }
    } else if (page.id.startsWith('tag:')) {
      const items = getWorkIndexItems(page, pages);
      context.append(element('h3', page.title), items.length ? workList(items, find) :
        element('p', 'No projects yet. This tag is ready for future work.'));
    }
    if (fallback) {
      showCategory(currentCategory());
      sheet.parentElement.scrollTop = 0;
      if (focused) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    }
  }

  function showFallback(backTarget) {
    if (fallback) return;
    fallback = true;
    if (dialog.open) dialog.close();
    tools.remove();
    hint.remove();
    map.remove();
    close.remove();
    const panel = element('section', '', 'scene-index scene-index--fallback');
    panel.setAttribute('aria-labelledby', title.id);
    panel.append(sheet);
    dialog.replaceWith(panel);
    render(current, backTarget);
  }

  function setReading(reading) {
    const label = reading ? '3D view' : 'Flat view';
    top.querySelector('span').textContent = label;
    top.setAttribute('aria-label', label);
    top.classList.toggle('is-flat', reading);
    hint.hidden = reading;
    reset.hidden = true;
  }

  function setFreeView(active) {
    if (!active && (map.contains(document.activeElement) || mapControls.contains(document.activeElement))) {
      free.focus({ preventScroll: true });
    }
    free.setAttribute('aria-pressed', String(active));
    tools.classList.toggle('is-free-view', active);
    mapControls.hidden = !active;
    map.hidden = !active;
    mapLabelLayout = null;
    if (!active) {
      for (const { node } of mapLabels) node.removeAttribute('data-placed');
      setMapHover(null);
    }
  }

  function setMapLabels(labels, openPage) {
    mapLabels = labels.map(({ text, pageId, x, z }) => {
      const node = pageId ? link(pageId, text) : element('span', text);
      node.className = 'scene-map__label';
      if (pageId) node.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        openPage(pageId);
      });
      return { node, pageId, x, z };
    });
    map.replaceChildren(...mapLabels.map(({ node }) => node), mapTooltip);
    mapLabels.sort((first, second) => Number(Boolean(second.pageId)) - Number(Boolean(first.pageId)));
    mapLabelLayout = null;
  }

  function updateMapLabels(project, activePageId) {
    if (map.hidden) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width !== mapLabelLayout?.width || height !== mapLabelLayout?.height) {
      const controls = [contacts, free, mapControls, footerControls].map(node => node.getBoundingClientRect());
      mapLabelLayout = { width, height, controls };
      for (const label of mapLabels) {
        label.width = label.node.offsetWidth;
        label.height = label.node.offsetHeight;
      }
    }
    const occupied = [...mapLabelLayout.controls];
    for (const label of mapLabels) {
      const { node, pageId, x, z } = label;
      const point = project({ x, z });
      const position = placeMapLabel(point, label.width, label.height, width, height, occupied);
      if (!position && document.activeElement === node) free.focus({ preventScroll: true });
      node.toggleAttribute('data-placed', Boolean(position));
      const isCurrent = Boolean(pageId && pageId === activePageId);
      if (isCurrent && !node.hasAttribute('aria-current')) node.setAttribute('aria-current', 'page');
      if (!isCurrent && node.hasAttribute('aria-current')) node.removeAttribute('aria-current');
      if (position && (position.x !== label.left || position.y !== label.top)) {
        label.left = position.x;
        label.top = position.y;
        node.style.transform = `translate3d(${position.x}px, ${position.y}px, 0) translate(-50%, -50%)`;
      }
    }
  }

  function setMapHover(title, x, y) {
    mapTooltip.hidden = !title || map.hidden;
    if (mapTooltip.hidden) return;
    if (mapTooltip.textContent !== title) mapTooltip.textContent = title;
    const padding = 8;
    const separation = 14;
    const width = mapTooltip.offsetWidth;
    const height = mapTooltip.offsetHeight;
    const left = Math.max(padding, Math.min(x - width / 2, map.clientWidth - width - padding));
    const top = Math.max(padding, Math.min(y > height + separation + padding ? y - height - separation : y + separation,
      map.clientHeight - height - padding));
    mapTooltip.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }

  function setMoved(moved) {
    if (reset.hidden === moved) reset.hidden = !moved;
    if (moved && !hint.hidden) hint.hidden = true;
  }

  const clearance = () => Math.max(
    contacts.getBoundingClientRect().bottom,
    window.innerHeight - open.getBoundingClientRect().top,
  ) + 10;
  return { render, setTitle, setReading, setFreeView, setMapLabels, updateMapLabels, setMapHover, showFallback, clearance, setMoved };
}
