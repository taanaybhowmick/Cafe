// Menu page: instant search + category / veg / popular filters.
(function () {
  const form = document.getElementById('menu-filters');
  const search = document.getElementById('menu-search');
  const popularOnly = document.getElementById('popular-only');
  const chips = Array.from(document.querySelectorAll('.cat-chips .chip'));
  const sections = Array.from(document.querySelectorAll('.menu-section'));
  const cards = Array.from(document.querySelectorAll('.menu-section .item-card'));
  const countEl = document.getElementById('result-count');
  const empty = document.getElementById('empty-state');
  const body = document.querySelector('.menu-body');
  if (!form || !body) return;

  const params = new URLSearchParams(location.search);
  const state = {
    category: body.dataset.selected || 'all',
    q: params.get('q') || '',
    diet: ['veg', 'nonveg'].includes(params.get('diet')) ? params.get('diet') : 'all',
    popular: params.get('popular') === '1',
  };
  search.value = state.q;
  form.querySelector(`input[name="diet"][value="${state.diet}"]`).checked = true;
  popularOnly.checked = state.popular;

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.category !== 'all') p.set('category', state.category);
    if (state.q) p.set('q', state.q);
    if (state.diet !== 'all') p.set('diet', state.diet);
    if (state.popular) p.set('popular', '1');
    const qs = p.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }

  function apply() {
    const q = state.q.trim().toLowerCase();
    // When searching, look across all categories so nothing is missed.
    const cat = q ? 'all' : state.category;
    let shown = 0;
    cards.forEach((card) => {
      const ok =
        (cat === 'all' || card.dataset.category === cat) &&
        (state.diet === 'all' || card.dataset.veg === state.diet) &&
        (!state.popular || card.dataset.popular === '1') &&
        (!q || card.dataset.name.includes(q) || card.dataset.desc.includes(q));
      card.hidden = !ok;
      if (ok) shown++;
    });
    sections.forEach((s) => {
      const n = s.querySelectorAll('.item-card:not([hidden])').length;
      s.hidden = n === 0;
      const badge = s.querySelector('.count');
      if (badge) badge.textContent = n;
    });
    chips.forEach((c) => c.classList.toggle('active', c.dataset.cat === (q ? 'all' : state.category)));
    countEl.textContent = q
      ? `${shown} result${shown === 1 ? '' : 's'} for “${state.q.trim()}”`
      : `${shown} item${shown === 1 ? '' : 's'}`;
    empty.hidden = shown > 0 || cards.length === 0;
    syncUrl();
  }

  let t;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { state.q = search.value; apply(); }, 120);
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); state.q = search.value; apply(); search.blur(); });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'diet') state.diet = e.target.value;
    if (e.target === popularOnly) state.popular = popularOnly.checked;
    apply();
  });
  chips.forEach((chip) =>
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      state.category = chip.dataset.cat;
      if (state.q) { state.q = ''; search.value = ''; }
      apply();
      chip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      window.scrollTo({ top: Math.min(window.scrollY, body.offsetTop - 140), behavior: 'smooth' });
    })
  );
  document.getElementById('clear-filters').addEventListener('click', () => {
    Object.assign(state, { category: 'all', q: '', diet: 'all', popular: false });
    search.value = '';
    form.querySelector('input[name="diet"][value="all"]').checked = true;
    popularOnly.checked = false;
    apply();
  });

  apply();
})();
