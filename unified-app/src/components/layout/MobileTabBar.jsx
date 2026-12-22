import React from 'react';
import { BookOpen, Code2, LayoutGrid, ListTree, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { PRIMARY_ROUTES, isRouteActive } from './primaryRoutes.js';

const ROUTE_ICONS = { '/': LayoutGrid, '/labs': Code2, '/glossary': BookOpen, '/settings': Settings };

export default function MobileTabBar({ topicsOpen, onToggleTopics }) {
  const { pathname } = useLocation();
  const topicsActive = topicsOpen || pathname.startsWith('/animation/');

  return (
    <nav className="ua-tab-bar" aria-label="Main sections">
      {PRIMARY_ROUTES.map(({ label, to }) => {
        const Icon = ROUTE_ICONS[to];
        const active = !topicsOpen && isRouteActive(pathname, to);
        return (
          <Link key={to} to={to} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            {label}
          </Link>
        );
      })}
      <button
        type="button"
        className={topicsActive ? 'active' : ''}
        onClick={onToggleTopics}
        aria-expanded={topicsOpen}
      >
        <ListTree size={20} aria-hidden="true" />
        Topics
      </button>
    </nav>
  );
}
