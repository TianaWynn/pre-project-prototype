/* 预立项弹窗的品线推荐交互；正式系统由后端提供推荐结果。 */
(function () {
  let catalog = [];
  let byCode = new Map();
  const nameInput = document.getElementById('name');
  const lineInput = document.getElementById('formLine');
  const linePicker = document.getElementById('linePicker');
  const lineDropdown = document.getElementById('lineDropdown');
  const lineRoots = document.getElementById('lineRoots');
  const lineChildren = document.getElementById('lineChildren');
  const recommendBox = document.getElementById('recommendBox');
  const recommendButton = document.getElementById('recommendBtn');
  const createDialog = document.getElementById('createDialog');
  const modalShade = document.getElementById('aiRecommendShade');
  const modalResults = document.getElementById('aiRecommendResults');
  const modalApply = document.getElementById('aiRecommendApply');
  const modalStatus = document.getElementById('aiRecommendStatus');
  if (!nameInput || !lineInput || !linePicker || !lineDropdown || !lineRoots || !lineChildren || !recommendBox || !recommendButton) return;
  let activeRootCode = '';
  let modalSelectedCode = '';
  let modalRequestId = 0;
  let inlineRequestId = 0;
  let autoOpeningRecommendation = false;

  function path(item) { return item.parentName ? item.parentName + ' → ' + item.name : item.name; }
  function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  const simulation = window.productLineSkillSimulation;
  window.getProductLineRecommendations = name => simulation.recommend(name);

  function refreshCatalog() {
    const records = window.productLineSkillData?.records || [];
    const byId = new Map(records.map(record => [record.id, record]));
    catalog = records.filter(record => record.active === 1).map(record => {
      const parent = record.parent_id == null ? null : byId.get(record.parent_id);
      return {code: record.code, name: record.name, parentCode: parent?.code || null,
        parentName: parent?.name || null, isLeaf: record.is_leaf === 1};
    });
    byCode = new Map(catalog.map(item => [item.code, item]));
    const previous = lineInput.value;
    const roots = catalog.filter(item => !item.parentCode && !item.isLeaf);
    if (previous && !byCode.has(previous)) {
      lineInput.value = '';
      linePicker.textContent = '请选择';
      linePicker.classList.remove('chosen');
    }
    if (!activeRootCode || !byCode.has(activeRootCode)) activeRootCode = roots[0]?.code || '';
    renderRoots();
    renderChildren();
  }
  function renderRoots() {
    lineRoots.innerHTML = catalog.filter(item => !item.parentCode && !item.isLeaf).map(item =>
      '<button type="button" class="line-root ' + (item.code === activeRootCode ? 'active' : '') + '" data-code="' + escapeHtml(item.code) + '">' + escapeHtml(item.name) + '<span>›</span></button>'
    ).join('');
    lineRoots.querySelectorAll('.line-root').forEach(button => button.addEventListener('click', event => {
      // 重绘会移除被点击的按钮；阻止事件冒泡，避免外层误判为点到了下拉框外。
      event.stopPropagation();
      activeRootCode = button.dataset.code;
      renderRoots();
      renderChildren();
    }));
  }
  function renderChildren() {
    const children = catalog.filter(item => item.parentCode === activeRootCode && item.isLeaf);
    lineChildren.innerHTML = children.length ? children.map(item =>
      '<button type="button" class="line-child ' + (item.code === lineInput.value ? 'selected' : '') + '" data-code="' + escapeHtml(item.code) + '">' + escapeHtml(item.name) + '</button>'
    ).join('') : '<div class="line-child-empty">暂无可选的二级品线</div>';
    lineChildren.querySelectorAll('.line-child').forEach(button => button.addEventListener('click', () => {
      choose(button.dataset.code);
      if (!modalShade.hidden) closeRecommendModal();
    }));
  }
  function closeLineDropdown() {
    lineDropdown.hidden = true;
    linePicker.setAttribute('aria-expanded', 'false');
  }
  linePicker.addEventListener('click', function () {
    refreshCatalog();
    if (lineInput.value && byCode.has(lineInput.value)) activeRootCode = byCode.get(lineInput.value).parentCode;
    renderRoots(); renderChildren();
    lineDropdown.hidden = !lineDropdown.hidden;
    linePicker.setAttribute('aria-expanded', String(!lineDropdown.hidden));
  });
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.line-picker-wrap')) closeLineDropdown();
  });
  refreshCatalog();

  function showMessage(message, className) {
    const status = className === 'recommend-loading' ? 'LOADING' : 'INVALID_INPUT';
    renderRecommendBox('<div class="' + (className || 'recommend-note') + '">' + escapeHtml(message) + '</div>', status);
  }
  function hideRecommendBox() {
    inlineRequestId++;
    recommendBox.hidden = true;
    recommendButton.disabled = false;
    recommendButton.classList.remove('active');
  }
  function statusInfo(status) {
    return {
      SUCCESS: ['确定推荐', 'success'],
      NEED_MANUAL_REVIEW: ['需人工确认', 'review'],
      NO_MATCH: ['暂无匹配', 'neutral'],
      CONFIG_ERROR: ['配置异常', 'neutral'],
      INVALID_INPUT: ['待填写', 'neutral'],
      LOADING: ['匹配中', 'neutral']
    }[status] || ['待确认', 'neutral'];
  }
  function setModalStatus(status) {
    const [label, tone] = statusInfo(status);
    modalStatus.textContent = label;
    modalStatus.className = 'recommend-status ' + tone;
  }
  function renderRecommendBox(content, status) {
    const [label, tone] = statusInfo(status);
    recommendBox.hidden = false;
    recommendBox.innerHTML = '<div class="recommend-toolbar"><strong>AI 推荐结果</strong><span class="recommend-status ' + tone + '">' + label + '</span></div>' +
      content + '<div class="recommend-footer"><button type="button" class="recommend-dismiss">收起推荐</button></div>';
    recommendBox.querySelector('.recommend-dismiss').addEventListener('click', hideRecommendBox);
  }
  function resultMarkup(result, isModal) {
    if (!result.recommendations.length) {
      return '<div class="' + (isModal ? 'ai-recommend-state' : 'recommend-warning') + '">' +
        escapeHtml(result.manual_review_reason || '暂未找到可靠候选，请手动选择品线。') + '</div>';
    }
    return result.recommendations.map(row =>
      '<button type="button" class="recommend-option" data-code="' + escapeHtml(row.line_code) + '"' +
      (isModal ? ' aria-pressed="false"' : '') + '>' +
      '<span class="recommend-path">' + escapeHtml(row.line_path.replaceAll('>', ' → ')) + '</span>' +
      '<span class="recommend-reason">' + escapeHtml(row.display_reason) + '</span></button>'
    ).join('');
  }
  function choose(code) {
    const item = byCode.get(code);
    if (!item || !item.isLeaf || !item.parentCode || !byCode.has(item.parentCode)) return;
    lineInput.value = code;
    linePicker.textContent = path(item);
    linePicker.classList.add('chosen');
    linePicker.classList.remove('invalid');
    activeRootCode = item.parentCode;
    renderRoots(); renderChildren(); closeLineDropdown();
    hideRecommendBox();
  }
  recommendButton.addEventListener('click', function () {
    if (!autoOpeningRecommendation) recommendButton.classList.add('active');
    if (recommendButton.dataset.mode === 'modal') { openModalRecommendation(); return; }
    refreshCatalog();
    const query = nameInput.value.trim();
    if (!query) { showMessage('请先填写项目名称。', 'recommend-warning'); nameInput.focus(); return; }
    const requestId = ++inlineRequestId;
    recommendButton.disabled = true;
    showMessage('正在根据品线名称和备注匹配…', 'recommend-loading');
    setTimeout(function () {
      if (requestId !== inlineRequestId) return;
      recommendButton.disabled = false;
      if (nameInput.value.trim() !== query) return;
      const result = simulation.recommend(query);
      renderRecommendBox(resultMarkup(result, false), result.status);
      recommendBox.querySelectorAll('.recommend-option').forEach(button => button.addEventListener('click', () => {
        choose(button.dataset.code);
        document.getElementById('grade').focus();
      }));
    }, 280);
  });
  function closeRecommendModal() {
    modalRequestId++;
    modalShade.hidden = true;
    createDialog.classList.remove('recommend-open');
    modalSelectedCode = '';
    modalApply.disabled = true;
    recommendButton.classList.remove('active');
    recommendButton.focus();
  }
  function runModalRecommendation() {
    refreshCatalog();
    const query = nameInput.value.trim();
    const requestId = ++modalRequestId;
    modalSelectedCode = '';
    modalApply.disabled = true;
    if (!query) {
      setModalStatus('INVALID_INPUT');
      modalResults.innerHTML = '<div class="ai-recommend-state">请先在创建项目表单中填写项目名称。</div>';
      nameInput.focus();
      return;
    }
    setModalStatus('LOADING');
    modalResults.innerHTML = '<div class="ai-recommend-state">正在根据项目名称和品线配置查找合适的品线…</div>';
    setTimeout(function () {
      if (requestId !== modalRequestId || modalShade.hidden) return;
      const result = simulation.recommend(query);
      setModalStatus(result.status);
      modalResults.innerHTML = resultMarkup(result, true);
      modalResults.querySelectorAll('.recommend-option').forEach(button => button.addEventListener('click', function () {
        modalSelectedCode = button.dataset.code;
        modalApply.disabled = false;
        modalResults.querySelectorAll('.recommend-option').forEach(option => {
          const selected = option === button;
          option.classList.toggle('selected', selected);
          option.setAttribute('aria-pressed', String(selected));
        });
      }));
    }, 280);
  }
  function openModalRecommendation() {
    closeLineDropdown();
    modalShade.hidden = false;
    createDialog.classList.add('recommend-open');
    runModalRecommendation();
  }
  modalApply.addEventListener('click', function () {
    if (!modalSelectedCode || !byCode.has(modalSelectedCode)) return;
    choose(modalSelectedCode);
    closeRecommendModal();
    document.getElementById('grade').focus();
  });
  document.getElementById('aiRecommendClose').addEventListener('click', closeRecommendModal);
  const scenarioSelect = document.getElementById('scenarioSelect');
  function syncScenarioSelect() {
    const value = nameInput.value.trim();
    scenarioSelect.value = Array.from(scenarioSelect.options).some(option => option.value === value) ? value : '';
  }
  scenarioSelect.addEventListener('change', function () {
    nameInput.value = scenarioSelect.value;
    nameInput.dispatchEvent(new Event('input', {bubbles: true}));
    if (scenarioSelect.value) recommendButton.click();
    else nameInput.focus();
  });
  nameInput.addEventListener('input', function () {
    hideRecommendBox();
    syncScenarioSelect();
    if (!modalShade.hidden) {
      modalRequestId++;
      modalSelectedCode = '';
      modalApply.disabled = true;
      modalResults.innerHTML = '<div class="ai-recommend-state">项目名称已修改，点击品线旁的“AI 推荐”更新候选。</div>';
      setModalStatus('INVALID_INPUT');
    }
  });
  ['createInlineBtn', 'createModalBtn'].forEach(id => document.getElementById(id).addEventListener('click', function () {
    lineInput.value = '';
    linePicker.textContent = '请选择';
    linePicker.classList.remove('chosen', 'invalid');
    closeLineDropdown();
    refreshCatalog(); hideRecommendBox();
    syncScenarioSelect();
    autoOpeningRecommendation = true;
    recommendButton.click();
    autoOpeningRecommendation = false;
  }));
  document.getElementById('form').addEventListener('submit', function (event) {
    if (lineInput.value && byCode.get(lineInput.value)?.parentCode) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    linePicker.textContent = '请选择二级品线';
    linePicker.classList.add('invalid');
    linePicker.focus();
  }, true);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      if (!modalShade.hidden) closeRecommendModal();
      else closeLineDropdown();
    }
  });
})();
