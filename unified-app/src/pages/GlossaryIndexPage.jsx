import React from 'react';
import { Link } from 'react-router-dom';
import { getGlossaryTermsGroupedByCategory, glossaryTerms } from '../data/glossaryRepository.js';

const glossaryGroups = getGlossaryTermsGroupedByCategory();

function matchesQuery(term, query) {
  return [term.term, term.symbol, term.definition, ...(term.aliases || [])]
    .some((text) => text?.toLowerCase().includes(query));
}

export default function GlossaryIndexPage() {
  const [filter, setFilter] = React.useState('');
  const query = React.useDeferredValue(filter.trim().toLowerCase());
  const groups = React.useMemo(() => glossaryGroups
    .map(({ category, terms }) => ({ category, terms: terms.filter((term) => matchesQuery(term, query)) }))
    .filter(({ terms }) => terms.length > 0), [query]);
  const matchCount = groups.reduce((total, { terms }) => total + terms.length, 0);

  return (
    <main className="ua-glossary-page">
      <section className="ds-header">
        <div className="ds-eyebrow">
          <Link to="/">Index</Link>
          <span className="sep">/</span>
          <span>Glossary</span>
        </div>
        <h1 className="ds-title">Machine learning glossary</h1>
        <p className="ds-subtitle">
          Browse definitions, intuition, and concept graphs for terms used across the catalog.
          Each entry links to related lessons and commonly confused concepts.
        </p>
      </section>

      <label className="ua-glossary-filter">
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter by term, symbol, or meaning"
          aria-label="Filter glossary"
        />
        <span aria-live="polite">{matchCount} of {glossaryTerms.length}</span>
      </label>

      {groups.length === 0 && <p>No terms match “{filter}”. Try a shorter word or a symbol.</p>}

      {groups.map(({ category, terms }) => (
        <section key={category} className="ua-glossary-panel">
          <div className="ua-glossary-head">
            <h2>{category}</h2>
            <span>{terms.length} {terms.length === 1 ? 'term' : 'terms'}</span>
          </div>
          <div className="ua-glossary-grid">
            {terms.map((term) => (
              <article key={term.id} id={`glossary-${term.slug}`}>
                <img src={term.image.src} alt="" loading="lazy" />
                <h3>
                  <Link to={term.href}>{term.term}</Link>
                </h3>
                {(term.symbol || term.aliases?.length > 0) && (
                  <div className="ua-glossary-card-meta" aria-label={`${term.term} metadata`}>
                    {term.symbol && term.symbol !== term.term.slice(0, 1) && <span>{term.symbol}</span>}
                    {term.aliases?.slice(0, 3).map((alias) => (
                      <span key={alias}>{alias}</span>
                    ))}
                    {term.aliases?.length > 3 && (
                      <span>+{term.aliases.length - 3} more</span>
                    )}
                  </div>
                )}
                <p>{term.definition}</p>
                {term.intuition && <p className="ua-glossary-intuition">{term.intuition}</p>}
              </article>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
