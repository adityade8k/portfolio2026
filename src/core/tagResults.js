import { isWorkCategory } from './projectNavigation.js';
import { getProjectTags, normalizeTag } from './projectTags.js';
import { createTagsPage } from './tagDirectory.js';

// A tag can span all three categories. Leave sorting and pagination to the
// shared catalogue so its 3D board and the popup always agree.
export function createTagProjectPage(pagesData, tag, backTarget = 'tags') {
  const { pages } = pagesData;
  const byId = new Map(pages.map(page => [page.id, page]));
  const directory = byId.get('tags') ?? createTagsPage(pagesData);
  const id = normalizeTag(tag);
  const entry = directory.tags.find(item => item.id === id);
  const matches = new Map();
  for (const category of pages.filter(page => isWorkCategory(page.id))) {
    for (const item of category.projectItems) {
      const details = byId.get(item.target)?.projectDetails;
      const tags = details ? getProjectTags(details) : item.tags ?? [];
      if (tags.some(value => normalizeTag(value) === id)) matches.set(item.target, item);
    }
  }
  return {
    id: 'tag:' + id, template: 'projectList', backTarget,
    title: entry?.label ?? tag, tagKind: entry?.kind ?? 'topic',
    projectItems: [...matches.values()],
  };
}
