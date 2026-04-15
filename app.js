/**
 * YardQuoter Help Desk — App JS
 * Handles search, FAQ accordions, scroll animations, and shared behaviors.
 */

(function () {
  'use strict';

  let knowledgeBase = null;
  let flatArticles = [];

  // ─── Load Knowledge Base ─────────────────────────────────────────
  async function loadKnowledgeBase() {
    try {
      // Detect if we're in a subdirectory
      const basePath = window.location.pathname.includes('/categories/') ? '../' : './';
      const res = await fetch(basePath + 'data/knowledge-base.json');
      knowledgeBase = await res.json();
      flatArticles = [];
      knowledgeBase.categories.forEach(cat => {
        cat.articles.forEach(article => {
          flatArticles.push({
            ...article,
            categoryTitle: cat.title,
            categoryId: cat.id
          });
        });
      });
    } catch (e) {
      console.warn('Could not load knowledge base:', e);
    }
  }

  function getBasePath() {
    return window.location.pathname.includes('/categories/') ? '../' : './';
  }

  // ─── Hero Search (Instant Results) ──────────────────────────────
  function initHeroSearch() {
    const input = document.getElementById('heroSearchInput');
    const results = document.getElementById('heroSearchResults');
    if (!input || !results) return;

    let debounceTimer;
    const bp = getBasePath();

    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const q = input.value.trim().toLowerCase();
        if (q.length < 2) {
          results.classList.remove('active');
          results.innerHTML = '';
          return;
        }
        const matches = searchArticles(q, 6);
        if (matches.length === 0) {
          results.innerHTML = '<div class="hero__search-result-empty">No articles found. Try different keywords.</div>';
          results.classList.add('active');
          return;
        }
        results.innerHTML = matches.map(m => `
          <a href="${bp}categories/${m.categoryId}.html#${m.id}" class="hero__search-result-item">
            <div class="hero__search-result-title">${escapeHtml(m.title)}</div>
            <div class="hero__search-result-category">${escapeHtml(m.categoryTitle)}</div>
          </a>
        `).join('');
        results.classList.add('active');
      }, 200);
    });

    // Close on click outside
    document.addEventListener('click', (e) => {
      if (!input.contains(e.target) && !results.contains(e.target)) {
        results.classList.remove('active');
      }
    });

    // Enter navigates to search page
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = input.value.trim();
        if (q) window.location.href = `${bp}search.html?q=${encodeURIComponent(q)}`;
      }
    });
  }

  // ─── Nav Search ──────────────────────────────────────────────────
  function initNavSearch() {
    const input = document.getElementById('navSearchInput');
    if (!input) return;

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const q = input.value.trim();
        const bp = getBasePath();
        if (q) window.location.href = `${bp}search.html?q=${encodeURIComponent(q)}`;
      }
    });
  }

  // ─── Search Page ─────────────────────────────────────────────────
  function initSearchPage() {
    const searchInput = document.getElementById('searchPageInput');
    const countEl = document.getElementById('searchResultCount');
    const listEl = document.getElementById('searchResultsList');
    const emptyEl = document.getElementById('searchEmpty');
    if (!searchInput) return;

    // Get query from URL
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get('q') || '';
    searchInput.value = initialQ;

    function performSearch(q) {
      if (!listEl) return;
      if (q.length < 2) {
        listEl.innerHTML = '';
        if (countEl) countEl.textContent = '';
        if (emptyEl) emptyEl.style.display = q.length === 0 ? 'block' : 'none';
        return;
      }

      const matches = searchArticles(q, 20);
      if (countEl) countEl.textContent = `${matches.length} result${matches.length !== 1 ? 's' : ''} for "${q}"`;
      if (emptyEl) emptyEl.style.display = matches.length === 0 ? 'block' : 'none';

      const bp = getBasePath();
      listEl.innerHTML = matches.map(m => {
        const highlighted = highlightExcerpt(m.excerpt, q);
        return `
          <a href="${bp}categories/${m.categoryId}.html#${m.id}" class="search-result-card">
            <span class="search-result-card__category">${escapeHtml(m.categoryTitle)}</span>
            <div class="search-result-card__title">${escapeHtml(m.title)}</div>
            <p class="search-result-card__excerpt">${highlighted}</p>
          </a>
        `;
      }).join('');
    }

    // Initial search
    setTimeout(() => performSearch(initialQ), 100);

    let debounceTimer;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        const q = searchInput.value.trim();
        performSearch(q);
        // Update URL without reload
        const url = new URL(window.location);
        if (q) url.searchParams.set('q', q);
        else url.searchParams.delete('q');
        history.replaceState(null, '', url);
      }, 250);
    });
  }

  function highlightExcerpt(text, query) {
    const tokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    let result = escapeHtml(text);
    tokens.forEach(token => {
      const regex = new RegExp(`(${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
      result = result.replace(regex, '<mark>$1</mark>');
    });
    return result;
  }

  // ─── Simple Article Search ───────────────────────────────────────
  function searchArticles(query, limit) {
    const tokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    if (!tokens.length || !flatArticles.length) return [];

    return flatArticles
      .map(a => {
        let score = 0;
        const lTitle = a.title.toLowerCase();
        const lExcerpt = (a.excerpt || '').toLowerCase();

        if (lTitle.includes(query.toLowerCase())) score += 50;
        tokens.forEach(t => {
          if (lTitle.includes(t)) score += 10;
          if (lExcerpt.includes(t)) score += 5;
          if (a.tags && a.tags.some(tag => tag.toLowerCase().includes(t))) score += 8;
          if (a.categoryTitle.toLowerCase().includes(t)) score += 3;
        });
        return { ...a, score };
      })
      .filter(a => a.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  // ─── FAQ Accordion ───────────────────────────────────────────────
  function initFaqAccordion() {
    document.querySelectorAll('.faq-item__question').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = btn.closest('.faq-item');
        const wasActive = item.classList.contains('active');
        // Close all in same section
        item.closest('.faq-list').querySelectorAll('.faq-item').forEach(fi => fi.classList.remove('active'));
        if (!wasActive) item.classList.add('active');
      });
    });
  }

  // ─── Scroll Fade-in ──────────────────────────────────────────────
  function initScrollFadeIn() {
    const els = document.querySelectorAll('.fade-in');
    if (!els.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });

    els.forEach(el => observer.observe(el));
  }

  // ─── Utilities ───────────────────────────────────────────────────
  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ─── Init ────────────────────────────────────────────────────────
  async function init() {
    await loadKnowledgeBase();
    initHeroSearch();
    initNavSearch();
    initSearchPage();
    initFaqAccordion();
    initScrollFadeIn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
