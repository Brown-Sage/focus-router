export interface ThemeDef {
  id: string;
  name: string;
  preview: [string, string, string];
}

export const DEFAULT_THEME = 'midnight';

export const THEMES: ThemeDef[] = [
  {
    id: 'midnight',
    name: 'Midnight Violet',
    preview: ['#0e0c16', '#7c6cf0', '#34d2ae'],
  },
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    preview: ['#08131f', '#3ddc97', '#38bdf8'],
  },
  {
    id: 'neon',
    name: 'Neon Circuit',
    preview: ['#070713', '#ff2ea6', '#22e5ff'],
  },
  {
    id: 'ember',
    name: 'Ember Sunset',
    preview: ['#170c09', '#fb923c', '#f472b6'],
  },
  {
    id: 'nord',
    name: 'Nord Frost',
    preview: ['#2e3440', '#88c0d0', '#a3be8c'],
  },
  {
    id: 'rosepine',
    name: 'Rosé Pine',
    preview: ['#191724', '#c4a7e7', '#9ccfd8'],
  },
  {
    id: 'everforest',
    name: 'Everforest Dusk',
    preview: ['#22262b', '#a7c080', '#dbbc7f'],
  },
  {
    id: 'daylight',
    name: 'Daybreak',
    preview: ['#f3f0fa', '#6c5ce7', '#14b8a6'],
  },
];

export function isThemeId(id: unknown): id is string {
  return typeof id === 'string' && THEMES.some((t) => t.id === id);
}
