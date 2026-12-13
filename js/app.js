/* Điều phối giao diện Project 1 (Tuần 1) — phân hệ Xử lý bế tắc. */
(function () {
  'use strict';

  const { Simulation, analyze, need, waitForGraph, coffmanConditions } = window.OSLab;
  const deadlockSim = new Simulation();

  const $ = selector => document.querySelector(selector);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const vector = values => `<span class="vector">${values.map(v => `<span>${esc(v)}</span>`).join('')}</span>`;

  const state = {
    deadlockView: 'rag', // 'rag' | 'wfg'
    deadlockTableView: 'processes', // 'processes' | 'matrix'
    deadlockResult: analyze(deadlockSim.state),
    graphFocus: 'all',
    logs: [],
    history: [],
    historyIdx: 0
  };

  let toastTimer;

  function addLog(message, type = 'info', command = '') {
    state.logs.unshift({
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      message, type, command
    });
    state.logs = state.logs.slice(0, 80);
  }

  function toast(message) {
    $('#toast').textContent = message;
    $('#toast').classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3000);
  }

  function feedback(message, type = '') {
    $('#command-feedback').textContent = message;
    $('#command-feedback').className = 'command-feedback ' + type;
  }

  const DL_MODE_COPY = {
    detection: 'Cấp phát theo lượng sẵn có. Dùng lệnh detect hoặc Wait-for Graph để phát hiện bế tắc.',
    avoidance: 'Thuật toán Banker thử cấp phát và chỉ chấp nhận khi còn chuỗi an toàn.',
    prevention: 'Phá Giữ và chờ: tiến trình phải xin toàn bộ Max một lần khi chưa giữ tài nguyên.',
    'prevention-order': 'Phá Chờ đợi vòng tròn: chỉ được xin tài nguyên có thứ tự lớn hơn tài nguyên đang giữ.'
  };

  function render() {
    const s = deadlockSim.state;
    const wfg = waitForGraph(s);
    if (!wfg.applicable && state.deadlockView === 'wfg') state.deadlockView = 'rag';
    if (state.graphFocus !== 'all' && !state.graphFocus.startsWith('R:') && !s.processes.some(p => p.id === state.graphFocus)) state.graphFocus = 'all';
    if (state.graphFocus.startsWith('R:') && Number(state.graphFocus.slice(2)) >= s.names.length) state.graphFocus = 'all';

    $('#mode-controls').innerHTML = `
      <div class="field-label">Chế độ xử lý bế tắc</div>
      <div class="mode-tabs">
        <button type="button" data-dl-mode="detection" class="${s.mode === 'detection' ? 'selected' : ''}">Phát hiện</button>
        <button type="button" data-dl-mode="avoidance" class="${s.mode === 'avoidance' ? 'selected' : ''}">Banker</button>
        <button type="button" data-dl-mode="prevention" class="${s.mode === 'prevention' ? 'selected' : ''}">Cấp trọn gói</button>
        <button type="button" data-dl-mode="prevention-order" class="${s.mode === 'prevention-order' ? 'selected' : ''}">Thứ tự ${esc(s.names.slice(0, 3).join('<'))}</button>
      </div>
      <p class="mode-description">${esc(DL_MODE_COPY[s.mode])}</p>
    `;

    const quickList = [
      { label: 'Thêm tiến trình', icon: 'plus', attrs: 'data-action="dl-add"' },
      { label: 'Tài nguyên', icon: 'layers', attrs: 'data-action="dl-resources"' },
      { label: 'Cấp tài nguyên', icon: 'chip', attrs: 'data-action="dl-request"' },
      { label: 'Trả tài nguyên', icon: 'reset', attrs: 'data-action="dl-release"' }
    ];
    const examplesList = [
      `request ${s.processes[0] ? s.processes[0].id : 'P1'} ${s.names.map((_, i) => i === 0 ? 1 : 0).join(',')}`,
      s.mode === 'detection' ? 'detect' : 'safe',
      `process cancel ${s.processes[s.processes.length - 1] ? s.processes[s.processes.length - 1].id : 'P1'}`
    ];

    $('#quick-actions').innerHTML = quickList.map(btn =>
      `<button type="button" ${btn.attrs}>${icon(btn.icon)}${esc(btn.label)}</button>`
    ).join('');
    $('#command-examples').innerHTML = examplesList.map(cmd =>
      `<button type="button" class="command-example" data-fill-cmd="${esc(cmd)}"><code>${esc(cmd)}</code>${icon('copy')}</button>`
    ).join('');
    $('#control-tip').innerHTML = `${icon('info')}<p>Thứ tự vector tài nguyên hiện tại: <strong>${esc(s.names.join(', '))}</strong> (còn lại [${s.available.join(', ')}]).</p>`;

    $('#graph-title').innerHTML = `${icon('grid')}${state.deadlockView === 'wfg' ? 'Đồ thị chờ đợi (Wait-for Graph)' : 'Đồ thị cấp phát tài nguyên (RAG)'}`;
    $('#graph-header-actions').innerHTML = `
      <div class="pill-switch">
        <button type="button" data-dl-view="rag" class="${state.deadlockView === 'rag' ? 'active' : ''}">RAG</button>
        <button type="button" data-dl-view="wfg" class="${state.deadlockView === 'wfg' ? 'active' : ''}" ${wfg.applicable ? '' : 'title="Chỉ áp dụng khi mỗi tài nguyên có 1 đơn vị"'}>Wait-for Graph</button>
      </div>
    `;
    $('#graph-toolbar').innerHTML = `
      <div class="graph-legend">
        <span><i class="legend-circle"></i>Tiến trình</span>
        ${state.deadlockView === 'rag'
          ? '<span><i class="legend-square"></i>Tài nguyên (màu riêng theo loại)</span><span><i class="legend-line"></i>Đã cấp</span><span><i class="legend-line dashed"></i>Đang chờ</span>'
          : '<span><i class="legend-line danger"></i>Cạnh thuộc chu trình bế tắc</span>'}
      </div>
      <label class="graph-focus-label">Lọc
        <select id="graph-focus">
          <option value="all">Tất cả</option>
          ${state.deadlockView === 'rag' ? s.names.map((n, i) => `<option value="R:${i}" ${state.graphFocus === 'R:' + i ? 'selected' : ''}>Tài nguyên ${esc(n)}</option>`).join('') : ''}
          ${s.processes.map(p => `<option value="${esc(p.id)}" ${state.graphFocus === p.id ? 'selected' : ''}>Tiến trình ${esc(p.id)}</option>`).join('')}
        </select>
      </label>
    `;

    $('#graph-stage').innerHTML = state.deadlockView === 'wfg'
      ? window.OSLabGraphs.waitFor(s, wfg, state.graphFocus)
      : window.OSLabGraphs.allocation(s, state.deadlockResult, state.graphFocus);

    const focused = s.processes.find(p => p.id === state.graphFocus);
    const focusedResIdx = state.graphFocus.startsWith('R:') ? Number(state.graphFocus.slice(2)) : -1;
    $('#graph-inspector').innerHTML = focused
      ? `<div class="inspector-info"><strong>${esc(focused.id)}</strong><span>Giữ [${focused.allocation.join(', ')}]</span><span>Need [${need(focused).join(', ')}]</span>${focused.pending ? `<span class="inspector-waiting">Chờ [${focused.pending.join(', ')}]</span>` : ''}</div><button type="button" class="button secondary compact" data-dl-cancel="${esc(focused.id)}">${icon('trash')}Hủy ${esc(focused.id)}</button>`
      : focusedResIdx >= 0
        ? `<div class="inspector-info"><strong>Tài nguyên ${esc(s.names[focusedResIdx])}</strong><span>Đã cấp: ${s.total[focusedResIdx] - s.available[focusedResIdx]} / ${s.total[focusedResIdx]}</span><span>Còn rảnh: ${s.available[focusedResIdx]}</span></div><button type="button" class="button secondary compact" data-graph-reset-focus>Hiện tất cả</button>`
        : `${icon('info')}<span>Rê chuột hoặc nhấn vào tài nguyên / tiến trình trên đồ thị để làm nổi bật các cạnh liên kết.</span>`;

    const res = state.deadlockResult;
    const isDetect = s.mode === 'detection';
    $('#analysis-actions').innerHTML = `<button type="button" class="button primary compact" data-run-cmd="${isDetect ? 'detect' : 'safe'}">${icon('play')}${isDetect ? 'Kiểm tra bế tắc' : 'Kiểm tra an toàn'}</button>`;

    let bannerHtml = '';
    if (!s.processes.length) {
      bannerHtml = `<div class="analysis-body neutral"><div class="analysis-banner"><span class="analysis-badge">${icon('info')}</span><div><h3>Không gian thực hành sẵn sàng</h3><p>Thêm tiến trình hoặc chọn một ví dụ mẫu để kiểm tra.</p></div></div></div>`;
    } else if (!res) {
      bannerHtml = `<div class="analysis-body neutral"><div class="analysis-banner"><span class="analysis-badge">${icon('info')}</span><div><h3>Trạng thái đã thay đổi</h3><p>Nhấn nút kiểm tra ở góc phải hoặc gõ <code>${isDetect ? 'detect' : 'safe'}</code> để phân tích lại.</p></div></div></div>`;
    } else {
      const ok = res.safe;
      const det = res.detection;
      const tone = ok ? '' : det ? 'danger' : 'warning';
      const heading = det
        ? (ok ? (res.ragCycle ? 'Có chu trình trên RAG nhưng KHÔNG bế tắc' : 'Chưa phát hiện bế tắc') : 'Đã phát hiện bế tắc!')
        : (ok ? 'Hệ thống ở trạng thái an toàn' : 'Hệ thống ở trạng thái KHÔNG an toàn');
      const desc = det
        ? (ok
          ? (res.ragCycle ? 'Tài nguyên có nhiều đơn vị và tồn tại tiến trình ngoài chu trình có thể hoàn tất giải phóng tài nguyên.' : 'Các tiến trình đang giữ tài nguyên đều có thể hoàn tất theo yêu cầu hiện tại.')
          : `Tập tiến trình bị bế tắc: ${res.blocked.join(', ')}.${wfg.applicable && wfg.sampleCycle.length ? ' Chu trình WFG: ' + wfg.sampleCycle.join(' → ') + '.' : ''}`)
        : (ok ? 'Tồn tại chuỗi an toàn để mọi tiến trình hoàn tất theo nhu cầu tối đa Max.' : 'Không tìm thấy chuỗi an toàn. Trạng thái không an toàn có nguy cơ dẫn tới bế tắc.');
      const seq = res.sequence.map((id, i) => `${i ? icon('chevron') : ''}<span>${esc(id)}</span>`).join('');
      bannerHtml = `
        <div class="analysis-body ${tone}">
          <div class="analysis-banner"><span class="analysis-badge">${icon(ok ? 'check' : 'warning')}</span><div><h3>${heading}</h3><p>${esc(desc)}</p></div></div>
          ${ok && res.sequence.length ? `<div class="sequence-wrap"><span class="sequence-label">${det ? 'Thứ tự hoàn tất giả định' : 'Chuỗi an toàn'}</span><div class="sequence">${seq}</div></div>` : ''}
          ${res.steps.length ? `<details class="steps-details"><summary>Xem ${res.steps.length} bước kiểm tra Work</summary><ol>${res.steps.map(st => `<li>${esc(st.id)}: [${st.requested.join(', ')}] ≤ Work [${st.before.join(', ')}] ⇒ Work mới [${st.after.join(', ')}]</li>`).join('')}</ol></details>` : ''}
        </div>
      `;
    }

    const coffman = coffmanConditions(s, res);
    const coffmanHtml = `
      <div class="analysis-body" style="padding-top:0">
        <div class="coffman-grid">
          ${coffman.map(c => `
            <div class="coffman-card ${c.status === 'broken' ? 'is-broken' : c.status === 'triggered' ? 'is-triggered' : ''}">
              <div class="coffman-head">
                <span>${esc(c.name)}</span>
                <span class="coffman-pill">${c.status === 'broken' ? 'Đã phá vỡ' : c.status === 'triggered' ? 'Đang xảy ra' : c.status === 'active' ? 'Thỏa mãn' : 'Chưa xảy ra'}</span>
              </div>
              <p>${esc(c.detail)}</p>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    $('#analysis-result').innerHTML = bannerHtml + coffmanHtml;

    const matrix = state.deadlockTableView === 'matrix';
    $('#extra-section').innerHTML = `
      <div class="panel-heading"><h2>${icon('layers')}Biểu đồ sử dụng tài nguyên</h2><span class="small-label">ĐÃ CẤP / CÒN LẠI</span></div>
      <div class="usage-chart">${window.OSLabGraphs.usage(s)}</div>
      <details class="process-details">
        <summary><span>${icon('chip')}Bảng tiến trình &amp; Ma trận Max / Allocation / Need (${s.processes.length})</span>${icon('chevron').replace('<svg', '<svg class="details-chevron"')}</summary>
        <div class="table-toolbar">
          <div class="view-tabs">
            <button type="button" data-dl-table="processes" class="${!matrix ? 'active' : ''}">Tổng quan</button>
            <button type="button" data-dl-table="matrix" class="${matrix ? 'active' : ''}">Ma trận tài nguyên</button>
          </div>
          <span class="small-label">${esc(s.names.join(' · '))}</span>
        </div>
        <div class="table-scroll">
          <table>
            <thead><tr><th>Tiến trình</th>${matrix ? '<th>Max</th><th>Allocation</th><th>Need</th><th>Đang chờ</th>' : '<th>Trạng thái</th><th>Đang giữ</th><th>Need</th>'}<th></th></tr></thead>
            <tbody>
              ${s.processes.length ? s.processes.map(p => `<tr>
                <td><strong>${esc(p.id)}</strong></td>
                ${matrix
                  ? `<td>${vector(p.max)}</td><td>${vector(p.allocation)}</td><td>${vector(need(p))}</td><td>${p.pending ? vector(p.pending) : '<span class="muted">—</span>'}</td>`
                  : `<td><span class="status-badge ${p.pending ? 'waiting' : ''}">${p.pending ? 'Đang chờ' : 'Sẵn sàng'}</span></td><td>${vector(p.allocation)}</td><td>${vector(need(p))}</td>`}
                <td><button type="button" class="row-cancel" data-dl-cancel="${esc(p.id)}" title="Hủy ${esc(p.id)}">${icon('trash')}</button></td>
              </tr>`).join('') : `<tr><td colspan="${matrix ? 6 : 5}" class="empty-state">Chưa có tiến trình nào.</td></tr>`}
            </tbody>
          </table>
        </div>
      </details>
    `;

    renderLogs();
  }

  function renderLogs() {
    $('#log-count').textContent = state.logs.length;
    $('#log-list').innerHTML = state.logs.length
      ? state.logs.map(entry => `<div class="log-row ${entry.type}"><time class="log-time">${entry.time}</time><div class="log-message">${entry.command ? `<strong>${esc(entry.command)}</strong><br>` : ''}${esc(entry.message)}</div></div>`).join('')
      : '<div class="empty-state">Chưa có lệnh nào.</div>';
  }

  function executeSingle(command) {
    const trimmed = command.trim();
    if (!trimmed) return false;
    try {
      const outcome = deadlockSim.execute(trimmed);
      if (outcome.action === 'reset') { confirmReset(); return true; }
      if (outcome.action === 'view') state.deadlockView = outcome.view;
      if (outcome.changed) state.deadlockResult = null;
      if (outcome.analysis) state.deadlockResult = outcome.analysis;
      if (outcome.action === 'help') openHelp();
      addLog(outcome.message, outcome.warning ? 'warning' : 'success', trimmed);
      feedback(outcome.message, outcome.warning ? 'warning' : 'success');
      if (!state.history.length || state.history[state.history.length - 1] !== trimmed) state.history.push(trimmed);
      state.historyIdx = state.history.length;
      render();
      return true;
    } catch (error) {
      feedback(error.message, 'error');
      addLog(error.message, 'error', trimmed);
      renderLogs();
      return false;
    }
  }

  function executeBatch(rawText) {
    const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return executeSingle('');
    for (const line of lines) {
      if (!executeSingle(line)) return false;
    }
    return true;
  }

  function openDialog(title, html) {
    $('#dialog-title').textContent = title;
    $('#dialog-content').innerHTML = html;
    if (!$('#app-dialog').open) $('#app-dialog').showModal();
  }
  function closeDialog() { if ($('#app-dialog').open) $('#app-dialog').close(); }
  function bindForm(handler) {
    $('#dialog-form').addEventListener('submit', e => {
      e.preventDefault();
      try { if (handler(new FormData(e.currentTarget)) !== false) closeDialog(); }
      catch (err) { $('#dialog-error').textContent = err.message; }
    });
  }

  function openExamples() {
    const cards = [
      ['banker', 'Banker — Trạng thái an toàn', '5 tiến trình · 3 tài nguyên (10, 5, 7) · Chuỗi an toàn'],
      ['detect', 'Phát hiện bế tắc nhiều đơn vị', 'P0..P4, R0(7), R1(2), R2(6) · Bế tắc {P1, P2, P3, P4}'],
      ['wfg', 'Đồ thị chờ đợi (Wait-for Graph)', '5 tiến trình, 5 tài nguyên 1 đơn vị · Chu trình P1→P2→P5→P1'],
      ['cycle-safe', 'Phản ví dụ: Có chu trình nhưng không bế tắc', 'R1 có 2 đơn vị, P3 không chờ nên có thể giải phóng tài nguyên'],
      ['prevention', 'Phòng ngừa: Cấp trọn gói Max', 'Phá điều kiện Giữ và chờ'],
      ['prevention-order', 'Phòng ngừa: Thứ tự tài nguyên A < B < C', 'Phá Chờ đợi vòng tròn · Thử gõ: request P1 1,0,0']
    ];
    openDialog('Chọn ví dụ mẫu', `<p class="dialog-copy">Chọn một kịch bản mẫu có sẵn để nạp nhanh vào mô phỏng.</p>${cards.map(([name, title, desc]) => `<button type="button" class="example-card" data-example-name="${esc(name)}"><div><strong>${esc(title)}</strong><p>${esc(desc)}</p></div>${icon('chevron')}</button>`).join('')}`);
  }

  function openHelp() {
    const commands = [
      ['resource init A=10 B=5 C=7', 'Khởi tạo 1–6 loại tài nguyên khi chưa có tiến trình'],
      ['process add P6 max=3,2,2', 'Thêm tiến trình mới'],
      ['process cancel P1', 'Hủy tiến trình, thu hồi tài nguyên và xét hàng chờ'],
      ['request P2 1,0,2 / release P2 1,0,0', 'Yêu cầu / Trả tài nguyên'],
      ['safe / detect', 'Chạy Banker / Phát hiện bế tắc'],
      ['mode detection|avoidance|prevention|prevention-order', 'Đổi chế độ xử lý'],
      ['view rag / view wfg', 'Chuyển giữa RAG và Wait-for Graph (tài nguyên 1 đơn vị)']
    ];
    openDialog('Hướng dẫn cú pháp lệnh', `<p class="dialog-copy">Nhập một lệnh (hoặc nhiều dòng bằng Shift+Enter) vào ô lệnh bên trái rồi nhấn Enter.</p>${commands.map(([c, d]) => `<div class="help-command"><code>${esc(c)}</code><span>${esc(d)}</span></div>`).join('')}`);
  }

  function confirmReset() {
    openDialog('Đặt lại mô phỏng?', `<p class="dialog-copy">Xóa dữ liệu phiên hiện tại và quay về trạng thái rỗng.</p><div class="dialog-actions"><button type="button" class="button secondary" data-action="close-dialog">Giữ lại</button><button type="button" class="button primary" data-action="confirm-reset">Đặt lại</button></div>`);
  }

  function openProcessDialog(action) {
    const s = deadlockSim.state;
    if (action !== 'add' && !s.processes.length) { toast('Hãy thêm tiến trình trước.'); return; }
    const nextId = (() => { let n = 1; while (s.processes.some(p => p.id === 'P' + n)) n++; return 'P' + n; })();
    const titles = { add: 'Thêm tiến trình', request: 'Yêu cầu tài nguyên', release: 'Trả tài nguyên' };
    const options = s.processes.map(p => `<option value="${esc(p.id)}">${esc(p.id)}</option>`).join('');
    openDialog(titles[action], `<form id="dialog-form" class="dialog-form"><label>Mã tiến trình${action === 'add' ? `<input name="id" value="${nextId}" required>` : `<select name="id">${options}</select>`}</label><label>${action === 'add' ? 'Nhu cầu tối đa (Max)' : 'Vector tài nguyên'}<input name="vec" placeholder="${s.names.map(() => 1).join(',')}" required><small>Thứ tự: ${esc(s.names.join(', '))}</small></label><p class="dialog-error" id="dialog-error"></p><div class="dialog-actions"><button type="button" class="button secondary" data-action="close-dialog">Hủy</button><button type="submit" class="button primary">Thực hiện</button></div></form>`);
    bindForm(data => {
      const id = data.get('id').trim();
      const vec = data.get('vec').replace(/\s/g, '');
      const ok = executeSingle(action === 'add' ? `process add ${id} max=${vec}` : `${action} ${id} ${vec}`);
      if (!ok) { $('#dialog-error').textContent = $('#command-feedback').textContent; return false; }
      return true;
    });
  }

  function openResourcesDialog() {
    const s = deadlockSim.state;
    if (s.processes.length) {
      openDialog('Cấu hình tài nguyên', `<p class="dialog-copy">Đang có ${s.processes.length} tiến trình. Hãy đặt lại mô phỏng trước khi đổi tài nguyên.</p><div class="dialog-actions"><button type="button" class="button secondary" data-action="close-dialog">Đóng</button><button type="button" class="button primary" data-action="confirm-reset">Đặt lại</button></div>`);
      return;
    }
    openDialog('Cấu hình tài nguyên', `<form id="dialog-form" class="dialog-form"><label>Khai báo 1–6 loại tài nguyên<input name="res" value="${s.names.map((n, i) => `${n}=${s.total[i]}`).join(' ')}" required><small>Ví dụ: A=10 B=5 C=7 hoặc R1=1 R2=1 R3=1</small></label><p class="dialog-error" id="dialog-error"></p><div class="dialog-actions"><button type="button" class="button secondary" data-action="close-dialog">Hủy</button><button type="submit" class="button primary">Lưu</button></div></form>`);
    bindForm(data => {
      const ok = executeSingle('resource init ' + data.get('res').trim());
      if (!ok) { $('#dialog-error').textContent = $('#command-feedback').textContent; return false; }
      return true;
    });
  }

  document.addEventListener('click', event => {
    const fillBtn = event.target.closest('[data-fill-cmd]');
    if (fillBtn) { $('#command-input').value = fillBtn.dataset.fillCmd; $('#command-input').focus(); toast('Đã điền lệnh. Nhấn Enter để chạy.'); return; }

    const runBtn = event.target.closest('[data-run-cmd]');
    if (runBtn) { executeSingle(runBtn.dataset.runCmd); return; }

    const exBtn = event.target.closest('[data-example-name]');
    if (exBtn) {
      const name = exBtn.dataset.exampleName;
      deadlockSim.load(name);
      state.deadlockView = name === 'wfg' ? 'wfg' : 'rag';
      state.graphFocus = 'all';
      state.deadlockResult = analyze(deadlockSim.state, deadlockSim.state.mode === 'detection');
      addLog(`Đã tải ví dụ ${name}.`, 'success');
      feedback('Đã nạp ví dụ mẫu. Bạn có thể gõ lệnh để thử nghiệm.', 'success');
      closeDialog();
      render();
      return;
    }

    const dlMode = event.target.closest('[data-dl-mode]');
    if (dlMode) { executeSingle('mode ' + dlMode.dataset.dlMode); return; }
    const dlView = event.target.closest('[data-dl-view]');
    if (dlView) { executeSingle('view ' + dlView.dataset.dlView); return; }
    const dlTable = event.target.closest('[data-dl-table]');
    if (dlTable) { state.deadlockTableView = dlTable.dataset.dlTable; render(); return; }
    const dlCancel = event.target.closest('[data-dl-cancel]');
    if (dlCancel) { executeSingle('process cancel ' + dlCancel.dataset.dlCancel); return; }

    const graphNode = event.target.closest('[data-graph-process]');
    if (graphNode) { state.graphFocus = state.graphFocus === graphNode.dataset.graphProcess ? 'all' : graphNode.dataset.graphProcess; render(); return; }
    const graphRes = event.target.closest('[data-graph-resource]');
    if (graphRes) { const key = 'R:' + graphRes.dataset.graphResource; state.graphFocus = state.graphFocus === key ? 'all' : key; render(); return; }
    if (event.target.closest('[data-graph-reset-focus]')) { state.graphFocus = 'all'; render(); return; }

    const actBtn = event.target.closest('[data-action]');
    if (!actBtn) return;
    const act = actBtn.dataset.action;
    if (act === 'help') openHelp();
    else if (act === 'examples') openExamples();
    else if (act === 'close-dialog') closeDialog();
    else if (act === 'reset') confirmReset();
    else if (act === 'confirm-reset') {
      deadlockSim.reset();
      state.deadlockResult = null;
      state.deadlockView = 'rag';
      state.graphFocus = 'all';
      addLog('Đã đặt lại mô phỏng bế tắc.', 'info');
      feedback('Đã đặt lại mô phỏng.', 'success');
      closeDialog();
      render();
    } else if (act === 'clear-logs') {
      state.logs = [];
      renderLogs();
      toast('Đã xóa nhật ký.');
    } else if (act === 'dl-add') openProcessDialog('add');
    else if (act === 'dl-request') openProcessDialog('request');
    else if (act === 'dl-release') openProcessDialog('release');
    else if (act === 'dl-resources') openResourcesDialog();
  });

  document.addEventListener('change', event => {
    if (event.target.id === 'graph-focus') { state.graphFocus = event.target.value; render(); }
  });

  $('#graph-stage').addEventListener('mouseover', event => {
    if (state.deadlockView !== 'rag' || state.graphFocus !== 'all') return;
    const pNode = event.target.closest('[data-graph-process]');
    const rNode = event.target.closest('[data-graph-resource]');
    if (!pNode && !rNode) return;
    const pid = pNode ? pNode.dataset.graphProcess : null;
    const rIdx = rNode ? rNode.dataset.graphResource : null;
    $('#graph-stage').querySelectorAll('.graph-edge').forEach(el => {
      const match = (pid && el.dataset.edgeProcess === pid) || (rIdx !== null && el.dataset.edgeResource === rIdx);
      el.classList.toggle('graph-dimmed', !match);
      el.classList.toggle('is-highlighted', Boolean(match));
    });
  });

  $('#graph-stage').addEventListener('mouseout', event => {
    if (state.deadlockView !== 'rag' || state.graphFocus !== 'all') return;
    const leftNode = event.target.closest('[data-graph-process], [data-graph-resource]');
    if (!leftNode || (event.relatedTarget && leftNode.contains(event.relatedTarget))) return;
    $('#graph-stage').querySelectorAll('.graph-edge').forEach(el => {
      el.classList.remove('graph-dimmed', 'is-highlighted');
    });
  });

  $('#command-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('#command-input');
    if (executeBatch(input.value)) input.value = '';
  });

  $('#command-input').addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      $('#command-form').requestSubmit();
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (!state.history.length || event.currentTarget.value.includes('\n')) return;
      event.preventDefault();
      const next = Math.max(0, Math.min(state.history.length, state.historyIdx + (event.key === 'ArrowUp' ? -1 : 1)));
      state.historyIdx = next;
      event.currentTarget.value = state.history[next] || '';
    }
  });

  $('#app-dialog').addEventListener('click', event => {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
  });

  addLog('Đã nạp ví dụ Banker mặc định (5 tiến trình, A=10 B=5 C=7).', 'success');
  const params = new URLSearchParams(window.location.search);
  const initEx = params.get('example');
  if (initEx) {
    deadlockSim.load(initEx);
    state.deadlockView = initEx === 'wfg' ? 'wfg' : 'rag';
    state.deadlockResult = analyze(deadlockSim.state, deadlockSim.state.mode === 'detection');
  }
  render();
})();
