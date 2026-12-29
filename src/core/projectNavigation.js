import { normalizeTag } from './projectTags.js';

export const workCategories = {
  projects: 'Projects',
  teaching: 'Teaching & Research',
  experiments: 'Experiments',
};

export function isWorkCategory(id) {
  return Object.hasOwn(workCategories, id);
}

export function isCataloguePage(id) {
  return isWorkCategory(id) || (typeof id === 'string' && id.startsWith('tag:'));
}

export function getPageIdFromHash(hash) {
  const segment = hash.replace(/^#\/?/, '').split('/')[0];
  let id;
  try {
    id = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (id === 'walkthrough3d') return 'architecturalVisualizationVr';
  if (!id.startsWith('tag:')) return id || null;
  const tag = normalizeTag(id.slice(4));
  return tag ? `tag:${tag}` : null;
}

function latestYear(value) {
  if (Array.isArray(value)) {
    return value.reduce((latest, entry) => Math.max(latest, latestYear(entry)), -Infinity);
  }
  if (value && typeof value === 'object') {
    return Math.max(latestYear(value.id), latestYear(value.label));
  }
  // Use explicit four-digit years, including both ends of a year range.
  // An undated or ongoing label alone does not imply the current year.
  const years = String(value ?? '').match(/(?<!\d)\d{4}(?!\d)/g);
  return years ? Math.max(...years.map(Number)) : -Infinity;
}

export function getNewestProjectItems(page, pages = []) {
  const detailsById = new Map(pages.map((detailPage) => [detailPage.id, detailPage.projectDetails]));
  // Keep the existing reverse-authored order as the tie-breaker.
  return [...(page?.projectItems ?? [])].reverse()
    .map((item, order) => {
      const details = detailsById.get(item.target);
      const years = details?.metadata?.years ?? details?.modal?.metadata?.years
        ?? item.metadata?.years ?? item.years ?? item.year;
      return { item, order, year: latestYear(years) };
    })
    .sort((a, b) => a.year === b.year ? a.order - b.order : b.year - a.year)
    .map(({ item }) => item);
}

export function resolveCategoryPageId(pages, pageId) {
  if (!isWorkCategory(pageId)) return pageId;

  const category = pages.find((page) => page.id === pageId);
  return getWorkIndexItems(category, pages)[0]?.target ?? 'home';
}

// The catalogue and gallery share one order. The default is documented work
// first, then posters and placeholders, newest first within each group.
export function getWorkIndexItems(category, pages) {
  if (category?.projectOrder === 'authored') return [...(category.projectItems ?? [])];

  const rank = new Map(pages.map(({ id, projectDetails }) => {
    const sections = projectDetails?.modal?.sections;
    const poster = sections?.length === 1 && sections[0].type === 'image';
    return [id, projectDetails?.placeholder ? 2 : poster ? 1 : 0];
  }));
  return getNewestProjectItems(category, pages)
    .sort((a, b) => rank.get(a.target) - rank.get(b.target));
}

function captionText(value) {
  return String(value?.label ?? value ?? '').replace(/\s+/g, ' ').trim();
}

export function getWorkCaption(details = {}) {
  const metadata = details.metadata ?? details.modal?.metadata ?? {};
  const title = captionText(details.tileTitle ?? details.title);
  const years = (metadata.years ?? []).map(captionText).filter(Boolean);
  const period = years.length > 1 ? years[0] + '–' + years.at(-1) : years[0] ?? '';
  const tags = (details.tags ?? []).slice(0, 2).map(captionText).filter(Boolean).join(' · ');
  const heading = details.placeholder ? '' : captionText(details.modal?.introHeading);
  const role = captionText(details.tileSubtitle) || captionText(metadata.role) || tags || heading;
  return { title, period, role, subtitle: [period, role].filter(Boolean).join(' · ') };
}

export function getProjectNavigation(pages, pageId) {
  const category = pages.find(
    (page) => isWorkCategory(page.id) && page.projectItems?.some((item) => item.target === pageId),
  );
  if (!category) return null;

  const items = getWorkIndexItems(category, pages);
  const index = items.findIndex((item) => item.target === pageId);
  return {
    categoryId: category.id,
    index,
    count: items.length,
    pageIds: items.map((item) => item.target),
    previousPageId: items[(index - 1 + items.length) % items.length].target,
    nextPageId: items[(index + 1) % items.length].target,
  };
}
