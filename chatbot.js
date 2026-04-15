/**
 * YardQuoter Help Desk — Chatbot
 * Smart keyword/fuzzy matching chatbot that searches the knowledge base.
 * Designed to be upgraded to OpenAI later.
 */

(function () {
  'use strict';

  let knowledgeBase = null;
  let flatArticles = [];
  let chatOpen = false;

  const fab = document.getElementById('chatbotFab');
  const panel = document.getElementById('chatbotPanel');
  const closeBtn = document.getElementById('chatbotClose');
  const messagesEl = document.getElementById('chatbotMessages');
  const inputEl = document.getElementById('chatbotInput');
  const sendBtn = document.getElementById('chatbotSend');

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
            categoryId: cat.id,
            searchText: [
              article.title,
              article.excerpt,
              article.tags.join(' '),
              cat.title
            ].join(' ').toLowerCase()
          });
        });
        // Also index FAQ
        if (cat.faq) {
          cat.faq.forEach((faq, i) => {
            flatArticles.push({
              id: `faq-${cat.id}-${i}`,
              title: faq.q,
              excerpt: faq.a,
              category: cat.id,
              categoryTitle: cat.title,
              categoryId: cat.id,
              tags: [],
              isFaq: true,
              searchText: [faq.q, faq.a, cat.title].join(' ').toLowerCase()
            });
          });
        }
      });
    } catch (e) {
      console.warn('Could not load knowledge base:', e);
    }
  }

  loadKnowledgeBase();

  // ─── Toggle Chat ─────────────────────────────────────────────────
  function openChat() {
    chatOpen = true;
    panel.classList.add('active');
    fab.classList.add('hidden');
    inputEl.focus();
    if (messagesEl.children.length === 0) {
      addBotMessage("Hi! I'm the YardQuoter Assistant. Ask me anything about the platform — quotes, teams, routes, billing, and more. I'll find the right article for you.");
    }
  }

  function closeChat() {
    chatOpen = false;
    panel.classList.remove('active');
    fab.classList.remove('hidden');
  }

  fab.addEventListener('click', openChat);
  closeBtn.addEventListener('click', closeChat);

  // ─── Messages ────────────────────────────────────────────────────
  function addMessage(html, type) {
    const msg = document.createElement('div');
    msg.className = `chatbot-msg chatbot-msg--${type}`;

    const avatarIcon = type === 'bot'
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

    msg.innerHTML = `
      <div class="chatbot-msg__avatar">${avatarIcon}</div>
      <div class="chatbot-msg__bubble">${html}</div>
    `;
    messagesEl.appendChild(msg);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function addBotMessage(html) { addMessage(html, 'bot'); }
  function addUserMessage(text) { addMessage(escapeHtml(text), 'user'); }

  function showTyping() {
    const el = document.createElement('div');
    el.className = 'chatbot-typing';
    el.id = 'chatbotTyping';
    el.innerHTML = '<span></span><span></span><span></span>';
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function hideTyping() {
    const el = document.getElementById('chatbotTyping');
    if (el) el.remove();
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ─── Search & Matching ───────────────────────────────────────────
  function tokenize(str) {
    return str.toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length > 1);
  }

  function fuzzyMatch(str, query) {
    let si = 0;
    str = str.toLowerCase();
    query = query.toLowerCase();
    for (let i = 0; i < str.length && si < query.length; i++) {
      if (str[i] === query[si]) si++;
    }
    return si === query.length;
  }

  function scoreArticle(article, queryTokens, rawQuery) {
    let score = 0;
    const lowerTitle = article.title.toLowerCase();
    const lowerExcerpt = (article.excerpt || '').toLowerCase();
    const rawLower = rawQuery.toLowerCase();

    // Exact title match
    if (lowerTitle.includes(rawLower)) score += 50;

    // Token matching
    queryTokens.forEach(token => {
      if (lowerTitle.includes(token)) score += 10;
      if (lowerExcerpt.includes(token)) score += 5;
      if (article.tags && article.tags.some(t => t.toLowerCase().includes(token))) score += 8;
      if (article.categoryTitle.toLowerCase().includes(token)) score += 3;
    });

    // Fuzzy title match
    if (fuzzyMatch(lowerTitle, rawLower)) score += 5;

    // Penalize FAQ entries slightly so articles come first
    if (article.isFaq) score -= 2;

    return score;
  }

  function searchArticles(query, limit = 5) {
    if (!flatArticles.length) return [];
    const tokens = tokenize(query);
    if (tokens.length === 0) return [];

    const scored = flatArticles
      .map(a => ({ article: a, score: scoreArticle(a, tokens, query) }))
      .filter(r => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return scored;
  }

  // ─── Intent Detection ────────────────────────────────────────────
  function detectIntent(query) {
    const q = query.toLowerCase();

    const greetings = ['hi', 'hello', 'hey', 'howdy', 'sup', 'good morning', 'good afternoon'];
    if (greetings.some(g => q === g || q === g + '!')) return 'greeting';

    const thanks = ['thanks', 'thank you', 'thx', 'ty', 'appreciate'];
    if (thanks.some(t => q.includes(t))) return 'thanks';

    const bye = ['bye', 'goodbye', 'see ya', 'later'];
    if (bye.some(b => q.includes(b))) return 'bye';

    return 'search';
  }

  // ─── Response Generation ─────────────────────────────────────────
  function getBasePath() {
    return window.location.pathname.includes('/categories/') ? '../' : './';
  }

  function generateResponse(query) {
    const intent = detectIntent(query);

    if (intent === 'greeting') {
      return "Hey there! 👋 How can I help you today? You can ask me about quotes, team management, routes, billing, or anything else in YardQuoter.";
    }

    if (intent === 'thanks') {
      return "You're welcome! Let me know if you need anything else. 😊";
    }

    if (intent === 'bye') {
      return "Goodbye! Feel free to come back anytime you need help. Have a great day!";
    }

    // Search
    const results = searchArticles(query, 5);

    if (results.length === 0) {
      const bp = getBasePath();
      return `I couldn't find an exact match for "<strong>${escapeHtml(query)}</strong>". Try rephrasing your question, or <a href="${bp}search.html">browse all articles</a> to find what you need. You can also email <strong>support@yardquoter.com</strong> for direct help.`;
    }

    const topResult = results[0];
    const otherResults = results.slice(1, 4);

    const bp = getBasePath();

    // High confidence match
    if (topResult.score >= 20) {
      const articleLink = topResult.article.isFaq
        ? `${bp}categories/${topResult.article.categoryId}.html`
        : `${bp}categories/${topResult.article.categoryId}.html#${topResult.article.id}`;

      let response = `I found something that should help:<br><br>`;
      response += `<strong><a href="${articleLink}">${escapeHtml(topResult.article.title)}</a></strong><br>`;
      response += `<em>${escapeHtml(topResult.article.excerpt)}</em>`;

      if (otherResults.length > 0) {
        response += `<br><br>Related articles:`;
        response += `<ul>`;
        otherResults.forEach(r => {
          const link = r.article.isFaq
            ? `${bp}categories/${r.article.categoryId}.html`
            : `${bp}categories/${r.article.categoryId}.html#${r.article.id}`;
          response += `<li><a href="${link}">${escapeHtml(r.article.title)}</a></li>`;
        });
        response += `</ul>`;
      }

      return response;
    }

    // Lower confidence — fallback with suggestions
    let response = `I couldn't find an exact answer, but here are some articles that might help:<br><br><ul>`;
    results.slice(0, 3).forEach(r => {
      const link = r.article.isFaq
        ? `${bp}categories/${r.article.categoryId}.html`
        : `${bp}categories/${r.article.categoryId}.html#${r.article.id}`;
      response += `<li><a href="${link}">${escapeHtml(r.article.title)}</a> — ${escapeHtml(r.article.categoryTitle)}</li>`;
    });
    response += `</ul>`;
    response += `<br>Still can't find what you need? Email <strong>support@yardquoter.com</strong>.`;

    return response;
  }

  // ─── Send Handler ────────────────────────────────────────────────
  async function handleSend() {
    const query = inputEl.value.trim();
    if (!query) return;

    addUserMessage(query);
    inputEl.value = '';
    inputEl.disabled = true;
    sendBtn.disabled = true;

    showTyping();

    // Simulate thinking delay
    await new Promise(r => setTimeout(r, 600 + Math.random() * 400));

    hideTyping();
    const response = generateResponse(query);
    addBotMessage(response);

    inputEl.disabled = false;
    sendBtn.disabled = false;
    inputEl.focus();
  }

  sendBtn.addEventListener('click', handleSend);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleSend();
  });

  // ─── Expose for external use ─────────────────────────────────────
  window.YQChatbot = {
    open: openChat,
    close: closeChat,
    search: searchArticles
  };
})();
