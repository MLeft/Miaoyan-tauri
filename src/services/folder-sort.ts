import type { Project } from '../types';

export type FolderSortMode = 'name' | 'modified';

function compareName(left: Project, right: Project): number {
  return left.name.toLowerCase().localeCompare(right.name.toLowerCase());
}

function folderTime(project: Project): number {
  const parsed = project.modified_at ? Date.parse(project.modified_at) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortLevel(projects: Project[], mode: FolderSortMode): Project[] {
  return [...projects]
    .sort((left, right) => {
      const byName = compareName(left, right);
      if (mode === 'name') return byName;
      return folderTime(right) - folderTime(left) || byName;
    })
    .map(project => ({ ...project, children: sortLevel(project.children, mode) }));
}

export function sortProjectTree(projects: Project[], mode: FolderSortMode): Project[] {
  return sortLevel(projects, mode);
}
