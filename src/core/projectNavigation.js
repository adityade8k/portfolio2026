const categoryIds = ['projects', 'experiments', 'teaching'];

export function isWorkCategory(id) {
  return categoryIds.includes(id);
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
  return getNewestProjectItems(category, pages)[0]?.target ?? 'home';
}

// The index leads with documented projects before image-only entries and
// placeholders. Stable sorting keeps the gallery's year order within each set.
export function getWorkIndexItems(category, pages) {
  const rank = new Map(pages.map(({ id, projectDetails }) => {
    const sections = projectDetails?.modal?.sections;
    const poster = sections?.length === 1 && sections[0].type === 'image';
    return [id, projectDetails?.placeholder ? 2 : poster ? 1 : 0];
  }));
  return getNewestProjectItems(category, pages)
    .sort((a, b) => rank.get(a.target) - rank.get(b.target));
}

export function getProjectNavigation(pages, pageId) {
  const category = pages.find(
    (page) => isWorkCategory(page.id) && page.projectItems?.some((item) => item.target === pageId),
  );
  if (!category) return null;

  const items = getNewestProjectItems(category, pages);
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
