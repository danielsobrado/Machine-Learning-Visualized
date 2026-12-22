import React from 'react';
import { ChevronDown, LayoutGrid, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { categories } from '../../data/animations';
import { formatLessonCatalogNumber } from '../../data/lessonCatalogNumbers';

function ContourMark() {
  return (
    <svg viewBox="0 0 32 32">
      <path d="M4 17C4 8 11 3 18 4s11 7 10 14-7 11-14 10S4 24 4 17Z" />
      <path d="M9 17c0-6 5-9 9-8s7 5 6 9-5 6-9 6-6-3-6-7Z" />
      <circle cx="18" cy="17" r="3" />
    </svg>
  );
}

function getActiveCategoryId(pathname) {
  const lessonId = pathname.match(/^\/animation\/([^/]+)/)?.[1];
  if (!lessonId) return null;

  return categories.find((category) => (
    category.items.some((item) => item.id === lessonId)
  ))?.id || null;
}

export default function Sidebar({ isOpen, isCollapsed, onClose, onOpenCommandPalette }) {
  const location = useLocation();
  const activeCategoryId = getActiveCategoryId(location.pathname);
  const [expandedCategoryId, setExpandedCategoryId] = React.useState(activeCategoryId);

  React.useEffect(() => {
    if (activeCategoryId) setExpandedCategoryId(activeCategoryId);
  }, [activeCategoryId]);

  const isActive = (path) => (
    location.pathname === path
    || (path.startsWith('/animation/') && location.pathname.startsWith(`${path}/`))
  );

  const toggleCategory = (categoryId) => {
    if (isCollapsed) return;
    setExpandedCategoryId((current) => current === categoryId ? null : categoryId);
  };

  return (
    <>
      {isOpen && <div className="ua-sidebar-overlay" onClick={onClose} />}
      <aside className={`ua-sidebar ${isCollapsed ? 'collapsed' : ''} ${isOpen ? '' : 'closed'}`}>
        <div className="ua-sidebar-brand-row">
          <Link to="/" className="ua-sidebar-brand" aria-label="Machine Learning Visualized home">
            <span className="ua-sidebar-brand-mark" aria-hidden="true"><ContourMark /></span>
            <span className="ua-sidebar-brand-copy">
              <strong>Machine Learning</strong>
              <span>Visualized</span>
            </span>
          </Link>
        </div>

        <nav className="ua-sidebar-nav">
          {!isCollapsed && (
            <button type="button" className="ua-sidebar-search" onClick={onOpenCommandPalette}>
              <Search size={15} aria-hidden="true" />
              <span>Find a lesson or term</span>
              <kbd>⌘K</kbd>
            </button>
          )}

          <Link to="/" className={`ua-sidebar-home ${isActive('/') ? 'active' : ''}`}>
            <LayoutGrid size={16} aria-hidden="true" />
            <span className="label">Overview</span>
          </Link>

          <div className="ua-sidebar-nav-label ua-sidebar-topics-label">Topics</div>
          {categories.map((category, categoryIndex) => {
            const expanded = expandedCategoryId === category.id;
            return (
              <section key={category.id} className="ua-sidebar-section">
                <button
                  className="ua-sidebar-section-head"
                  onClick={() => toggleCategory(category.id)}
                  title={isCollapsed ? category.name : undefined}
                  aria-expanded={expanded}
                >
                  <span className="ua-sidebar-section-num">
                    {String(categoryIndex + 1).padStart(2, '0')}
                  </span>
                  <span className="ua-sidebar-section-name">{category.name}</span>
                  <ChevronDown className="ua-sidebar-section-chevron" size={15} aria-hidden="true" />
                </button>

                {!isCollapsed
                  && expanded
                  && category.items.map((item, itemIndex) => (
                    <Link
                      key={item.id}
                      to={`/animation/${item.id}`}
                      className={`ua-sidebar-item ${isActive(`/animation/${item.id}`) ? 'active' : ''}`}
                    >
                      <span className="num">
                        {formatLessonCatalogNumber(categoryIndex, itemIndex)}
                      </span>
                      <span className="label">{item.name}</span>
                    </Link>
                  ))}
              </section>
            );
          })}
        </nav>

      </aside>
    </>
  );
}
