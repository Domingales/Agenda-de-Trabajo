/* Agenda Trabajo - lógica principal (sin frameworks)
   - Persistencia: localStorage
   - Fotos: DataURL (base64)
   - Import/export: JSON
   - Impresión: selección o filtro
*/
(() => {
  'use strict';

  const LS_KEY = 'agendaTrabajo.v1.data';
  const LS_THEME = 'agendaTrabajo.v1.theme';

  /** @type {Array<Task>} */
  let tasks = [];
  /** @type {Set<string>} */
  let selection = new Set();

  /** UI */
  const el = (id) => document.getElementById(id);
  const listEl = el('list');
  const toastEl = el('toast');

  const recordModal = el('recordModal');
  const backupModal = el('backupModal');
  const settingsModal = el('settingsModal');

  // Search / filters
  const searchPanel = el('searchPanel');
  const qEl = el('q');
  const statusFilterEl = el('statusFilter');
  const sortByEl = el('sortBy');
  const dateFieldEl = el('dateField');
  const dateFromEl = el('dateFrom');
  const dateToEl = el('dateTo');
  const selectAllEl = el('selectAll');
  const countInfoEl = el('countInfo');

  // Record form fields
  const recordForm = el('recordForm');
  const recordTitleEl = el('recordTitle');
  const recordIdEl = el('recordId');
  const fechaNotaEl = el('fechaNota');
  const fechaLimiteEl = el('fechaLimite');
  const poblacionEl = el('poblacion');
  const ubicacionEl = el('ubicacion');
  const ubicacionInternaEl = el('ubicacionInterna');
  const notaEl = el('nota');
  const pendienteEl = el('pendiente');
  const realizadoEl = el('realizado');
  const fotosInputEl = el('fotosInput');
  const photoGridEl = el('photoGrid');

  // Record buttons
  const btnDeleteEl = el('btnDelete');
  const btnCancelEl = el('btnCancel');
  const btnGPS = el('btnGPS');

  // Backup fields
  const exportAreaEl = el('exportArea');
  const importAreaEl = el('importArea');
  const importFileEl = el('importFile');

  // Buttons
  el('btnNew').addEventListener('click', () => openRecordModal());
  el('fabNew').addEventListener('click', () => openRecordModal());
  el('btnSearch').addEventListener('click', () => {
    searchPanel.hidden = !searchPanel.hidden;
    if (!searchPanel.hidden) qEl.focus();
  });
  el('btnBackup').addEventListener('click', () => openModal(backupModal));
  el('btnSettings').addEventListener('click', () => openModal(settingsModal));

  el('recordClose').addEventListener('click', () => closeModal(recordModal));
  el('backupClose').addEventListener('click', () => closeModal(backupModal));
  el('settingsClose').addEventListener('click', () => closeModal(settingsModal));
  el('backupOk').addEventListener('click', () => closeModal(backupModal));
  el('settingsOk').addEventListener('click', () => closeModal(settingsModal));

  // Filters events
  [qEl, statusFilterEl, sortByEl, dateFieldEl, dateFromEl, dateToEl].forEach(x => {
    x.addEventListener('input', () => { render(); });
    x.addEventListener('change', () => { render(); });
  });
  el('btnClearFilters').addEventListener('click', () => {
    qEl.value = '';
    statusFilterEl.value = 'all';
    sortByEl.value = 'updated_desc';
    dateFieldEl.value = 'none';
    dateFromEl.value = '';
    dateToEl.value = '';
    render();
  });

  // Selection
  selectAllEl.addEventListener('change', () => {
    const visible = getVisibleTasks();
    if (selectAllEl.checked) {
      visible.forEach(t => selection.add(t.id));
    } else {
      visible.forEach(t => selection.delete(t.id));
    }
    renderSelectionMeta();
    renderListOnly(); // keep list selection in sync
  });

  // Print buttons
  el('btnPrintSelected').addEventListener('click', () => printTasks(getSelectedTasks(), 'Selección'));
  el('btnPrintFiltered').addEventListener('click', () => printTasks(getVisibleTasks(), 'Filtro'));
  el('btnPrintFromBackupSelected').addEventListener('click', () => printTasks(getSelectedTasks(), 'Selección'));
  el('btnPrintFromBackupFiltered').addEventListener('click', () => printTasks(getVisibleTasks(), 'Filtro'));

  // Record form status mutual exclusion
  pendienteEl.addEventListener('change', () => {
    if (pendienteEl.checked) realizadoEl.checked = false;
  });
  realizadoEl.addEventListener('change', () => {
    if (realizadoEl.checked) pendienteEl.checked = false;
  });

  // GPS fill
  btnGPS.addEventListener('click', async () => {
    if (!navigator.geolocation) {
      toast('GPS no disponible en este navegador');
      return;
    }
    toast('Solicitando GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lon = pos.coords.longitude.toFixed(6);
        ubicacionEl.value = `${lat},${lon}`;
        toast('Ubicación GPS añadida');
      },
      (err) => {
        toast('No se pudo obtener GPS');
        console.warn(err);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });

  // Photos input
  fotosInputEl.addEventListener('change', async () => {
    const files = Array.from(fotosInputEl.files || []);
    if (!files.length) return;

    const current = getDraftPhotos();
    const newPhotos = [];
    for (const file of files) {
      try {
        const dataUrl = await fileToDataUrl(file);
        newPhotos.push({ id: uid(), dataUrl, name: file.name || 'foto' });
      } catch (e) {
        console.error(e);
        toast('Error leyendo una foto');
      }
    }
    setDraftPhotos([...current, ...newPhotos]);
    renderPhotoGrid(getDraftPhotos());
    fotosInputEl.value = '';
  });

  // Record cancel
  btnCancelEl.addEventListener('click', () => closeModal(recordModal));

  // Record delete
  btnDeleteEl.addEventListener('click', () => {
    const id = recordIdEl.value;
    if (!id) return;
    const ok = confirm('¿Borrar este registro?');
    if (!ok) return;
    tasks = tasks.filter(t => t.id !== id);
    selection.delete(id);
    save();
    closeModal(recordModal);
    render();
    toast('Registro borrado');
  });

  // Record save (submit)
  recordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const draft = getRecordDraft();
    if (!draft.nota && !draft.poblacion && !draft.ubicacion && !draft.ubicacionInterna) {
      const ok = confirm('No has escrito nota ni datos. ¿Guardar igualmente?');
      if (!ok) return;
    }

    const now = new Date().toISOString();
    if (draft.id) {
      const idx = tasks.findIndex(t => t.id === draft.id);
      if (idx >= 0) {
        tasks[idx] = { ...tasks[idx], ...draft, updatedAt: now };
      } else {
        tasks.unshift({ ...draft, createdAt: now, updatedAt: now });
      }
      toast('Registro actualizado');
    } else {
      const id = uid();
      tasks.unshift({ ...draft, id, createdAt: now, updatedAt: now });
      toast('Registro creado');
    }
    save();
    closeModal(recordModal);
    render();
  });

  // Backup actions
  el('btnExportToText').addEventListener('click', () => {
    exportAreaEl.value = exportJSON();
    toast('JSON generado');
  });

  el('btnCopyJSON').addEventListener('click', async () => {
    const txt = exportAreaEl.value || exportJSON();
    exportAreaEl.value = txt;
    try {
      await navigator.clipboard.writeText(txt);
      toast('JSON copiado');
    } catch {
      exportAreaEl.select();
      document.execCommand('copy');
      toast('JSON copiado (modo compatible)');
    }
  });

  el('btnDownloadJSON').addEventListener('click', () => {
    const txt = exportAreaEl.value || exportJSON();
    exportAreaEl.value = txt;
    const blob = new Blob([txt], { type: 'application/json' });
    const a = document.createElement('a');
    const ts = new Date().toISOString().replaceAll(':','-');
    a.href = URL.createObjectURL(blob);
    a.download = `agenda-trabajo-backup-${ts}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Fichero JSON creado');
  });

  el('btnImportFromText').addEventListener('click', () => {
    const txt = importAreaEl.value.trim();
    if (!txt) { toast('Pega un JSON primero'); return; }
    importJSON(txt);
  });

  importFileEl.addEventListener('change', async () => {
    const f = (importFileEl.files || [])[0];
    if (!f) return;
    try {
      const txt = await f.text();
      importAreaEl.value = txt;
      importJSON(txt);
    } catch (e) {
      console.error(e);
      toast('No se pudo leer el fichero');
    } finally {
      importFileEl.value = '';
    }
  });

  el('btnSample').addEventListener('click', () => {
    importAreaEl.value = JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks: [{
        id: 'demo-1',
        fechaNota: todayISO(),
        fechaLimite: '',
        poblacion: 'Madrid',
        ubicacion: '40.416775,-3.703790',
        ubicacionInterna: 'Portal A · 2ºB',
        nota: 'Ejemplo de tarea\n- Puedes marcar como realizada\n- Puedes adjuntar fotos',
        pendiente: true,
        realizado: false,
        fotos: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }]
    }, null, 2);
    toast('Ejemplo pegado');
  });

  // Theme tiles
  document.querySelectorAll('.theme-tile').forEach(btn => {
    btn.addEventListener('click', () => {
      const theme = btn.getAttribute('data-theme');
      setTheme(theme);
      toast(`Tema: ${theme}`);
    });
  });

  // Service worker (optional)
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Init
  load();
  ensureDefaultTheme();
  render();

  // -----------------------
  // Data types & helpers
  // -----------------------
  /**
   * @typedef {Object} Task
   * @property {string} id
   * @property {string} fechaNota
   * @property {string} fechaLimite
   * @property {string} poblacion
   * @property {string} ubicacion
   * @property {string} ubicacionInterna
   * @property {string} nota
   * @property {boolean} pendiente
   * @property {boolean} realizado
   * @property {Array<{id:string,dataUrl:string,name?:string}>} fotos
   * @property {string} createdAt
   * @property {string} updatedAt
   */

  function uid(){
    return 't_' + Math.random().toString(16).slice(2) + '_' + Date.now().toString(16);
  }

  function toast(msg){
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 1700);
  }

  function openModal(d){
    try { d.showModal(); } catch { d.setAttribute('open',''); }
  }
  function closeModal(d){
    try { d.close(); } catch { d.removeAttribute('open'); }
  }

  function save(){
    const payload = {
      version: 1,
      savedAt: new Date().toISOString(),
      tasks
    };
    localStorage.setItem(LS_KEY, JSON.stringify(payload));
  }

  function load(){
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) { tasks = []; return; }
    try{
      const obj = JSON.parse(raw);
      tasks = Array.isArray(obj?.tasks) ? sanitizeTasks(obj.tasks) : [];
    } catch {
      tasks = [];
    }
  }

  function sanitizeTasks(arr){
    return arr.map(t => ({
      id: String(t.id || uid()),
      fechaNota: toISODate(t.fechaNota || ''),
      fechaLimite: toISODate(t.fechaLimite || ''),
      poblacion: String(t.poblacion || ''),
      ubicacion: String(t.ubicacion || ''),
      ubicacionInterna: String(t.ubicacionInterna || ''),
      nota: String(t.nota || ''),
      pendiente: Boolean(t.pendiente ?? (!t.realizado)),
      realizado: Boolean(t.realizado),
      fotos: Array.isArray(t.fotos) ? t.fotos.filter(p => p && p.dataUrl).map(p => ({
        id: String(p.id || uid()),
        dataUrl: String(p.dataUrl),
        name: p.name ? String(p.name) : 'foto'
      })) : [],
      createdAt: String(t.createdAt || new Date().toISOString()),
      updatedAt: String(t.updatedAt || new Date().toISOString()),
    })).sort((a,b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  function toISODate(v){
    if (!v) return '';
    // allow already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const d = new Date(v);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0,10);
  }

  function todayISO(){
    return new Date().toISOString().slice(0,10);
  }

  function exportJSON(){
    return JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      tasks
    }, null, 2);
  }

  function importJSON(txt){
    let obj;
    try{
      obj = JSON.parse(txt);
    } catch {
      toast('JSON inválido');
      return;
    }
    const incoming = Array.isArray(obj?.tasks) ? sanitizeTasks(obj.tasks) : null;
    if (!incoming) { toast('JSON sin "tasks"'); return; }
    const ok = confirm(`Importar ${incoming.length} registros y REEMPLAZAR los actuales (${tasks.length})?`);
    if (!ok) return;
    tasks = incoming;
    selection = new Set();
    save();
    render();
    closeModal(backupModal);
    toast('Importación completada');
  }

  async function fileToDataUrl(file){
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('FileReader error'));
      r.onload = () => resolve(String(r.result));
      r.readAsDataURL(file);
    });
  }

  // -----------------------
  // Record modal
  // -----------------------
  /** @type {Array<{id:string,dataUrl:string,name?:string}>} */
  let draftPhotos = [];

  function getDraftPhotos(){ return draftPhotos; }
  function setDraftPhotos(p){ draftPhotos = p; }

  function openRecordModal(task){
    const editing = Boolean(task);
    recordTitleEl.textContent = editing ? 'Editar registro' : 'Nuevo registro';
    recordIdEl.value = editing ? task.id : '';
    fechaNotaEl.value = editing ? (task.fechaNota || '') : todayISO();
    fechaLimiteEl.value = editing ? (task.fechaLimite || '') : '';
    poblacionEl.value = editing ? (task.poblacion || '') : '';
    ubicacionEl.value = editing ? (task.ubicacion || '') : '';
    ubicacionInternaEl.value = editing ? (task.ubicacionInterna || '') : '';
    notaEl.value = editing ? (task.nota || '') : '';
    pendienteEl.checked = editing ? Boolean(task.pendiente) : true;
    realizadoEl.checked = editing ? Boolean(task.realizado) : false;

    // enforce mutual
    if (realizadoEl.checked) pendienteEl.checked = false;
    if (pendienteEl.checked) realizadoEl.checked = false;

    setDraftPhotos(editing ? (task.fotos || []).map(p => ({...p})) : []);
    renderPhotoGrid(getDraftPhotos());

    btnDeleteEl.hidden = !editing;
    openModal(recordModal);
  }

  function getRecordDraft(){
    // If both unchecked, default to pendiente
    const pendiente = Boolean(pendienteEl.checked || (!pendienteEl.checked && !realizadoEl.checked));
    const realizado = Boolean(realizadoEl.checked);
    return {
      id: recordIdEl.value || '',
      fechaNota: fechaNotaEl.value || '',
      fechaLimite: fechaLimiteEl.value || '',
      poblacion: poblacionEl.value.trim(),
      ubicacion: ubicacionEl.value.trim(),
      ubicacionInterna: ubicacionInternaEl.value.trim(),
      nota: notaEl.value.trim(),
      pendiente: realizado ? false : pendiente,
      realizado,
      fotos: getDraftPhotos()
    };
  }

  function renderPhotoGrid(photos){
    if (!photos || !photos.length) {
      photoGridEl.innerHTML = '<div class="hint">Sin fotos</div>';
      return;
    }
    photoGridEl.innerHTML = '';
    photos.forEach(p => {
      const wrap = document.createElement('div');
      wrap.className = 'photo-item';
      wrap.innerHTML = `
        <img src="${escapeAttr(p.dataUrl)}" alt="foto" />
        <div class="photo-actions">
          <button class="btn btn-secondary small-btn" type="button" data-action="view">Ver</button>
          <button class="btn btn-secondary small-btn danger-text" type="button" data-action="remove">Quitar</button>
        </div>
      `;
      wrap.querySelector('[data-action="remove"]').addEventListener('click', () => {
        setDraftPhotos(getDraftPhotos().filter(x => x.id !== p.id));
        renderPhotoGrid(getDraftPhotos());
      });
      wrap.querySelector('[data-action="view"]').addEventListener('click', () => {
        openImagePreview(p.dataUrl);
      });
      photoGridEl.appendChild(wrap);
    });
  }

  function openImagePreview(dataUrl){
    const w = window.open('', '_blank');
    if (!w) { toast('Permite popups para ver la foto'); return; }
    w.document.write(`
      <!doctype html>
      <html><head><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Foto</title>
      <style>
        body{margin:0;background:#111;color:#fff;display:grid;place-items:center;height:100vh}
        img{max-width:100vw;max-height:100vh}
      </style>
      </head><body>
        <img src="${dataUrl}" alt="foto"/>
      </body></html>
    `);
    w.document.close();
  }

  function escapeAttr(s){
    return String(s).replaceAll('"', '&quot;');
  }

  // -----------------------
  // Rendering
  // -----------------------
  function render(){
    renderSelectionMeta();
    renderListOnly();
  }

  function renderSelectionMeta(){
    const visible = getVisibleTasks();
    const selectedVisible = visible.filter(t => selection.has(t.id)).length;

    // keep select-all state correct
    if (!visible.length) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
    } else if (selectedVisible === 0) {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = false;
    } else if (selectedVisible === visible.length) {
      selectAllEl.checked = true;
      selectAllEl.indeterminate = false;
    } else {
      selectAllEl.checked = false;
      selectAllEl.indeterminate = true;
    }

    const total = tasks.length;
    const shown = visible.length;
    const selectedTotal = selection.size;
    countInfoEl.textContent = `${shown}/${total} · Selección: ${selectedTotal}`;
  }

  function renderListOnly(){
    const visible = getVisibleTasks();
    listEl.innerHTML = '';

    if (!visible.length){
      const empty = document.createElement('div');
      empty.className = 'panel';
      empty.innerHTML = `
        <div style="font-weight:900;margin-bottom:6px;">Sin resultados</div>
        <div class="hint">Crea un “Nuevo registro” o cambia el filtro/búsqueda.</div>
      `;
      listEl.appendChild(empty);
      return;
    }

    for (const t of visible) {
      const card = document.createElement('article');
      card.className = 'card';

      const chips = [];
      if (t.pendiente) chips.push(`<span class="chip danger">Pendiente</span>`);
      if (t.realizado) chips.push(`<span class="chip ok">Realizado</span>`);
      if (t.fechaLimite) chips.push(`<span class="chip brand">Límite: ${fmtDate(t.fechaLimite)}</span>`);
      if (t.fechaNota) chips.push(`<span class="chip">Nota: ${fmtDate(t.fechaNota)}</span>`);

      const thumbHtml = (t.fotos || []).slice(0,6).map(p => `
        <div class="thumb" title="foto">
          <img src="${escapeAttr(p.dataUrl)}" alt="foto"/>
        </div>
      `).join('');

      const summary = summarize(t);

      card.innerHTML = `
        <div class="card-head">
          <div>
            <div class="card-title">
              <label class="checkbox" title="Seleccionar">
                <input type="checkbox" data-select="${t.id}" ${selection.has(t.id) ? 'checked' : ''} />
                <span>${escapeHTML(summary.title)}</span>
              </label>
            </div>
            <div class="chips">${chips.join('')}</div>
          </div>
          <button class="icon-btn" type="button" data-edit="${t.id}" aria-label="Editar">✎</button>
        </div>

        <div class="card-body">
          <div class="kv">
            ${t.poblacion ? `<span><b>Población:</b> ${escapeHTML(t.poblacion)}</span>` : ''}
            ${t.ubicacion ? `<span><b>Ubicación:</b> ${escapeHTML(t.ubicacion)}</span>` : ''}
            ${t.ubicacionInterna ? `<span><b>Interna:</b> ${escapeHTML(t.ubicacionInterna)}</span>` : ''}
          </div>
          ${t.nota ? `<div class="note">${escapeHTML(t.nota)}</div>` : `<div class="hint">Sin nota</div>`}
          ${(t.fotos && t.fotos.length) ? `<div class="thumb-row">${thumbHtml}</div>` : ''}
        </div>

        <div class="card-actions">
          <div class="actions-left">
            <button class="btn btn-secondary small-btn" type="button" data-toggle="pendiente" data-id="${t.id}">
              ${t.pendiente ? 'Marcar NO pendiente' : 'Marcar Pendiente'}
            </button>
            <button class="btn btn-secondary small-btn" type="button" data-toggle="realizado" data-id="${t.id}">
              ${t.realizado ? 'Marcar NO realizado' : 'Marcar Realizado'}
            </button>
          </div>
          <div class="actions-right">
            <button class="btn btn-secondary small-btn" type="button" data-viewphotos="${t.id}" ${(!t.fotos || !t.fotos.length) ? 'disabled' : ''}>Fotos</button>
            <button class="btn btn-secondary small-btn danger-text" type="button" data-delete="${t.id}">Borrar</button>
          </div>
        </div>
      `;

      // Wire events
      card.querySelector('[data-edit]').addEventListener('click', () => openRecordModal(t));
      const sel = card.querySelector('[data-select]');
      sel.addEventListener('change', () => {
        if (sel.checked) selection.add(t.id); else selection.delete(t.id);
        renderSelectionMeta();
      });

      card.querySelectorAll('[data-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          toggleStatus(t.id, btn.getAttribute('data-toggle'));
        });
      });

      card.querySelector('[data-delete]').addEventListener('click', () => {
        const ok = confirm('¿Borrar este registro?');
        if (!ok) return;
        tasks = tasks.filter(x => x.id !== t.id);
        selection.delete(t.id);
        save();
        render();
        toast('Registro borrado');
      });

      card.querySelector('[data-viewphotos]').addEventListener('click', () => {
        if (!t.fotos || !t.fotos.length) return;
        openGallery(t);
      });

      listEl.appendChild(card);
    }
  }

  function summarize(t){
    const titleParts = [];
    if (t.poblacion) titleParts.push(t.poblacion);
    if (t.ubicacionInterna) titleParts.push(t.ubicacionInterna);
    const title = titleParts.length ? titleParts.join(' · ') : (t.nota ? t.nota.split(/\n/)[0].slice(0,50) : 'Registro');
    return { title };
  }

  function escapeHTML(s){
    return String(s)
      .replaceAll('&','&amp;')
      .replaceAll('<','&lt;')
      .replaceAll('>','&gt;');
  }

  function fmtDate(iso){
    // iso YYYY-MM-DD
    if (!iso) return '';
    const [y,m,d] = iso.split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
  }

  function toggleStatus(id, which){
    const idx = tasks.findIndex(t => t.id === id);
    if (idx < 0) return;
    const t = tasks[idx];
    const now = new Date().toISOString();

    if (which === 'pendiente') {
      const newVal = !t.pendiente;
      t.pendiente = newVal;
      if (newVal) t.realizado = false;
    } else if (which === 'realizado') {
      const newVal = !t.realizado;
      t.realizado = newVal;
      if (newVal) t.pendiente = false;
      else if (!t.pendiente) t.pendiente = true; // if both false, default to pending
    }
    t.updatedAt = now;
    save();
    render();
  }

  function getVisibleTasks(){
    const query = (qEl.value || '').trim().toLowerCase();
    const status = statusFilterEl.value;
    const sortBy = sortByEl.value;
    const dateField = dateFieldEl.value;
    const from = dateFromEl.value;
    const to = dateToEl.value;

    let out = tasks.slice();

    // status filter
    if (status === 'pending') out = out.filter(t => t.pendiente && !t.realizado);
    if (status === 'done') out = out.filter(t => t.realizado);

    // text query
    if (query) {
      out = out.filter(t => {
        const hay = [
          t.nota, t.poblacion, t.ubicacion, t.ubicacionInterna,
          t.fechaNota, t.fechaLimite
        ].join(' ').toLowerCase();
        return hay.includes(query);
      });
    }

    // date filter
    if (dateField !== 'none' && (from || to)) {
      out = out.filter(t => {
        const v = (t[dateField] || '');
        if (!v) return false;
        if (from && v < from) return false;
        if (to && v > to) return false;
        return true;
      });
    }

    // sorting
    out.sort((a,b) => {
      switch (sortBy) {
        case 'limit_asc': return (a.fechaLimite || '9999-12-31').localeCompare(b.fechaLimite || '9999-12-31');
        case 'limit_desc': return (b.fechaLimite || '').localeCompare(a.fechaLimite || '');
        case 'note_asc': return (a.fechaNota || '9999-12-31').localeCompare(b.fechaNota || '9999-12-31');
        case 'note_desc': return (b.fechaNota || '').localeCompare(a.fechaNota || '');
        case 'updated_desc':
        default: return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      }
    });

    return out;
  }

  function getSelectedTasks(){
    const byId = new Map(tasks.map(t => [t.id, t]));
    const arr = [];
    for (const id of selection) {
      const t = byId.get(id);
      if (t) arr.push(t);
    }
    // preserve current visible order as much as possible
    const visibleOrder = getVisibleTasks().map(t => t.id);
    arr.sort((a,b) => visibleOrder.indexOf(a.id) - visibleOrder.indexOf(b.id));
    return arr;
  }

  // -----------------------
  // Print
  // -----------------------
  function printTasks(arr, label){
    if (!arr || !arr.length){
      toast('No hay registros para imprimir');
      return;
    }
    const htmlCards = arr.map(t => {
      const chips = [
        t.pendiente ? '<span class="chip">Pendiente</span>' : '',
        t.realizado ? '<span class="chip">Realizado</span>' : '',
        t.fechaNota ? `<span class="chip">Nota: ${fmtDate(t.fechaNota)}</span>` : '',
        t.fechaLimite ? `<span class="chip">Límite: ${fmtDate(t.fechaLimite)}</span>` : ''
      ].filter(Boolean).join('');

      const photos = (t.fotos || []).slice(0,8).map(p => `<img src="${p.dataUrl}" alt="foto" />`).join('');

      const lines = [
        t.poblacion ? `<div><b>Población:</b> ${escapeHTML(t.poblacion)}</div>` : '',
        t.ubicacion ? `<div><b>Ubicación:</b> ${escapeHTML(t.ubicacion)}</div>` : '',
        t.ubicacionInterna ? `<div><b>Interna:</b> ${escapeHTML(t.ubicacionInterna)}</div>` : '',
      ].filter(Boolean).join('');

      return `
        <div class="p-card">
          <div class="p-head">
            <div class="p-title">${escapeHTML(summarize(t).title)}</div>
            <div class="p-chips">${chips}</div>
          </div>
          <div class="p-body">
            ${lines ? `<div class="p-kv">${lines}</div>` : ''}
            ${t.nota ? `<pre class="p-note">${escapeHTML(t.nota)}</pre>` : ''}
            ${photos ? `<div class="p-photos">${photos}</div>` : ''}
          </div>
        </div>
      `;
    }).join('');

    const w = window.open('', '_blank');
    if (!w) { toast('Permite popups para imprimir'); return; }

    const title = `Agenda Trabajo · ${label} · ${new Date().toLocaleString()}`;
    w.document.write(`
      <!doctype html>
      <html lang="es"><head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${escapeHTML(title)}</title>
      <style>
        *{box-sizing:border-box}
        body{margin:20px;font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial;color:#111}
        h1{font-size:16px;margin:0 0 12px}
        .grid{display:grid;grid-template-columns:1fr;gap:12px}
        @media (min-width: 900px){.grid{grid-template-columns:1fr 1fr}}
        .p-card{border:1px solid #ddd;border-radius:14px;padding:12px;break-inside:avoid}
        .p-title{font-weight:800}
        .p-chips{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}
        .chip{border:1px solid #ddd;border-radius:999px;padding:4px 8px;font-size:12px}
        .p-kv{margin-top:10px;font-size:12px;color:#222}
        .p-kv b{color:#000}
        .p-note{margin-top:10px;white-space:pre-wrap;font-family:inherit;background:#fafafa;border:1px solid #eee;border-radius:12px;padding:10px;font-size:13px}
        .p-photos{margin-top:10px;display:flex;flex-wrap:wrap;gap:8px}
        .p-photos img{width:120px;height:120px;object-fit:cover;border-radius:12px;border:1px solid #eee}
        @media print{
          body{margin:0}
          h1{margin:0 0 10px}
        }
      </style>
      </head><body>
        <h1>${escapeHTML(title)}</h1>
        <div class="grid">${htmlCards}</div>
        <script>window.onload=()=>{window.print();}</script>
      </body></html>
    `);
    w.document.close();
  }

  // -----------------------
  // Gallery
  // -----------------------
  function openGallery(t){
    const w = window.open('', '_blank');
    if (!w) { toast('Permite popups para ver fotos'); return; }
    const photos = (t.fotos || []).map(p => `<figure><img src="${p.dataUrl}" alt="foto"/><figcaption>${escapeHTML(p.name||'foto')}</figcaption></figure>`).join('');
    w.document.write(`
      <!doctype html><html lang="es"><head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Fotos · ${escapeHTML(summarize(t).title)}</title>
      <style>
        body{margin:0;background:#0b0f19;color:#fff;font-family:system-ui}
        header{position:sticky;top:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(10px);padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.15)}
        h1{margin:0;font-size:14px}
        .grid{padding:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
        @media (min-width:900px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
        figure{margin:0;border:1px solid rgba(255,255,255,0.16);border-radius:16px;overflow:hidden;background:rgba(255,255,255,0.06)}
        img{width:100%;height:180px;object-fit:cover;display:block}
        figcaption{padding:8px 10px;font-size:12px;color:rgba(255,255,255,0.78)}
      </style>
      </head><body>
        <header><h1>Fotos · ${escapeHTML(summarize(t).title)}</h1></header>
        <div class="grid">${photos || '<div style="padding:12px">Sin fotos</div>'}</div>
      </body></html>
    `);
    w.document.close();
  }

  // -----------------------
  // Theme
  // -----------------------
  function ensureDefaultTheme(){
    const saved = localStorage.getItem(LS_THEME) || 'NEGRO';
    setTheme(saved);
  }

  function setTheme(theme){
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(LS_THEME, theme);
    // update meta theme-color for nicer mobile UI
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const map = {
        BLANCO: '#f6f8fc',
        NEGRO: '#06070b',
        VERDE: '#06130d',
        AMARILLO: '#121005',
        ROJO: '#150607'
      };
      meta.setAttribute('content', map[theme] || '#0b0f19');
    }
  }
})();
