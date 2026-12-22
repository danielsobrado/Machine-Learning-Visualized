export const PRIMARY_ROUTES = [
  { label: 'Overview', to: '/' },
  { label: 'Code Labs', to: '/labs' },
  { label: 'Glossary', to: '/glossary' },
  { label: 'Settings', to: '/settings' },
];

export function isRouteActive(pathname, target) {
  if (target === '/') return pathname === '/';
  return pathname === target || pathname.startsWith(`${target}/`);
}
