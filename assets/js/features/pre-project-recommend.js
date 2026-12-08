/* 创建项目时按项目名称回填品线；正式系统由后端返回 Skill 结果。 */
(function () {
  const nameInput = document.getElementById('name');
  const lineInput = document.getElementById('formLine');
  const linePicker = document.getElementById('linePicker');
  const lineDropdown = document.getElementById('lineDropdown');
  const lineRoots = document.getElementById('lineRoots');
  const lineChildren = document.getElementById('lineChildren');
  const lineStatus = document.getElementById('lineStatus');
  const scenarioSelect = document.getElementById('scenarioSelect');
  const createButton = document.getElementById('createBtn');
  const simulation = window.productLineSkillSimulation;
  if (!nameInput || !lineInput || !linePicker || !lineStatus || !simulation) return;

  let catalog = [];
  let byCode = new Map();
  let activeRootCode = '';
  let selectionSource = '';
  let requestId = 0;
  let matchTimer = 0;
  let lastRequestedName = '';
  const simulatedMatchDelay = 12000;
  window.getProductLineRecommendations = name => simulation.recommend(name);

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function path(item) { return item.parentName + ' → ' + item.name; }
  function setStatus(message, tone) {
    lineStatus.textContent = message;
    lineStatus.className = 'line-status' + (tone ? ' ' + tone : '');
    lineStatus.hidden = !message;
  }
  function cancelPendingMatch() {
    requestId++;
    clearTimeout(matchTimer);
    matchTimer = 0;
    lastRequestedName = '';
  }
  function clearLine() {
    lineInput.value = '';
    linePicker.textContent = '请选择';
    linePicker.classList.remove('chosen', 'invalid', 'ai-filled');
    linePicker.setAttribute('aria-label', '选择归属品线');
    selectionSource = '';
    renderChildren();
  }
  function refreshCatalog() {
    const records = window.productLineSkillData?.records || [];
    const byId = new Map(records.map(record => [record.id, record]));
    catalog = records.filter(record => record.active === 1).map(record => {
      const parent = record.parent_id == null ? null : byId.get(record.parent_id);
      return {code: record.code, name: record.name, parentCode: parent?.code || null,
        parentName: parent?.name || null, isLeaf: record.is_leaf === 1};
    });
    byCode = new Map(catalog.map(item => [item.code, item]));
    if (lineInput.value && !byCode.has(lineInput.value)) clearLine();
    if (!activeRootCode || !byCode.has(activeRootCode)) {
      activeRootCode = catalog.find(item => !item.parentCode && !item.isLeaf)?.code || '';
    }
    renderRoots();
    renderChildren();
  }
  function renderRoots() {
    lineRoots.innerHTML = catalog.filter(item => !item.parentCode && !item.isLeaf).map(item =>
      '<button type="button" class="line-root ' + (item.code === activeRootCode ? 'active' : '') +
      '" data-code="' + escapeHtml(item.code) + '">' + escapeHtml(item.name) + '<span>›</span></button>'
    ).join('');
    lineRoots.querySelectorAll('.line-root').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation();
      activeRootCode = button.dataset.code;
      renderRoots();
      renderChildren();
    }));
  }
  function renderChildren() {
    const children = catalog.filter(item => item.parentCode === activeRootCode && item.isLeaf);
    lineChildren.innerHTML = children.length ? children.map(item =>
      '<button type="button" class="line-child ' + (item.code === lineInput.value ? 'selected' : '') +
      '" data-code="' + escapeHtml(item.code) + '">' + escapeHtml(item.name) + '</button>'
    ).join('') : '<div class="line-child-empty">暂无可选的二级品线</div>';
    lineChildren.querySelectorAll('.line-child').forEach(button => button.addEventListener('click', () => {
      cancelPendingMatch();
      if (choose(button.dataset.code, 'manual')) lastRequestedName = nameInput.value.trim();
      setStatus('', '');
    }));
  }
  function closeLineDropdown() {
    lineDropdown.hidden = true;
    linePicker.setAttribute('aria-expanded', 'false');
  }
  function choose(code, source) {
    const item = byCode.get(code);
    if (!item || !item.isLeaf || !item.parentCode || !byCode.has(item.parentCode)) return false;
    const keepDropdownOpen = source === 'ai' && !lineDropdown.hidden;
    lineInput.value = code;
    linePicker.textContent = path(item);
    linePicker.classList.add('chosen');
    linePicker.classList.remove('invalid', 'ai-filled');
    if (source === 'ai') linePicker.classList.add('ai-filled');
    linePicker.setAttribute('aria-label', (source === 'ai' ? 'AI 已推荐归属品线：' : '归属品线：') + path(item));
    if (!keepDropdownOpen) activeRootCode = item.parentCode;
    selectionSource = source;
    if (!keepDropdownOpen) renderRoots();
    renderChildren();
    if (!keepDropdownOpen) closeLineDropdown();
    return true;
  }
  function syncScenarioSelect() {
    const value = nameInput.value.trim();
    scenarioSelect.value = Array.from(scenarioSelect.options).some(option => option.value === value) ? value : '';
  }
  function recommend() {
    const query = nameInput.value.trim();
    if (!query) {
      setStatus('', '');
      return;
    }
    if (query === lastRequestedName) return;
    cancelPendingMatch();
    const currentRequest = requestId;
    lastRequestedName = query;
    refreshCatalog();
    setStatus('正在匹配品线，请稍候…', 'loading');
    matchTimer = setTimeout(() => {
      matchTimer = 0;
      if (currentRequest !== requestId || nameInput.value.trim() !== query) return;
      const result = simulation.recommend(query);
      if (result.status === 'SUCCESS' && result.recommendations.length === 1) {
        if (choose(result.recommendations[0].line_code, 'ai')) {
          setStatus('✧ 默认品线由 AI 根据项目名称匹配，可手动调整。', 'success');
          return;
        }
        setStatus('品线配置异常，请手动选择', 'neutral');
        return;
      }
      if (selectionSource === 'ai') clearLine();
      if (result.status === 'NEED_MANUAL_REVIEW') setStatus('需人工确认，请手动选择品线', 'review');
      else if (result.status === 'NO_MATCH') setStatus('暂无匹配品线，请手动选择', 'neutral');
      else if (result.status === 'CONFIG_ERROR') setStatus('品线配置异常，请手动选择', 'neutral');
      else setStatus('请先填写项目名称', 'neutral');
    }, simulatedMatchDelay);
  }

  linePicker.addEventListener('click', () => {
    refreshCatalog();
    if (lineInput.value && byCode.has(lineInput.value)) activeRootCode = byCode.get(lineInput.value).parentCode;
    renderRoots();
    renderChildren();
    lineDropdown.hidden = !lineDropdown.hidden;
    linePicker.setAttribute('aria-expanded', String(!lineDropdown.hidden));
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.line-picker-wrap')) closeLineDropdown();
  });
  scenarioSelect.addEventListener('change', () => {
    nameInput.value = scenarioSelect.value;
    nameInput.dispatchEvent(new Event('input', {bubbles: true}));
    if (scenarioSelect.value) recommend();
    else nameInput.focus();
  });
  nameInput.addEventListener('input', () => {
    cancelPendingMatch();
    if (lineInput.value) clearLine();
    setStatus('', '');
    syncScenarioSelect();
  });
  nameInput.addEventListener('blur', () => {
    if (nameInput.value.trim()) recommend();
  });
  createButton.addEventListener('click', () => {
    cancelPendingMatch();
    refreshCatalog();
    clearLine();
    closeLineDropdown();
    syncScenarioSelect();
    setStatus('', '');
    if (nameInput.value.trim()) recommend();
  });
  const requiredFields = [nameInput, document.getElementById('grade'), document.getElementById('group'), document.getElementById('department')].filter(Boolean);
  requiredFields.forEach(field => {
    const clearInvalid = () => field.classList.remove('invalid');
    field.addEventListener('input', clearInvalid);
    field.addEventListener('change', clearInvalid);
  });
  document.getElementById('form').addEventListener('submit', event => {
    const lineValid = Boolean(lineInput.value && byCode.get(lineInput.value)?.isLeaf);
    const emptyField = requiredFields.find(field => !String(field.value ?? '').trim());
    if (lineValid && !emptyField) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (emptyField) {
      emptyField.classList.add('invalid');
      emptyField.focus();
    }
    if (!lineValid) {
      linePicker.textContent = '请选择二级品线';
      linePicker.classList.add('invalid');
      if (!emptyField) linePicker.focus();
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeLineDropdown();
  });
  refreshCatalog();
})();
