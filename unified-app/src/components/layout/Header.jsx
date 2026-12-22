import React from 'react';
import { Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { readGitHubSyncSettings, GITHUB_SYNC_EVENT } from '../../data/githubProgressSync.js';

import { PRIMARY_ROUTES, isRouteActive } from './primaryRoutes.js';

function RailMark({ open }) {
  return (
    <svg className="ua-rail-mark" viewBox="0 0 20 20" aria-hidden="true">
      {open && <rect className="ua-rail-fill" x="2.5" y="3.5" width="5.5" height="13" />}
      <rect x="2.5" y="3.5" width="15" height="13" />
      <line x1="8" y1="3.5" x2="8" y2="16.5" />
    </svg>
  );
}

export default function Header({
  onSidebarControlClick,
  onOpenCommandPalette,
  progress,
  compact,
  sidebarOpen,
  sidebarCollapsed,
}) {
  const location = useLocation();
  const progressPercent = progress.total > 0 ? (progress.visited / progress.total) * 100 : 0;
  const railOpen = sidebarOpen && (compact || !sidebarCollapsed);
  const [settings, setSettings] = React.useState(() => readGitHubSyncSettings());

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleUpdate = () => setSettings(readGitHubSyncSettings());
    window.addEventListener(GITHUB_SYNC_EVENT, handleUpdate);
    return () => window.removeEventListener(GITHUB_SYNC_EVENT, handleUpdate);
  }, []);

  const syncActive = Boolean(settings.storageUrl && settings.enabled);
  const headerClassName = [
    'ua-header',
    sidebarCollapsed ? 'sidebar-collapsed' : '',
    sidebarOpen ? '' : 'sidebar-closed',
  ].filter(Boolean).join(' ');

  return (
    <header className={headerClassName}>
      <div className="ua-header-left">
        <button
          type="button"
          className="ua-icon-btn"
          onClick={onSidebarControlClick}
          aria-label={compact ? 'Toggle menu' : 'Toggle sidebar'}
          aria-expanded={railOpen}
        >
          <RailMark open={railOpen} />
        </button>
        <Link to="/" className="ua-header-brand">Machine Learning Visualized</Link>

        <nav className="ua-top-nav" aria-label="Primary">
          {PRIMARY_ROUTES.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`ua-top-nav-item ${isRouteActive(location.pathname, item.to) ? 'active' : ''}`}
            >
              {item.label}
              {item.to === '/settings' && syncActive && (
                <span className="ua-sync-dot" title="GitHub progress sync active" aria-label="Sync active" />
              )}
            </Link>
          ))}
        </nav>
      </div>

      <div className="ua-header-right">
        <div className="ua-progress-pill" aria-label={`${progress.visited} of ${progress.total} lessons visited`}>
          <span>{progress.visited}/{progress.total}</span>
          <i aria-hidden="true"><b style={{ width: `${progressPercent}%` }} /></i>
        </div>
        <button type="button" className="ua-top-search" onClick={onOpenCommandPalette} aria-label="Search">
          <Search size={16} aria-hidden="true" />
          <span>Search</span>
          <kbd>⌘K</kbd>
        </button>
        <a
          className="ua-source-link"
          href="https://github.com/danielsobrado/Machine-Learning-Visualized"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
      </div>
    </header>
  );
}
