import { timeline, tracks } from '../data/timeline.js';
import { externalAnchor, socialLink } from './externalLinks.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Stretch the line segments to the height of the label. The square markers
// stay centered and keep their size even when the text wraps.
function timelineBranch({ branches, kinds }) {
  const graph = element('span', 'timeline__branch');
  graph.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${tracks.length * 40} 100`);
  svg.setAttribute('preserveAspectRatio', 'none');
  graph.appendChild(svg);
  const x = lane => lane * 40 + 20;
  // Draw a shared outline behind the colors. At a junction the straight
  // path owns the segment from the bend to the edge of the row.
  const turns = [];
  const straight = [];
  for (const [side, bend, edge] of [['above', 16, 0], ['below', 84, 101]]) {
    for (const branch of branches) {
      const { lane, kind } = branch;
      const to = branch[side];
      if (to == null) continue;
      const start = `M${x(lane)} ${side === 'above' ? 51 : 50}`;
      if (to === lane) {
        straight.push({ kind, d: start + `V${edge}` });
      } else {
        const joins = branches.some(b => b.lane === to && b[side] === to);
        const d = start + `V${bend}H${x(to)}` + (joins ? '' : `V${edge}`);
        turns.push({ kind, d });
      }
    }
  }
  const segments = [...turns, ...straight];
  const outline = document.createElementNS(svg.namespaceURI, 'path');
  outline.classList.add('timeline__outline');
  outline.setAttribute('d', segments.map(segment => segment.d).join(' '));
  svg.appendChild(outline);
  for (const { kind, d } of segments) {
    const line = document.createElementNS(svg.namespaceURI, 'path');
    line.classList.add('timeline__line');
    line.setAttribute('d', d);
    line.dataset.kind = kind;
    svg.appendChild(line);
  }
  const { lane, kind } = branches.find(branch => branch.marker);
  const node = element('span', 'timeline__node');
  node.style.left = (lane + 0.5) * 100 / tracks.length + '%';
  node.dataset.kind = kind;
  if (kinds[1]) {
    const secondary = element('span', 'timeline__secondary');
    secondary.dataset.kind = kinds[1];
    node.appendChild(secondary);
  }
  graph.appendChild(node);
  return graph;
}

function timelineOverlap(roles) {
  const activity = { work: 'working', teaching: 'teaching', study: 'studying' };
  const note = element('span', 'timeline__alongside', 'While ');
  for (const [i, { organization, kind, through }] of roles.entries()) {
    if (i) note.append(' and ');
    note.append(activity[kind] + ' at ', element('b', '', organization));
    if (through) note.append(' ', element('span', 'timeline__through', 'through ' + through));
  }
  return note;
}

// Keep the archived content as the source of truth; only change its composition.
export function composeProjectDetails(sections = []) {
  const introduction = [];
  const chapters = [];
  let current = introduction;
  let hero = null;
  for (const section of sections) {
    if (section.type === 'heading') {
      const chapter = { title: section.content, sections: [] };
      chapters.push(chapter);
      current = chapter.sections;
    } else if (!hero && current === introduction && section.type === 'image') {
      hero = section;
    } else {
      current.push(section);
    }
  }
  return { hero, introduction, chapters };
}

// Retain the original export for existing integrations.
export const composeCricketDetails = composeProjectDetails;

// Use only media identified by the author. Reconstructed demos aren't the broadcast.
export function getCoverAction(sections = []) {
  return sections.find(section => section.type === 'video' &&
    section.caption?.startsWith('Original broadcast excerpt') && section.src)
    ?? sections.find(section => section.type === 'link' &&
      section.label === 'Watch the final demonstration' && section.url);
}

export class ProjectDetails {
  constructor() {
    this.root = element('div', 'cricket-details');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'cricket-details-title');
    this.root.tabIndex = -1;
    document.body.appendChild(this.root);
    this.closeTimer = null;
    const closeOutside = event => {
      if (!this.sectionMenu || this.sectionMenu.hidden ||
          this.sectionMenu.contains(event.target) || this.sectionToggle.contains(event.target)) return;
      this.setSectionsOpen(false);
    };
    this.root.addEventListener('pointerdown', closeOutside);
    this.root.addEventListener('focusin', closeOutside);
    window.addEventListener('keydown', (event) => {
      if (this.root.hidden) return;
      if (event.key === 'Escape') {
        if (document.fullscreenElement) return;
        event.preventDefault();
        if (this.sectionMenu && !this.sectionMenu.hidden) {
          this.setSectionsOpen(false);
          this.sectionToggle.focus({ preventScroll: true });
          return;
        }
        this.dismiss();
      } else if (event.key === 'Tab') {
        this.keepFocus(event);
      }
    }, true);
    window.addEventListener('hashchange', () => {
      if (this.routeManaged) return;
      this.afterClose = null;
      this.close(true);
    });
  }

  open(data, origin, { onTag, onDismiss, routeManaged = false, toolbarTitle = data.title } = {}) {
    clearTimeout(this.closeTimer);
    this.afterClose = null;
    this.onTag = onTag;
    this.onDismiss = onDismiss;
    this.routeManaged = routeManaged;
    this.root.dataset.kind = data.kind ?? 'project';
    if (this.root.hidden) {
      this.previousFocus = document.activeElement;
      this.scene = document.querySelector('#portfolio');
      this.sceneWasInert = this.scene?.inert;
      this.sceneAriaHidden = this.scene?.getAttribute('aria-hidden');
      if (this.scene) {
        this.scene.inert = true;
        this.scene.setAttribute('aria-hidden', 'true');
      }
    }
    this.root.querySelectorAll('video').forEach((video) => video.pause());
    this.root.replaceChildren();
    const x = Math.min(window.innerWidth, Math.max(0, origin?.x ?? window.innerWidth / 2));
    const y = Math.min(window.innerHeight, Math.max(0, origin?.y ?? window.innerHeight / 2));
    this.root.style.setProperty('--reveal-x', `${x}px`);
    this.root.style.setProperty('--reveal-y', `${y}px`);

    const foundation = element('div', 'cricket-details__foundation');
    foundation.setAttribute('aria-hidden', 'true');
    this.root.appendChild(foundation);
    this.scroll = element('div', 'cricket-details__scroll');
    this.root.appendChild(this.scroll);
    const { hero, introduction, chapters } = composeProjectDetails(data.sections);
    this.scroll.appendChild(this.createToolbar(data, chapters, toolbarTitle));

    const article = element('article', 'cricket-details__article');
    article.appendChild(this.createCover(data, hero));
    const leadingCopy = [];
    const overview = [...introduction];
    while (overview[0]?.type === 'text') leadingCopy.push(overview.shift());
    if (leadingCopy.length) {
      const intro = element('section', 'cricket-introduction');
      const introLabel = this.panel('cricket-introduction__label', 'expand');
      introLabel.append(element('p', 'cricket-eyebrow', data.introLabel ?? 'THE PROJECT'));
      if (data.introHeading) introLabel.append(element('h3', '', data.introHeading));
      const introCopy = this.panel('cricket-introduction__copy', 'right');
      leadingCopy.forEach((section) => introCopy.appendChild(this.createContent(section)));
      intro.append(introLabel, introCopy);
      article.appendChild(intro);
    }
    if (overview.length) article.appendChild(this.createChapter({ sections: overview }, -1));
    if (data.kind === 'about') article.appendChild(this.createTimeline());
    chapters.forEach((chapter, index) => article.appendChild(this.createChapter(chapter, index)));

    const footer = this.panel('cricket-details__footer', 'left');
    const returnButton = element('button', 'cricket-return', data.returnLabel ?? 'BACK TO PROJECT');
    returnButton.type = 'button';
    const returnArrow = element('span', '', '←');
    returnArrow.setAttribute('aria-hidden', 'true');
    returnButton.append(returnArrow);
    returnButton.addEventListener('click', () => this.dismiss());
    footer.appendChild(returnButton);
    article.appendChild(footer);
    this.scroll.appendChild(article);

    this.root.hidden = false;
    this.root.dataset.state = 'open';
    this.scroll.scrollTop = 0;
    this.root.focus({ preventScroll: true });
  }

  createToolbar(data, chapters, toolbarTitle) {
    const toolbar = element('header', 'cricket-toolbar');
    const label = this.panel('cricket-toolbar__label', 'left');
    label.append(element('span', '', data.eyebrow ?? 'PROJECT'));
    label.append(element('span', 'cricket-toolbar__name', toolbarTitle));
    this.sectionToggle = null;
    this.sectionMenu = null;
    toolbar.appendChild(label);
    if (data.kind !== 'about' && chapters.length > 1) {
      this.sectionToggle = element('button', 'cricket-panel cricket-toolbar__sections', 'Sections');
      this.sectionToggle.type = 'button';
      this.sectionToggle.dataset.enter = 'expand';
      this.sectionMenu = element('nav', 'cricket-sections');
      this.sectionMenu.id = 'cricket-sections';
      this.sectionMenu.setAttribute('aria-label', 'Project sections');
      this.sectionToggle.setAttribute('aria-controls', this.sectionMenu.id);
      this.setSectionsOpen(false);
      this.sectionToggle.addEventListener('click', () => this.setSectionsOpen(this.sectionMenu.hidden));
      const entries = [{ title: 'Overview', sections: [] }, ...chapters];
      entries.forEach(({ title, sections }, i) => {
        const button = element('button');
        button.type = 'button';
        const number = element('span', 'cricket-eyebrow', i ? String(i).padStart(2, '0') : '↑');
        number.setAttribute('aria-hidden', 'true');
        button.append(number, element('span', '', title));
        if (sections.some(item => item.type === 'video')) {
          const indicator = element('span', 'cricket-sections__video', '▶');
          indicator.setAttribute('aria-hidden', 'true');
          button.append(indicator);
          button.setAttribute('aria-label', title + ' (includes video)');
        }
        button.addEventListener('click', () => {
          this.setSectionsOpen(false);
          this.jumpTo(i ? '#cricket-chapter-' + i : '#cricket-details-title');
        });
        this.sectionMenu.appendChild(button);
      });
      toolbar.append(this.sectionToggle, this.sectionMenu);
    } else {
      const accent = this.panel('cricket-toolbar__accent', 'expand');
      accent.setAttribute('aria-hidden', 'true');
      toolbar.appendChild(accent);
    }
    this.closeButton = element('button', 'cricket-panel cricket-close');
    this.closeButton.dataset.enter = 'right';
    this.closeButton.type = 'button';
    this.closeButton.setAttribute('aria-label', data.closeLabel ?? 'Close project details');
    const cross = element('span', 'cricket-close__cross');
    cross.setAttribute('aria-hidden', 'true');
    this.closeButton.appendChild(cross);
    this.closeButton.addEventListener('click', () => this.dismiss());
    toolbar.appendChild(this.closeButton);
    return toolbar;
  }

  setSectionsOpen(open) {
    this.sectionMenu.hidden = !open;
    this.sectionToggle.setAttribute('aria-expanded', String(open));
    if (open) this.sectionMenu.scrollTop = 0;
  }

  jumpTo(selector) {
    const target = this.scroll.querySelector(selector);
    if (!target) return;
    const container = target.closest('.cricket-chapter__heading, .cricket-cover') ?? target;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    container.scrollIntoView({ behavior, block: 'start' });
    if (!target.matches('video, a')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }

  createCover(data, hero) {
    const cover = element('div', 'cricket-cover');
    const titlePanel = this.panel('cricket-cover__title', 'left');
    titlePanel.style.setProperty('--enter-delay', '45ms');
    const title = element('h2', '', data.title);
    title.id = 'cricket-details-title';
    titlePanel.appendChild(title);
    const action = getCoverAction(data.sections);
    if (data.kind === 'about') {
      const nav = element('nav', 'about-links');
      nav.setAttribute('aria-label', 'Résumé and profiles');
      const resume = externalAnchor(data.resume.url);
      resume.className = 'about-links__resume';
      resume.setAttribute('aria-label', data.resume.label);
      const arrow = element('span', 'scene-arrow', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      resume.append(
        element('span', 'about-links__full', data.resume.label),
        element('span', 'about-links__short', 'Résumé'),
        arrow,
      );
      nav.append(resume, ...data.profiles.map(socialLink));
      titlePanel.append(nav);
    } else if (action) {
      const watch = action.type === 'video' ? element('button', '', 'Watch broadcast') : this.createContent(action);
      if (action.type === 'video') {
        watch.type = 'button';
        watch.append(element('span', '', '↓'));
        watch.addEventListener('click', () => this.jumpTo(`video[src="${CSS.escape(action.src)}"]`));
      }
      watch.className = 'cricket-cover__watch';
      titlePanel.append(watch);
    }
    const accent = this.panel('cricket-cover__accent', 'expand');
    accent.style.setProperty('--enter-delay', '100ms');
    accent.setAttribute('aria-hidden', 'true');
    cover.append(titlePanel, accent);
    cover.classList.toggle('cricket-cover--without-media', !hero);
    const context = this.createMetadata(data);
    cover.classList.toggle('cricket-cover--without-context', !context);
    if (context) cover.appendChild(context);
    if (hero) {
      const media = this.panel('cricket-cover__media', 'right');
      media.style.setProperty('--enter-delay', '70ms');
      media.appendChild(this.createImage(hero, true));
      cover.appendChild(media);
    }
    return cover;
  }

  createMetadata(data) {
    const metadata = data.metadata ?? {};
    const hasStructuredMetadata = data.metadata != null;
    const years = metadata.years ?? [];
    const organizations = metadata.organizations ?? [];
    if (!years.length && !organizations.length && !metadata.role && !metadata.status && (hasStructuredMetadata || !data.context)) return null;
    const context = this.panel('cricket-cover__context', 'left');
    context.style.setProperty('--enter-delay', '90ms');
    if (metadata.role) context.appendChild(element('p', 'cricket-cover__role', metadata.role));
    if (metadata.status) context.appendChild(element('p', 'cricket-eyebrow', metadata.status));
    const groups = element('div', 'cricket-metadata');
    for (const [label, tags] of [['Year', years], ['Organization', organizations]]) {
      if (!tags.length) continue;
      const group = element('div', 'cricket-metadata__group');
      group.appendChild(element('span', 'cricket-metadata__label', label));
      const values = element('div', 'cricket-metadata__values');
      for (const value of tags) {
        const tag = typeof value === 'object' ? value : { id: String(value), label: String(value) };
        const button = element(this.onTag ? 'button' : 'span', 'cricket-tag', tag.label ?? tag.id);
        if (this.onTag) {
          button.type = 'button';
          button.setAttribute('aria-label', `View projects tagged ${tag.label ?? tag.id}`);
          button.addEventListener('click', () => {
            const onTag = this.onTag;
            this.close(false, () => onTag(tag.id ?? tag.label));
          });
        }
        values.appendChild(button);
      }
      group.appendChild(values);
      groups.appendChild(group);
    }
    if (groups.childElementCount) context.appendChild(groups);
    // Legacy context is used only when structured metadata is unavailable.
    if (!hasStructuredMetadata && data.context) {
      context.appendChild(element('p', '', data.context));
    }
    return context;
  }

  createTimeline() {
    const section = element('section', 'timeline');
    const heading = this.panel('timeline__heading', 'left');
    const title = element('h3', '', 'Experience');
    title.id = 'timeline-title';
    section.setAttribute('aria-labelledby', title.id);
    heading.appendChild(title);

    const panel = this.panel('timeline__entries', 'right');
    const list = element('ol', 'timeline__list');
    for (const entry of timeline) {
      const item = element('li');
      const link = element('a', 'timeline__entry');
      link.href = `#/${encodeURIComponent(`tag:${entry.tag}`)}`;
      link.addEventListener('click', (event) => {
        if (!this.onTag || event.defaultPrevented || event.button !== 0 ||
            event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        this.onTag(entry.tag);
      });
      const date = element('span', 'timeline__date', entry.dates);
      const kinds = element('span', 'timeline__kinds');
      for (const kind of entry.kinds) {
        const label = element('span', 'timeline__kind', kind);
        label.dataset.kind = kind;
        kinds.appendChild(label);
      }
      date.appendChild(kinds);
      const detail = element('span', 'timeline__detail');
      detail.append(element('strong', '', entry.organization), element('span', '', entry.role));
      let label = `${entry.organization}, ${entry.role}, ${entry.dates} (${entry.kinds.join(' and ')}).`;
      if (entry.alongside.length) {
        const overlap = timelineOverlap(entry.alongside);
        detail.appendChild(overlap);
        label += ` ${overlap.textContent}.`;
      }
      link.setAttribute('aria-label', label + ' View related work');
      const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      arrow.classList.add('timeline__arrow');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.setAttribute('viewBox', '0 0 24 24');
      const path = document.createElementNS(arrow.namespaceURI, 'path');
      path.setAttribute('d', 'M2 12h19m-8-8 8 8-8 8');
      arrow.appendChild(path);
      link.append(timelineBranch(entry), date, detail, arrow);
      item.appendChild(link);
      list.appendChild(item);
    }
    panel.appendChild(list);
    section.append(heading, panel);
    return section;
  }

  createChapter(chapter, index) {
    const section = element('section', `cricket-chapter cricket-chapter--${index + 1}`);
    if (chapter.title) {
      const heading = this.panel('cricket-chapter__heading', index % 2 ? 'right' : 'left');
      const chapterTitle = element('h3', '', chapter.title);
      chapterTitle.id = `cricket-chapter-${index + 1}`;
      section.setAttribute('aria-labelledby', chapterTitle.id);
      heading.append(element('span', 'cricket-eyebrow', String(index + 1).padStart(2, '0')), chapterTitle);
      section.appendChild(heading);
    }
    let copy = [];
    const appendRow = (media = null) => {
      if (!copy.length && !media) return;
      const kind = copy.length ? (media ? 'paired' : 'text') : 'media';
      const row = element('div', `cricket-story-row cricket-story-row--${kind}`);
      if (copy.length) {
        const textPanel = this.panel('cricket-chapter__copy', 'left');
        copy.forEach((item) => textPanel.appendChild(this.createContent(item)));
        row.appendChild(textPanel);
      }
      if (media) {
        if (media.type === 'gallery') row.appendChild(this.createContent(media));
        else {
          const panel = this.panel('cricket-media', 'right');
          panel.appendChild(this.createContent(media));
          row.appendChild(panel);
        }
      }
      section.appendChild(row);
      copy = [];
    };
    for (const item of chapter.sections) {
      if (item.type === 'text') copy.push(item);
      else if (item.type === 'link') {
        appendRow();
        const panel = this.panel('cricket-link-panel', 'right');
        panel.appendChild(this.createContent(item));
        section.appendChild(panel);
      } else if (['image', 'video', 'gallery'].includes(item.type)) {
        if (item.type === 'gallery' && !item.images?.length) continue;
        if (item.fullWidth) appendRow();
        appendRow(item);
      }
    }
    appendRow();
    return section;
  }

  panel(className, enter) {
    const panel = element('div', `cricket-panel ${className}`);
    panel.dataset.enter = enter;
    return panel;
  }

  createContent(section) {
    if (section.type === 'image') return this.createImage(section);
    if (section.type === 'gallery') {
      if (section.compareLabel) return this.createComparison(section);
      const gallery = element('div', 'cricket-gallery');
      for (const image of section.images ?? []) {
        const panel = this.panel('cricket-media', 'right');
        if (image.placeholder && !image.src) {
          panel.classList.add('cricket-media--placeholder');
          panel.setAttribute('aria-hidden', 'true');
        } else {
          panel.appendChild(this.createImage(image));
        }
        gallery.appendChild(panel);
      }
      return gallery;
    }
    if (section.type === 'video') {
      const figure = element('figure', 'cricket-figure');
      const video = element('video');
      video.src = section.src;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'none';
      video.setAttribute('aria-label', section.caption ?? 'Project video');
      if (section.poster) video.poster = section.poster;
      figure.appendChild(video);
      if (section.caption) figure.appendChild(element('figcaption', '', section.caption));
      return figure;
    }
    if (section.type === 'link') {
      const link = externalAnchor(section.url);
      link.className = 'cricket-link';
      link.textContent = section.label ?? 'View project';
      const arrow = element('span', '', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      link.appendChild(arrow);
      return link;
    }
    return element('p', '', section.content);
  }

  createComparison({ compareLabel, images }) {
    const panel = this.panel('cricket-comparison', 'right');
    const controls = element('div', 'cricket-comparison__controls');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', compareLabel);
    const views = element('div', 'cricket-comparison__views');
    views.setAttribute('aria-live', 'polite');
    const figures = images.map(image => this.createImage(image));
    const buttons = images.map(({ label }, index) => {
      const button = element('button', '', label);
      button.type = 'button';
      button.addEventListener('click', () => select(index));
      return button;
    });
    function select(index) {
      buttons.forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === index));
        figures[i].setAttribute('aria-hidden', String(i !== index));
      });
    }
    select(0);
    controls.append(...buttons);
    views.append(...figures);
    panel.append(controls, views);
    return panel;
  }

  createImage(section, eager = false) {
    const figure = element('figure', 'cricket-figure');
    const image = element('img');
    image.alt = section.alt ?? section.caption ?? '';
    if (section.width > 0) image.width = section.width;
    if (section.height > 0) image.height = section.height;
    image.loading = eager ? 'eager' : 'lazy';
    image.decoding = 'async';
    if (section.mobileSrc) {
      const picture = element('picture');
      const source = element('source');
      source.media = '(max-width: 699px)';
      source.srcset = section.mobileSrc;
      picture.append(source, image);
      figure.appendChild(picture);
    } else {
      figure.appendChild(image);
    }
    image.src = section.src;
    if (section.caption) figure.appendChild(element('figcaption', '', section.caption));
    return figure;
  }

  dismiss() {
    this.close(false, this.onDismiss);
  }

  close(immediate = false, afterClose) {
    if (this.root.hidden) return;
    if (immediate) this.afterClose = null;
    if (afterClose) this.afterClose = afterClose;
    if (this.root.dataset.state === 'closing' && !immediate) return;
    clearTimeout(this.closeTimer);
    if (this.sectionMenu) this.setSectionsOpen(false);
    this.root.querySelectorAll('video').forEach((video) => video.pause());
    // A quick dismissal continues from the current entrance frame.
    this.root.querySelectorAll('.cricket-panel').forEach((panel) => {
      const current = getComputedStyle(panel);
      panel.style.setProperty('--close-transform', current.transform);
      panel.style.setProperty('--close-opacity', current.opacity);
      panel.style.setProperty('--close-clip', current.clipPath);
    });
    this.root.dataset.state = 'closing';
    const finish = () => {
      this.root.hidden = true;
      this.root.replaceChildren();
      this.sectionMenu = null;
      this.sectionToggle = null;
      if (this.scene) {
        this.scene.inert = this.sceneWasInert;
        if (this.sceneAriaHidden === null) this.scene.removeAttribute('aria-hidden');
        else this.scene.setAttribute('aria-hidden', this.sceneAriaHidden);
      }
      const target = this.previousFocus?.isConnected && this.previousFocus !== document.body
        ? this.previousFocus : this.scene;
      if (target) {
        const tabIndex = target.getAttribute('tabindex');
        if (tabIndex === null) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
        if (tabIndex === null) target.removeAttribute('tabindex');
      }
      const callback = this.afterClose;
      this.afterClose = null;
      callback?.();
    };
    if (immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else this.closeTimer = setTimeout(finish, 280);
  }

  keepFocus(event) {
    const focusable = [...this.root.querySelectorAll('button, a[href], video[controls]')];
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === this.root)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === this.root)) {
      event.preventDefault();
      first?.focus();
    }
  }
}

export const CricketDetails = ProjectDetails;
