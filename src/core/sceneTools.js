import '../sceneTools.css';
import { getProjectNavigation, getWorkIndexItems } from './projectNavigation.js';
import { getProjectTags, normalizeTag } from './projectTags.js';

const sections = [
  ['projects', 'Projects'],
  ['teaching', 'Teaching & Research'],
  ['experiments', 'Experiments'],
];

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

function externalAnchor(url) {
  const node = element('a');
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

function external({ label, url }, text = label) {
  const node = externalAnchor(url);
  node.textContent = text;
  appendArrow(node, '↗');
  return node;
}

function socialLink({ label, url }) {
  const node = externalAnchor(url);
  node.className = 'scene-social';
  node.title = label;
  node.setAttribute('aria-label', label);
  node.style.setProperty('--icon', `url("/icons/${label.toLowerCase()}.svg")`);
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
    const metadata = details.metadata ?? details.modal?.metadata ?? {};
    const li = element('li');
    const entry = link(item.target);
    if (item.target === currentId) entry.setAttribute('aria-current', 'page');
    const title = details.tileTitle ?? details.title;
    const caption = element('span', '', 'scene-index__caption');
    const years = (metadata.years ?? []).map(year => year.label ?? year);
    const period = years.length > 1 ? years[0] + '–' + years.at(-1) : years[0];
    const role = details.placeholder ? details.modal?.introHeading
      : metadata.role ?? details.tags?.slice(0, 2).map(tag => tag.label ?? tag).join(' · ');
    caption.append(element('strong', title));
    const subtitle = details.placeholder ? role : [period, role].filter(Boolean).join(' · ');
    if (subtitle) caption.append(element('small', subtitle));
    if (details.placeholder) {
      entry.append(element('span', period, 'scene-index__mark'));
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

export function createSceneTools(pages, { navigate, onView }) {
  const root = document.querySelector('#portfolio');
  const find = id => pages.find(page => page.id === id);
  const about = find('about').overlay;
  const resume = about.sections.find(s => s.type === 'link' && s.url.endsWith('.pdf'));
  const profiles = ['Instagram', 'LinkedIn']
    .map(label => about.sections.find(s => s.type === 'link' && s.label === label))
    .filter(Boolean);
  function appendContacts(nav) {
    if (resume) nav.append(external(resume, 'Résumé'));
    nav.append(...profiles.map(socialLink));
  }
  const intro = find('home').blocks.find(block => block.id === 'home-intro').content.text;
  let gallery;
  let current;
  let fallback = false;

  const tools = element('div', '', 'scene-tools');
  tools.innerHTML = `
    <nav aria-label="Contact" class="scene-contacts"></nav>
    <div class="scene-controls">
      <button type="button" data-view="reset" title="Reset view" aria-label="Reset view" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7"/>
        </svg>
        <span>Reset</span>
      </button>
      <button type="button" data-view="top">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="var(--yellow)" d="M2 7 12 2 22 7 12 12Z"/>
          <path d="M2 7v10l10 5 10-5V7M12 12v10"/>
        </svg>
        <span>Flat view</span>
      </button>
      <button type="button" aria-haspopup="dialog" aria-controls="scene-index">
        <svg viewBox="0 0 22 22" aria-hidden="true">
          <path stroke-width="3" d="M1 5h3M1 11h3M1 17h3"/>
          <path d="M7 5h14M7 11h14M7 17h14"/>
        </svg>
        Catalogue
      </button>
    </div>`;
  const contacts = tools.querySelector('nav');
  appendContacts(contacts);
  const [reset, top, open] = tools.querySelectorAll('button');
  const hint = element('span', 'Drag to rotate', 'scene-hint');
  const status = element('h1', '', 'scene-status');
  status.setAttribute('aria-live', 'polite');
  const dialog = element('dialog', '', 'scene-index');
  dialog.id = 'scene-index';
  dialog.setAttribute('aria-labelledby', 'scene-index-title');
  const sheet = element('div', '', 'scene-index__sheet');
  const header = element('header');
  const title = element('h2', 'Catalogue');
  title.id = 'scene-index-title';
  const close = element('button', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close catalogue');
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
  for (const [id, label] of sections) {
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
  root.append(status, tools, hint, dialog);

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
    else navigate(page, tag, origin, control.hasAttribute('data-back'));
  });
  window.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (!gallery || dialog.open || root.inert || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('[data-modal-overlay]:not([hidden]), .cricket-details:not([hidden])')) return;
    event.preventDefault();
    navigate(event.key === 'ArrowLeft' ? gallery.previousPageId : gallery.nextPageId);
  });

  function openIndex(category = gallery?.categoryId ?? 'projects') {
    showCategory(category);
    if (fallback) return;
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
    const label = page.id === 'about' ? 'About' : page.projectDetails?.title ?? page.title ?? 'Explore by tags';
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
      previous.setAttribute('aria-keyshortcuts', 'ArrowLeft');
      next.setAttribute('aria-keyshortcuts', 'ArrowRight');
      actions.append(previous, next);
      if (backTarget?.startsWith('tag:')) actions.append(link(backTarget, '← Tag results'));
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
      showCategory(gallery?.categoryId ?? 'projects');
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
    close.remove();
    const panel = element('section', '', 'scene-index scene-index--fallback');
    panel.setAttribute('aria-labelledby', title.id);
    panel.append(sheet);
    dialog.replaceWith(panel);
    render(current, backTarget);
  }

  function setReading(reading) {
    top.querySelector('span').textContent = reading ? '3D view' : 'Flat view';
    top.classList.toggle('is-flat', reading);
    hint.hidden = reading;
    reset.hidden = true;
  }

  function setMoved(moved) {
    if (reset.hidden === moved) reset.hidden = !moved;
    if (moved && !hint.hidden) hint.hidden = true;
  }

  const clearance = () => Math.max(
    contacts.getBoundingClientRect().bottom,
    window.innerHeight - open.getBoundingClientRect().top,
  ) + 10;
  return { render, setTitle, setReading, showFallback, clearance, openIndex, setMoved };
}
