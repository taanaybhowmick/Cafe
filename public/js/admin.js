// The Daily Brew – owner dashboard (vanilla JS, no build step)
(function () {
  'use strict';

  const CSRF = document.querySelector('meta[name="csrf-token"]').content;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const MAX_UPLOAD = 25 * 1024 * 1024; // before in-browser shrinking
  const SHRINK_ABOVE = 1.5 * 1024 * 1024; // photos bigger than this are resized before upload

  let D = null; // dashboard data from /bootstrap

  // ------------------------------------------------------------------ API
  async function api(method, url, body) {
    const opts = { method, headers: { 'X-CSRF-Token': CSRF }, credentials: 'same-origin' };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(url, opts);
    } catch {
      throw Object.assign(new Error('Could not reach the server. Check your internet connection.'), { errors: {} });
    }
    if (res.status === 401) {
      toast('Your session has expired. Redirecting to login…', 'error');
      setTimeout(() => location.assign('/admin/login'), 1200);
      throw Object.assign(new Error('Session expired'), { errors: {}, silent: true });
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.error || 'Something went wrong.'), { errors: json.errors || {} });
    return json;
  }

  async function reload() {
    D = await api('GET', '/admin/api/bootstrap');
    renderAll();
  }

  // ------------------------------------------------------------------ Toasts
  function toast(msg, type = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : ''}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), type === 'error' ? 6000 : 3500);
  }
  const fail = (err) => { if (!err.silent) toast(err.message, 'error'); };

  // ------------------------------------------------------------------ Form errors
  function clearErrors(form) {
    $$('.field-error', form).forEach((e) => e.remove());
    $$('.has-error', form).forEach((e) => e.classList.remove('has-error'));
  }
  function showErrors(form, errors) {
    clearErrors(form);
    let first = null;
    for (const [name, msg] of Object.entries(errors || {})) {
      const input = form.querySelector(`[name="${CSS.escape(name)}"]`);
      const field = input && (input.closest('.field') || input.closest('.image-picker') || input.parentElement);
      if (!field) continue;
      field.classList.add('has-error');
      const p = document.createElement('div');
      p.className = 'field-error';
      p.textContent = msg;
      field.appendChild(p);
      first = first || input;
    }
    if (first && first.type !== 'hidden' && first.type !== 'file') first.focus();
  }

  async function submitWith(form, button, fn) {
    clearErrors(form);
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      const r = await fn();
      if (r && r.message) toast(r.message);
      return true;
    } catch (err) {
      showErrors(form, err.errors);
      fail(err);
      return false;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  const formToObject = (form) => {
    const o = {};
    for (const [k, v] of new FormData(form).entries()) if (!(v instanceof File)) o[k] = v;
    return o;
  };

  // ------------------------------------------------------------------ Modal
  const modal = $('#modal');
  const modalForm = $('#modal-form');
  let modalSubmit = null;

  function openModal({ title, body, submitLabel = 'Save', onSubmit, onOpen }) {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = body;
    $('#modal-submit').textContent = submitLabel;
    modalSubmit = onSubmit;
    clearErrors(modalForm);
    modal.showModal();
    if (onOpen) onOpen(modalForm);
    const first = modalForm.querySelector('.modal-body input:not([type=hidden]):not([type=file]), .modal-body textarea');
    if (first) first.focus();
  }
  const closeModal = () => modal.close();
  $$('[data-close]', modal).forEach((b) => b.addEventListener('click', closeModal));
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  modalForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!modalSubmit) return;
    const ok = await submitWith(modalForm, $('#modal-submit'), () => modalSubmit(modalForm));
    if (ok) { closeModal(); reload().catch(fail); }
  });

  // ------------------------------------------------------------------ Shared form pieces
  const field = (label, html, hint = '') =>
    `<label class="field"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</label>`;

  function imagePicker(current, hint = 'JPG, PNG or WebP. Large photos are resized and optimised automatically.') {
    return `
      <div class="field">
        <span>Image</span>
        <div class="image-picker">
          <div class="image-preview" id="img-preview">${current ? `<img src="${esc(current)}" alt="">` : 'No image'}</div>
          <div class="image-controls">
            <input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/avif,image/heic">
            <input type="hidden" name="image_url" value="${esc(current || '')}">
            <small>${hint}</small>
            <details><summary><small>…or use an image web link</small></summary>
              <input type="url" name="image_link" placeholder="https://…" class="mt-6">
            </details>
            ${current ? '<button type="button" class="link-btn" id="img-remove">Remove image</button>' : ''}
          </div>
        </div>
      </div>`;
  }

  function wireImagePicker(form) {
    const file = form.querySelector('input[name="image"]');
    const hidden = form.querySelector('input[name="image_url"]');
    const link = form.querySelector('input[name="image_link"]');
    const preview = form.querySelector('#img-preview');
    const remove = form.querySelector('#img-remove');
    file.addEventListener('change', () => {
      const f = file.files[0];
      if (!f) return;
      if (f.size > MAX_UPLOAD) {
        file.value = '';
        toast('That image is larger than 25 MB. Please choose a smaller one.', 'error');
        return;
      }
      preview.innerHTML = `<img src="${URL.createObjectURL(f)}" alt="">`;
    });
    link.addEventListener('change', () => {
      if (link.value.trim()) preview.innerHTML = `<img src="${esc(link.value.trim())}" alt="">`;
    });
    if (remove) remove.addEventListener('click', () => {
      hidden.value = ''; file.value = ''; link.value = '';
      preview.textContent = 'No image';
      remove.remove();
    });
  }

  /** Shrinks big photos in the browser (max 2000 px) so uploads are fast and fit hosting limits. */
  async function shrinkImage(file) {
    if (file.size <= SHRINK_ABOVE || !/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return file;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
      return blob && blob.size < file.size ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
    } catch {
      return file; // e.g. HEIC on browsers that cannot decode it – the server will handle it
    }
  }

  async function imageFormData(form) {
    const fd = new FormData(form);
    const link = (fd.get('image_link') || '').trim();
    if (link) fd.set('image_url', link);
    fd.delete('image_link');
    const f = fd.get('image');
    if (!(f instanceof File) || !f.size) fd.delete('image');
    else fd.set('image', await shrinkImage(f));
    return fd;
  }

  function charCounter(form) {
    $$('textarea[maxlength]', form).forEach((ta) => {
      const label = ta.closest('.field').querySelector('span');
      const c = document.createElement('em');
      c.className = 'char-count';
      label.appendChild(c);
      const upd = () => { c.textContent = `${ta.value.length}/${ta.maxLength}`; };
      ta.addEventListener('input', upd);
      upd();
    });
  }

  // ------------------------------------------------------------------ Tabs
  const TABS = ['items', 'categories', 'offers', 'banners', 'info', 'hours', 'account'];
  function showTab() {
    const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'items';
    TABS.forEach((t) => { $(`#tab-${t}`).hidden = t !== tab; });
    $$('.sidenav a').forEach((a) => {
      const on = a.dataset.tab === tab;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', () => { showTab(); window.scrollTo(0, 0); });

  // ------------------------------------------------------------------ Menu items
  const catName = (id) => (D.categories.find((c) => c.id === id) || {}).name || '—';

  function renderItemFilters() {
    const sel = $('#item-cat-filter');
    const cur = sel.value;
    sel.innerHTML = '<option value="">All categories</option>' +
      D.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    sel.value = cur;
  }

  function renderItemStats() {
    const live = D.items.filter((i) => !i.is_archived);
    const s = [
      [live.length, 'Items on menu'],
      [live.filter((i) => !i.is_available).length, 'Unavailable'],
      [live.filter((i) => i.is_popular).length, 'Marked popular'],
      [D.items.filter((i) => i.is_archived).length, 'Archived'],
    ];
    $('#item-stats').innerHTML = s.map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join('');
  }

  function renderItems() {
    renderItemStats();
    const q = $('#item-search').value.trim().toLowerCase();
    const cat = Number($('#item-cat-filter').value) || 0;
    const status = $('#item-status-filter').value;
    const list = D.items.filter((i) =>
      (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)) &&
      (!cat || i.category_id === cat) &&
      (status === 'all' ||
        (status === 'active' && !i.is_archived) ||
        (status === 'archived' && i.is_archived) ||
        (status === 'unavailable' && !i.is_archived && !i.is_available))
    );
    // Group by category order for readability.
    const order = new Map(D.categories.map((c, idx) => [c.id, idx]));
    list.sort((a, b) => (order.get(a.category_id) - order.get(b.category_id)) || (a.sort_order - b.sort_order));

    $('#item-list').innerHTML = list.length ? list.map((i) => `
      <div class="item-row${i.is_archived ? ' archived' : ''}" data-id="${i.id}">
        ${i.image_url ? `<img class="item-thumb" src="${esc(i.image_url)}" alt="" loading="lazy">` : '<div class="item-thumb">☕</div>'}
        <div class="item-main">
          <div class="item-title"><i class="diet ${i.is_veg ? 'veg' : 'nonveg'}" title="${i.is_veg ? 'Veg' : 'Non-veg'}"></i>${esc(i.name)}
            ${i.is_archived ? '<span class="tag grey">Archived</span>' : ''}
            ${!i.is_archived && !i.is_available ? '<span class="tag red">Unavailable</span>' : ''}
          </div>
          <div class="item-meta">${esc(catName(i.category_id))}</div>
        </div>
        <div class="item-controls">
          <label class="price-edit" title="Change price, then press Enter">
            <span>₹</span><input type="number" min="0" step="0.5" inputmode="decimal" value="${i.price}" data-act="price" aria-label="Price of ${esc(i.name)}">
          </label>
          ${i.is_archived ? '' : `
          <label class="switch" title="Available to order">
            <input type="checkbox" data-act="available" ${i.is_available ? 'checked' : ''}><span class="track"></span><span>${i.is_available ? 'Available' : 'Sold out'}</span>
          </label>
          <button type="button" class="star-btn${i.is_popular ? ' on' : ''}" data-act="popular" aria-pressed="${i.is_popular}">★ Popular</button>`}
          <button type="button" class="btn btn-outline btn-sm" data-act="edit">Edit</button>
          ${i.is_archived
            ? `<button type="button" class="btn btn-outline btn-sm" data-act="restore">Restore</button>
               <button type="button" class="btn btn-danger btn-sm" data-act="delete">Delete</button>`
            : '<button type="button" class="btn btn-danger btn-sm" data-act="archive">Archive</button>'}
        </div>
      </div>`).join('')
      : `<div class="empty">No items found. ${D.items.length ? 'Try changing the filters.' : 'Add your first menu item!'}</div>`;
  }

  async function patchItem(id, body) {
    const r = await api('PATCH', `/admin/api/items/${id}`, body);
    const idx = D.items.findIndex((i) => i.id === id);
    if (idx >= 0) D.items[idx] = r.item;
    toast(r.message);
    return r.item;
  }

  $('#item-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = Number(btn.closest('.item-row').dataset.id);
    const item = D.items.find((i) => i.id === id);
    try {
      switch (btn.dataset.act) {
        case 'edit': return openItemForm(item);
        case 'popular': await patchItem(id, { is_popular: !item.is_popular }); break;
        case 'archive':
          if (!confirm(`Archive "${item.name}"?\n\nIt will be hidden from the website. You can restore it any time from the "Archived" filter.`)) return;
          await patchItem(id, { is_archived: true }); break;
        case 'restore': await patchItem(id, { is_archived: false }); break;
        case 'delete':
          if (!confirm(`Permanently delete "${item.name}"?\n\nThis cannot be undone.`)) return;
          toast((await api('DELETE', `/admin/api/items/${id}`)).message);
          D.items = D.items.filter((i) => i.id !== id);
          break;
      }
      renderItems();
    } catch (err) { fail(err); }
  });

  $('#item-list').addEventListener('change', async (e) => {
    const el = e.target;
    const row = el.closest('.item-row');
    if (!row) return;
    const id = Number(row.dataset.id);
    try {
      if (el.dataset.act === 'available') {
        await patchItem(id, { is_available: el.checked });
        renderItems();
      } else if (el.dataset.act === 'price') {
        const wrap = el.closest('.price-edit');
        wrap.classList.add('saving');
        try {
          const item = await patchItem(id, { price: el.value });
          el.value = item.price;
        } finally { wrap.classList.remove('saving'); }
      }
    } catch (err) {
      fail(err);
      renderItems(); // revert UI to saved values
    }
  });
  $('#item-list').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset.act === 'price') { e.preventDefault(); e.target.blur(); }
  });
  ['#item-search', '#item-cat-filter', '#item-status-filter'].forEach((s) =>
    $(s).addEventListener('input', renderItems));

  function openItemForm(item) {
    const isNew = !item;
    const i = item || { name: '', description: '', price: '', category_id: Number($('#item-cat-filter').value) || D.categories[0]?.id, is_veg: true, is_available: true, is_popular: false, sort_order: 0, image_url: '' };
    if (!D.categories.length) return toast('Please create a category first.', 'error');
    openModal({
      title: isNew ? 'Add menu item' : `Edit: ${i.name}`,
      submitLabel: isNew ? 'Add item' : 'Save changes',
      body: `
        ${field('Item name *', `<input name="name" maxlength="80" required value="${esc(i.name)}">`)}
        <div class="grid-2">
          ${field('Category *', `<select name="category_id">${D.categories.map((c) => `<option value="${c.id}" ${c.id === i.category_id ? 'selected' : ''}>${esc(c.name)}${c.is_active ? '' : ' (hidden)'}</option>`).join('')}</select>`)}
          ${field('Price (₹) *', `<input name="price" type="number" min="0" step="0.5" inputmode="decimal" required value="${esc(i.price)}">`)}
        </div>
        ${field('Short description', `<textarea name="description" rows="3" maxlength="300">${esc(i.description)}</textarea>`)}
        <div class="field"><span>Type</span>
          <div class="radio-row">
            <label class="radio-pill"><input type="radio" name="is_veg" value="1" ${i.is_veg ? 'checked' : ''}><i class="diet veg"></i> Vegetarian</label>
            <label class="radio-pill"><input type="radio" name="is_veg" value="0" ${i.is_veg ? '' : 'checked'}><i class="diet nonveg"></i> Non-vegetarian</label>
          </div>
        </div>
        <label class="check"><input type="checkbox" name="is_available" value="1" ${i.is_available ? 'checked' : ''}> Available to order</label>
        <label class="check"><input type="checkbox" name="is_popular" value="1" ${i.is_popular ? 'checked' : ''}> Show as Popular (featured on homepage)</label>
        ${imagePicker(i.image_url)}
        ${field('Display order', `<input name="sort_order" type="number" min="0" max="9999" value="${esc(i.sort_order)}">`, 'Lower numbers appear first within the category.')}
      `,
      onOpen(form) { wireImagePicker(form); charCounter(form); },
      async onSubmit(form) {
        const fd = await imageFormData(form);
        return isNew ? api('POST', '/admin/api/items', fd) : api('PUT', `/admin/api/items/${i.id}`, fd);
      },
    });
  }
  $('[data-action="new-item"]').addEventListener('click', () => openItemForm(null));

  // ------------------------------------------------------------------ Categories
  function renderCategories() {
    $('#category-list').innerHTML = D.categories.length ? D.categories.map((c) => `
      <div class="row-card" data-id="${c.id}">
        <div class="grow">
          <strong>${esc(c.name)}</strong> ${c.is_active ? '' : '<span class="tag grey">Hidden</span>'}
          <div class="muted small">${c.item_count} item${c.item_count === 1 ? '' : 's'} · order ${c.sort_order}</div>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-outline btn-sm" data-act="edit">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="delete">Delete</button>
        </div>
      </div>`).join('') : '<div class="empty">No categories yet.</div>';
  }

  function openCategoryForm(c) {
    const isNew = !c;
    c = c || { name: '', sort_order: (D.categories.at(-1)?.sort_order || 0) + 1, is_active: 1 };
    openModal({
      title: isNew ? 'Add category' : `Edit category`,
      submitLabel: isNew ? 'Create category' : 'Save changes',
      body: `
        ${field('Category name *', `<input name="name" maxlength="50" required value="${esc(c.name)}">`)}
        ${field('Display order', `<input name="sort_order" type="number" min="0" max="9999" value="${esc(c.sort_order)}">`, 'Lower numbers appear first on the menu.')}
        <label class="check"><input type="checkbox" name="is_active" value="1" ${c.is_active ? 'checked' : ''}> Show this category on the website</label>`,
      onSubmit(form) {
        const body = formToObject(form);
        return isNew ? api('POST', '/admin/api/categories', body) : api('PUT', `/admin/api/categories/${c.id}`, body);
      },
    });
  }
  $('[data-action="new-category"]').addEventListener('click', () => openCategoryForm(null));
  $('#category-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const c = D.categories.find((x) => x.id === Number(btn.closest('.row-card').dataset.id));
    if (btn.dataset.act === 'edit') return openCategoryForm(c);
    if (!confirm(`Delete the category "${c.name}"?`)) return;
    try { toast((await api('DELETE', `/admin/api/categories/${c.id}`)).message); await reload(); } catch (err) { fail(err); }
  });

  // ------------------------------------------------------------------ Offers
  function offerStatus(o) {
    if (!o.is_active) return ['Hidden', 'grey'];
    if (o.valid_until && o.valid_until < D.today) return ['Expired', 'red'];
    if (o.valid_from && o.valid_from > D.today) return ['Scheduled', 'amber'];
    return ['Live', 'green'];
  }
  function renderOffers() {
    $('#offer-list').innerHTML = D.offers.length ? D.offers.map((o) => {
      const [label, cls] = offerStatus(o);
      return `
      <div class="tile" data-id="${o.id}">
        ${o.image_url ? `<img class="tile-img" src="${esc(o.image_url)}" alt="" loading="lazy">` : '<div class="tile-img"></div>'}
        <div class="tile-body">
          <span class="tag ${cls}">${label}</span> ${o.discount_label ? `<span class="tag">${esc(o.discount_label)}</span>` : ''}
          <h3>${esc(o.title)}</h3>
          <p>${esc(o.description)}</p>
          <p><strong>${esc(o.validity || 'No end date')}</strong></p>
        </div>
        <div class="tile-actions">
          <button type="button" class="btn btn-outline btn-sm" data-act="edit">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="delete">Remove</button>
        </div>
      </div>`;
    }).join('') : '<div class="empty">No offers yet. Create one to attract more customers!</div>';
  }
  function openOfferForm(o) {
    const isNew = !o;
    o = o || { title: '', description: '', discount_label: '', valid_from: D.today, valid_until: '', is_active: 1, sort_order: 0, image_url: '' };
    openModal({
      title: isNew ? 'Add offer' : 'Edit offer',
      submitLabel: isNew ? 'Create offer' : 'Save changes',
      body: `
        ${field('Offer title *', `<input name="title" maxlength="80" required value="${esc(o.title)}" placeholder="e.g. Breakfast Combo">`)}
        ${field('Discount label', `<input name="discount_label" maxlength="30" value="${esc(o.discount_label)}" placeholder="e.g. 20% OFF or ₹349 Combo">`, 'Short highlight shown as a badge.')}
        ${field('Description', `<textarea name="description" rows="3" maxlength="400">${esc(o.description)}</textarea>`)}
        <div class="grid-2">
          ${field('Valid from', `<input name="valid_from" type="date" value="${esc(o.valid_from || '')}">`)}
          ${field('Valid until', `<input name="valid_until" type="date" value="${esc(o.valid_until || '')}">`, 'Leave blank for no end date.')}
        </div>
        <label class="check"><input type="checkbox" name="is_active" value="1" ${o.is_active ? 'checked' : ''}> Show this offer on the website</label>
        ${imagePicker(o.image_url)}
        ${field('Display order', `<input name="sort_order" type="number" min="0" max="9999" value="${esc(o.sort_order)}">`)}`,
      onOpen(form) { wireImagePicker(form); charCounter(form); },
      async onSubmit(form) {
        const fd = await imageFormData(form);
        return isNew ? api('POST', '/admin/api/offers', fd) : api('PUT', `/admin/api/offers/${o.id}`, fd);
      },
    });
  }
  $('[data-action="new-offer"]').addEventListener('click', () => openOfferForm(null));
  $('#offer-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const o = D.offers.find((x) => x.id === Number(btn.closest('.tile').dataset.id));
    if (btn.dataset.act === 'edit') return openOfferForm(o);
    if (!confirm(`Remove the offer "${o.title}"? This cannot be undone.\n\nTip: to hide it temporarily, edit it and untick "Show this offer".`)) return;
    try { toast((await api('DELETE', `/admin/api/offers/${o.id}`)).message); await reload(); } catch (err) { fail(err); }
  });

  // ------------------------------------------------------------------ Banners
  function renderBanners() {
    const firstActive = D.banners.find((b) => b.is_active);
    $('#banner-list').innerHTML = D.banners.length ? D.banners.map((b) => `
      <div class="tile" data-id="${b.id}">
        ${b.image_url ? `<img class="tile-img" src="${esc(b.image_url)}" alt="" loading="lazy">` : '<div class="tile-img"></div>'}
        <div class="tile-body">
          ${b.is_active ? (b === firstActive ? '<span class="tag green">Main hero</span>' : '<span class="tag green">Active</span>') : '<span class="tag grey">Hidden</span>'}
          <h3>${esc(b.title)}</h3>
          <p>${esc(b.subtitle)}</p>
          ${b.button_text ? `<p>Button: <strong>${esc(b.button_text)}</strong> → ${esc(b.button_link || '/menu')}</p>` : ''}
        </div>
        <div class="tile-actions">
          <button type="button" class="btn btn-outline btn-sm" data-act="edit">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="delete">Delete</button>
        </div>
      </div>`).join('') : '<div class="empty">No banners. The homepage will show your tagline instead.</div>';
  }
  function openBannerForm(b) {
    const isNew = !b;
    b = b || { title: '', subtitle: '', button_text: 'View Menu', button_link: '/menu', is_active: 1, sort_order: (D.banners.at(-1)?.sort_order || 0) + 1, image_url: '' };
    const links = [['/menu', 'Menu'], ['/offers', 'Offers'], ['/contact', 'Visit Us'], ...D.categories.map((c) => [`/menu?category=${c.slug}`, `Menu → ${c.name}`])];
    openModal({
      title: isNew ? 'Add homepage banner' : 'Edit banner',
      submitLabel: isNew ? 'Create banner' : 'Save changes',
      body: `
        ${field('Headline *', `<input name="title" maxlength="90" required value="${esc(b.title)}">`)}
        ${field('Subtitle', `<textarea name="subtitle" rows="2" maxlength="200">${esc(b.subtitle)}</textarea>`)}
        <div class="grid-2">
          ${field('Button text', `<input name="button_text" maxlength="30" value="${esc(b.button_text)}">`)}
          ${field('Button goes to', `<input name="button_link" list="link-options" value="${esc(b.button_link)}"><datalist id="link-options">${links.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</datalist>`, 'Pick a page or paste a web link.')}
        </div>
        <label class="check"><input type="checkbox" name="is_active" value="1" ${b.is_active ? 'checked' : ''}> Show on homepage</label>
        ${imagePicker(b.image_url, 'Wide photos work best (at least 1600 px wide).')}
        ${field('Display order', `<input name="sort_order" type="number" min="0" max="9999" value="${esc(b.sort_order)}">`, 'The active banner with the lowest number becomes the main hero.')}`,
      onOpen(form) { wireImagePicker(form); charCounter(form); },
      async onSubmit(form) {
        const fd = await imageFormData(form);
        return isNew ? api('POST', '/admin/api/banners', fd) : api('PUT', `/admin/api/banners/${b.id}`, fd);
      },
    });
  }
  $('[data-action="new-banner"]').addEventListener('click', () => openBannerForm(null));
  $('#banner-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const b = D.banners.find((x) => x.id === Number(btn.closest('.tile').dataset.id));
    if (btn.dataset.act === 'edit') return openBannerForm(b);
    if (!confirm(`Delete the banner "${b.title}"? This cannot be undone.`)) return;
    try { toast((await api('DELETE', `/admin/api/banners/${b.id}`)).message); await reload(); } catch (err) { fail(err); }
  });

  // ------------------------------------------------------------------ Cafe info
  const infoForm = $('#info-form');
  function fillInfo() {
    for (const el of infoForm.elements) if (el.name && el.name in D.settings) el.value = D.settings[el.name];
  }
  infoForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitWith(infoForm, infoForm.querySelector('button[type=submit]'), async () => {
      const r = await api('PUT', '/admin/api/settings', formToObject(infoForm));
      await reload();
      return r;
    });
  });
  charCounter(infoForm);

  // ------------------------------------------------------------------ Hours
  const hoursForm = $('#hours-form');
  function renderHours() {
    $('#hours-rows').innerHTML = D.hours.map((h) => `
      <div class="hours-row${h.is_closed ? ' closed' : ''}" data-day="${h.day}">
        <div class="day">${esc(h.dayName)}</div>
        <div class="times">
          <input type="time" name="open_${h.day}" value="${esc(h.open_time)}" aria-label="${esc(h.dayName)} opening time" ${h.is_closed ? 'disabled' : ''}>
          <span>to</span>
          <input type="time" name="close_${h.day}" value="${esc(h.close_time)}" aria-label="${esc(h.dayName)} closing time" ${h.is_closed ? 'disabled' : ''}>
          <label class="check check-inline"><input type="checkbox" name="closed_${h.day}" ${h.is_closed ? 'checked' : ''}> Closed</label>
        </div>
      </div>`).join('');
  }
  hoursForm.addEventListener('change', (e) => {
    if (!e.target.name?.startsWith('closed_')) return;
    const row = e.target.closest('.hours-row');
    row.classList.toggle('closed', e.target.checked);
    $$('input[type=time]', row).forEach((i) => { i.disabled = e.target.checked; });
  });
  $('#copy-monday').addEventListener('click', () => {
    const o = hoursForm.elements.open_0.value, c = hoursForm.elements.close_0.value, x = hoursForm.elements.closed_0.checked;
    for (let d = 1; d < 7; d++) {
      hoursForm.elements[`open_${d}`].value = o;
      hoursForm.elements[`close_${d}`].value = c;
      const cb = hoursForm.elements[`closed_${d}`];
      cb.checked = x;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
    toast('Copied Monday’s hours to every day. Remember to save.');
  });
  hoursForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = [...Array(7).keys()].map((d) => ({
      open_time: hoursForm.elements[`open_${d}`].value,
      close_time: hoursForm.elements[`close_${d}`].value,
      is_closed: hoursForm.elements[`closed_${d}`].checked,
    }));
    submitWith(hoursForm, hoursForm.querySelector('button[type=submit]'), async () => {
      const r = await api('PUT', '/admin/api/hours', body);
      await reload();
      return r;
    });
  });

  // ------------------------------------------------------------------ Account
  const pwForm = $('#password-form');
  pwForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = formToObject(pwForm);
    if (body.new_password !== body.confirm_password) {
      return showErrors(pwForm, { confirm_password: 'The two new passwords do not match.' });
    }
    delete body.confirm_password;
    submitWith(pwForm, pwForm.querySelector('button[type=submit]'), async () => {
      const r = await api('PUT', '/admin/api/account/password', body);
      pwForm.reset();
      return r;
    });
  });

  // ------------------------------------------------------------------ Init
  function renderAll() {
    renderItemFilters();
    renderItems();
    renderCategories();
    renderOffers();
    renderBanners();
    fillInfo();
    renderHours();
  }

  showTab();
  reload().catch((err) => {
    fail(err);
    $('#content').insertAdjacentHTML('afterbegin', '<div class="alert alert-error">Could not load your dashboard data. Please refresh the page.</div>');
  });

})();
