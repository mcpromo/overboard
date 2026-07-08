/* ===================== OREBOARD ===================== */

const TARIFFS = [
  { id: 't10',  views: 10000,  price: 400  },
  { id: 't50',  views: 50000,  price: 1450 },
  { id: 't100', views: 100000, price: 3750 },
  { id: 'custom', views: null, price: null },
];

function todayStr(){
  return new Date().toISOString().slice(0, 10);
}

function uid(){
  return Math.random().toString(36).slice(2, 10);
}

function detectPlatform(url){
  const u = url.toLowerCase();
  if(u.includes('tiktok.com')) return 'tiktok';
  if(u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
  return 'other';
}

function formatNumber(n){
  return new Intl.NumberFormat('ru-RU').format(Math.round(n || 0));
}
function formatRub(n){
  return formatNumber(n) + ' ₽';
}
function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
function escapeAttr(str){
  return String(str).replace(/"/g, '&quot;');
}

/* ---------------- firebase setup ---------------- */

let db = null;
let firebaseReady = false;

try{
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  firebaseReady = true;
}catch(e){
  console.error('Firebase init failed', e);
}

const projectsRef = firebaseReady ? db.collection('projects') : null;

let state = { projects: [] };

/* ---------------- pin gate ---------------- */

const pinOverlay = document.getElementById('pinOverlay');
const loadOverlay = document.getElementById('loadOverlay');
const pinForm = document.getElementById('pinForm');
const pinInput = document.getElementById('pinInput');
const pinError = document.getElementById('pinError');

function initGate(){
  const needsPin = typeof ACCESS_PIN === 'string' && ACCESS_PIN.length > 0;
  const unlocked = sessionStorage.getItem('oreboard_unlocked') === '1';
  if(needsPin && !unlocked){
    pinOverlay.hidden = false;
    pinInput.focus();
  }else{
    pinOverlay.hidden = true;
    startApp();
  }
}

pinForm.addEventListener('submit', e => {
  e.preventDefault();
  if(pinInput.value === ACCESS_PIN){
    sessionStorage.setItem('oreboard_unlocked', '1');
    pinOverlay.hidden = true;
    startApp();
  }else{
    pinError.hidden = false;
    pinInput.value = '';
    pinInput.focus();
  }
});

/* ---------------- firestore sync ---------------- */

function startApp(){
  if(!firebaseReady){
    loadOverlay.querySelector('p').textContent =
      'Firebase не настроен. Заполните firebase-config.js — см. README.';
    return;
  }
  projectsRef.onSnapshot(snapshot => {
    state.projects = snapshot.docs.map(doc => {
      const d = doc.data();
      return {
        id: doc.id,
        ...d,
        createdAt: d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : (d.createdAt || 0),
      };
    });
    loadOverlay.hidden = true;
    renderAll();
  }, err => {
    console.error(err);
    loadOverlay.querySelector('p').textContent =
      'Не удалось подключиться к базе. Проверьте firebase-config.js и правила доступа Firestore.';
  });
}

initGate();

/* ---------------- rendering ---------------- */

const els = {
  statEarned: document.getElementById('statEarned'),
  statClients: document.getElementById('statClients'),
  statOrders: document.getElementById('statOrders'),
  statViews: document.getElementById('statViews'),
  tariffRow: document.getElementById('tariffRow'),
  projectList: document.getElementById('projectList'),
  projectsCount: document.getElementById('projectsCount'),
  emptyState: document.getElementById('emptyState'),
  reminderBanner: document.getElementById('reminderBanner'),
  reminderText: document.getElementById('reminderText'),
};

function renderTariffs(){
  els.tariffRow.innerHTML = TARIFFS.filter(t => t.id !== 'custom').map(t => `
    <div class="tariff-card">
      <span class="tariff-views">${formatNumber(t.views)} просмотров</span>
      <span class="tariff-price mono">${formatRub(t.price)}</span>
      <span class="tariff-rate">${(t.price / (t.views/1000)).toFixed(2)} ₽ за 1000 просмотров</span>
    </div>
  `).join('') + `
    <div class="tariff-card">
      <span class="tariff-views">Свой вариант</span>
      <span class="tariff-price mono">по договорённости</span>
      <span class="tariff-rate">задайте цель и цену вручную при создании проекта</span>
    </div>
  `;
}

function renderStats(){
  const earned = state.projects.reduce((s, p) => s + (p.price || 0), 0);
  const activeClients = state.projects.filter(p => p.current < p.target).length;
  const orders = state.projects.length;
  const totalViews = state.projects.reduce((s, p) => s + (p.current || 0), 0);

  els.statEarned.textContent = formatRub(earned);
  els.statClients.textContent = formatNumber(activeClients);
  els.statOrders.textContent = formatNumber(orders);
  els.statViews.textContent = formatNumber(totalViews);
}

function progressSegments(pct){
  const segCount = 20;
  const filled = Math.round((Math.min(pct, 100) / 100) * segCount);
  let html = '';
  for(let i = 0; i < segCount; i++){
    const isFilled = i < filled;
    const over = pct > 100;
    html += `<span class="progress-seg${isFilled ? ' filled' : ''}${isFilled && over ? ' over' : ''}"></span>`;
  }
  return html;
}

function pluralProjects(n){
  const mod10 = n % 10, mod100 = n % 100;
  if(mod10 === 1 && mod100 !== 11) return 'проект';
  if([2,3,4].includes(mod10) && ![12,13,14].includes(mod100)) return 'проекта';
  return 'проектов';
}

function renderProjects(){
  const list = state.projects.slice().sort((a, b) => b.createdAt - a.createdAt);
  els.projectsCount.textContent = `${state.projects.length} ${pluralProjects(state.projects.length)}`;

  if(list.length === 0){
    els.projectList.innerHTML = '';
    els.emptyState.classList.add('show');
    return;
  }
  els.emptyState.classList.remove('show');

  els.projectList.innerHTML = list.map(p => {
    const pct = p.target > 0 ? (p.current / p.target) * 100 : 0;
    const done = p.current >= p.target;
    const platformBadge = p.platform === 'tiktok'
      ? '<span class="badge badge-tiktok">TikTok</span>'
      : p.platform === 'youtube'
        ? '<span class="badge badge-youtube">YouTube</span>'
        : '';

    return `
      <article class="project-card${done ? ' is-done' : ''}">
        <div class="project-top">
          <div class="project-info">
            <span class="project-name">${escapeHtml(p.name)}</span>
            <div class="project-meta">
              ${platformBadge}
              <span class="badge badge-price">${formatRub(p.price)}</span>
              ${done ? '<span class="badge badge-done">Цель достигнута</span>' : ''}
              <a href="${escapeAttr(p.link)}" target="_blank" rel="noopener">открыть видео →</a>
            </div>
          </div>
          <div class="project-actions">
            <button class="btn btn-primary btn-small" data-action="update" data-id="${p.id}">Обновить просмотры</button>
            <button class="btn btn-danger-ghost btn-small" data-action="delete" data-id="${p.id}">Удалить</button>
          </div>
        </div>
        <div class="progress-wrap">
          <div class="progress-track">${progressSegments(pct)}</div>
          <div class="progress-labels">
            <span>${formatNumber(p.current)} / ${formatNumber(p.target)} просмотров</span>
            <span class="pct">${Math.min(pct, 100).toFixed(1).replace('.0','')}%</span>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function renderAll(){
  renderTariffs();
  renderStats();
  renderProjects();
  populateTariffSelect();
  checkReminder();
}

/* ---------------- reminder ---------------- */

function checkReminder(){
  const today = todayStr();
  const stale = state.projects.filter(p => p.current < p.target && p.lastUpdated !== today);
  if(stale.length === 0 || sessionStorage.getItem('reminderDismissed') === today){
    els.reminderBanner.hidden = true;
    return;
  }
  els.reminderText.textContent = `Не обновлены сегодня: ${stale.map(p => p.name).join(', ')}.`;
  els.reminderBanner.hidden = false;
}

document.getElementById('reminderDismiss').addEventListener('click', () => {
  sessionStorage.setItem('reminderDismissed', todayStr());
  els.reminderBanner.hidden = true;
});

/* ---------------- new project modal ---------------- */

const projectModalOverlay = document.getElementById('projectModalOverlay');
const projectForm = document.getElementById('projectForm');
const fieldTariff = document.getElementById('fieldTariff');
const customTargetWrap = document.getElementById('customTargetWrap');
const customPriceWrap = document.getElementById('customPriceWrap');

function populateTariffSelect(){
  fieldTariff.innerHTML = TARIFFS.map(t => t.id === 'custom'
    ? `<option value="custom">Свой вариант</option>`
    : `<option value="${t.id}">${formatNumber(t.views)} просмотров — ${formatRub(t.price)}</option>`
  ).join('');
}

fieldTariff.addEventListener('change', () => {
  const isCustom = fieldTariff.value === 'custom';
  customTargetWrap.hidden = !isCustom;
  customPriceWrap.hidden = !isCustom;
});

function openProjectModal(){
  projectForm.reset();
  fieldTariff.value = TARIFFS[0].id;
  customTargetWrap.hidden = true;
  customPriceWrap.hidden = true;
  projectModalOverlay.hidden = false;
  document.getElementById('fieldName').focus();
}
function closeProjectModal(){ projectModalOverlay.hidden = true; }

document.getElementById('openNewProjectBtn').addEventListener('click', openProjectModal);
document.getElementById('emptyAddBtn').addEventListener('click', openProjectModal);
document.getElementById('closeProjectModal').addEventListener('click', closeProjectModal);
document.getElementById('cancelProjectModal').addEventListener('click', closeProjectModal);
projectModalOverlay.addEventListener('click', e => { if(e.target === projectModalOverlay) closeProjectModal(); });

projectForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = document.getElementById('fieldName').value.trim();
  const link = document.getElementById('fieldLink').value.trim();
  const startViews = Number(document.getElementById('fieldStartViews').value) || 0;
  const tariffId = fieldTariff.value;

  let target, price;
  if(tariffId === 'custom'){
    target = Number(document.getElementById('fieldCustomTarget').value) || 0;
    price = Number(document.getElementById('fieldCustomPrice').value) || 0;
  }else{
    const t = TARIFFS.find(t => t.id === tariffId);
    target = t.views;
    price = t.price;
  }
  if(!name || !link || target <= 0) return;

  const saveBtn = document.getElementById('saveProjectBtn');
  saveBtn.disabled = true;
  try{
    await projectsRef.add({
      name,
      link,
      platform: detectPlatform(link),
      target,
      current: startViews,
      price,
      tariffId,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      lastUpdated: todayStr(),
    });
    closeProjectModal();
  }catch(err){
    alert('Не удалось сохранить проект: ' + err.message);
  }finally{
    saveBtn.disabled = false;
  }
});

/* ---------------- update views modal ---------------- */

const updateModalOverlay = document.getElementById('updateModalOverlay');
const updateForm = document.getElementById('updateForm');
const updateVideoRowsEl = document.getElementById('updateVideoRows');
const addVideoRowBtn = document.getElementById('addVideoRowBtn');
const updateSumTotalEl = document.getElementById('updateSumTotal');
let updatingProjectId = null;
let updateRows = [];

function renderUpdateRows(focusLast){
  updateVideoRowsEl.innerHTML = updateRows.map((val, i) => `
    <div class="video-row">
      <span class="video-row-num">${i + 1}.</span>
      <input type="number" min="0" class="video-row-input" data-idx="${i}"
             value="${val === '' || val === null || val === undefined ? '' : val}"
             placeholder="просмотры видео ${i + 1}">
      <button type="button" class="video-row-remove" data-idx="${i}"
              aria-label="Удалить видео" ${updateRows.length <= 1 ? 'disabled' : ''}>×</button>
    </div>
  `).join('');
  updateSumDisplay();
  if(focusLast){
    const inputs = updateVideoRowsEl.querySelectorAll('.video-row-input');
    const last = inputs[inputs.length - 1];
    if(last) last.focus();
  }
}

function syncRowsFromDom(){
  const inputs = updateVideoRowsEl.querySelectorAll('.video-row-input');
  updateRows = Array.from(inputs).map(inp => inp.value);
}

function updateSumDisplay(){
  const inputs = updateVideoRowsEl.querySelectorAll('.video-row-input');
  let sum = 0;
  inputs.forEach(inp => { sum += Number(inp.value) || 0; });
  updateSumTotalEl.textContent = formatNumber(sum);
}

updateVideoRowsEl.addEventListener('input', e => {
  if(e.target.classList.contains('video-row-input')) updateSumDisplay();
});

updateVideoRowsEl.addEventListener('click', e => {
  const btn = e.target.closest('.video-row-remove');
  if(!btn || btn.disabled) return;
  syncRowsFromDom();
  const idx = Number(btn.dataset.idx);
  updateRows.splice(idx, 1);
  renderUpdateRows();
});

addVideoRowBtn.addEventListener('click', () => {
  syncRowsFromDom();
  updateRows.push('');
  renderUpdateRows(true);
});

function openUpdateModal(id){
  const p = state.projects.find(p => p.id === id);
  if(!p) return;
  updatingProjectId = id;
  document.getElementById('updateProjectName').textContent = p.name;
  updateRows = (Array.isArray(p.videoViews) && p.videoViews.length > 0)
    ? p.videoViews.map(String)
    : [String(p.current || '')];
  renderUpdateRows();
  updateModalOverlay.hidden = false;
  const firstInput = updateVideoRowsEl.querySelector('.video-row-input');
  if(firstInput) firstInput.focus();
}
function closeUpdateModal(){ updateModalOverlay.hidden = true; updatingProjectId = null; updateRows = []; }

document.getElementById('closeUpdateModal').addEventListener('click', closeUpdateModal);
document.getElementById('cancelUpdateModal').addEventListener('click', closeUpdateModal);
updateModalOverlay.addEventListener('click', e => { if(e.target === updateModalOverlay) closeUpdateModal(); });

updateForm.addEventListener('submit', async e => {
  e.preventDefault();
  if(!updatingProjectId) { closeUpdateModal(); return; }
  syncRowsFromDom();
  const nums = updateRows
    .map(v => String(v).trim())
    .filter(v => v !== '')
    .map(Number)
    .filter(n => Number.isFinite(n) && n >= 0);

  if(nums.length === 0){
    alert('Введите просмотры хотя бы для одного видео.');
    return;
  }
  const sum = nums.reduce((a, b) => a + b, 0);
  try{
    await projectsRef.doc(updatingProjectId).update({
      current: sum,
      videoViews: nums,
      lastUpdated: todayStr(),
    });
  }catch(err){
    alert('Не удалось сохранить: ' + err.message);
  }
  closeUpdateModal();
});

/* ---------------- project list actions (delegated) ---------------- */

els.projectList.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-action]');
  if(!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;

  if(action === 'update'){
    openUpdateModal(id);
  }else if(action === 'delete'){
    const p = state.projects.find(p => p.id === id);
    if(p && confirm(`Удалить проект «${p.name}»? Это удалит его у вас обоих без возможности восстановления.`)){
      try{
        await projectsRef.doc(id).delete();
      }catch(err){
        alert('Не удалось удалить: ' + err.message);
      }
    }
  }
});

/* ---------------- settings modal ---------------- */

const settingsModalOverlay = document.getElementById('settingsModalOverlay');

document.getElementById('openSettingsBtn').addEventListener('click', () => { settingsModalOverlay.hidden = false; });
document.getElementById('closeSettingsModal').addEventListener('click', () => { settingsModalOverlay.hidden = true; });
settingsModalOverlay.addEventListener('click', e => { if(e.target === settingsModalOverlay) settingsModalOverlay.hidden = true; });

document.getElementById('resetDataBtn').addEventListener('click', async () => {
  if(confirm('Удалить ВСЕ проекты у вас обоих без возможности восстановления?')){
    try{
      const snap = await projectsRef.get();
      const batch = db.batch();
      snap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
      settingsModalOverlay.hidden = true;
    }catch(err){
      alert('Не удалось сбросить данные: ' + err.message);
    }
  }
});
