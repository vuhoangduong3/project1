/* Vẽ đồ thị SVG cho phân hệ Xử lý Bế tắc: RAG (tô màu theo tài nguyên, tách cổng, chống chồng nhãn), Wait-for Graph và biểu đồ sử dụng. */
(function (root) {
  'use strict';
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Bảng màu riêng biệt cho từng loại tài nguyên giúp dễ lần theo mũi tên ngay cả khi cắt nhau.
  const RES_THEMES = [
    { stroke: '#0f766e', soft: '#eef8f6', border: '#99d5cc', text: '#0b5c56' }, // Teal
    { stroke: '#4338ca', soft: '#eff2ff', border: '#b4befc', text: '#3730a3' }, // Indigo
    { stroke: '#b45309', soft: '#fef7e6', border: '#f3cf86', text: '#92400e' }, // Amber
    { stroke: '#0369a1', soft: '#edf7fe', border: '#93c8ec', text: '#075985' }, // Sky
    { stroke: '#be185d', soft: '#fdf0f6', border: '#f0abc9', text: '#9d174d' }, // Rose
    { stroke: '#15803d', soft: '#eefaf1', border: '#96ddb0', text: '#166534' }  // Emerald
  ];
  const palette = RES_THEMES.map(t => t.stroke);

  function renderResourceDots(total, available, theme) {
    if (total > 10) return '';
    const allocated = total - available;
    const cols = total <= 5 ? total : Math.ceil(total / 2);
    const rows = Math.ceil(total / cols);
    const gapX = 12;
    const gapY = 10;
    const dots = [];
    for (let idx = 0; idx < total; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const countInRow = row === rows - 1 ? total - row * cols : cols;
      const x = (col - (countInRow - 1) / 2) * gapX;
      const y = (rows === 1 ? 19 : 14 + row * gapY);
      const used = idx < allocated;
      dots.push(`<circle class="unit-dot ${used ? 'is-used' : 'is-free'}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" ${used ? `fill="${theme.stroke}"` : `fill="#ffffff" stroke="${theme.stroke}" stroke-opacity="0.55" stroke-width="1.3"`}/>`);
    }
    return dots.join('');
  }

  function cubicPoint(e, t) {
    const mt = 1 - t;
    const x = mt * mt * mt * e.x0 + 3 * mt * mt * t * e.cx1 + 3 * mt * t * t * e.cx2 + t * t * t * e.x1;
    const y = mt * mt * mt * e.y0 + 3 * mt * mt * t * e.cy1 + 3 * mt * t * t * e.cy2 + t * t * t * e.y1;
    return { x, y };
  }

  function pickLabelPos(edge, allEdges, placed) {
    const candidates = edge.kind === 'allocated'
      ? [0.24, 0.32, 0.42, 0.56, 0.68, 0.76]
      : [0.26, 0.38, 0.52, 0.66, 0.76];
    let best = cubicPoint(edge, candidates[0]);
    let bestScore = Infinity;

    for (const t of candidates) {
      const pt = cubicPoint(edge, t);
      let score = Math.abs(t - 0.32) * 8;

      // Phạt nặng nếu gần nhãn đã đặt trước đó.
      for (const other of placed) {
        const d = Math.hypot(pt.x - other.x, pt.y - other.y);
        if (d < 34) score += (34 - d) * 45 + 600;
        else if (d < 48) score += (48 - d) * 8;
      }

      // Phạt nếu nằm gần đường cong (hoặc giao điểm) của cạnh khác.
      for (const otherEdge of allEdges) {
        if (otherEdge === edge) continue;
        for (let k = 1; k <= 15; k++) {
          const op = cubicPoint(otherEdge, k / 16);
          const d = Math.hypot(pt.x - op.x, pt.y - op.y);
          if (d < 24) score += (24 - d) * 28;
        }
      }

      if (score < bestScore) {
        bestScore = score;
        best = pt;
      }
    }
    placed.push(best);
    return best;
  }

  function allocation(state, result, focus = 'all') {
    const width = 920;
    const columns = Math.min(Math.max(state.processes.length, 1), 7);
    const rows = Math.ceil(state.processes.length / columns);
    const height = Math.max(450, 420 + (rows - 1) * 145);

    const resY = state.mode === 'prevention-order' ? 106 : 92;
    const resW = 112;
    const resH = 78;
    const procR = 30;

    const resourcePositions = state.names.map((name, i) => ({
      index: i,
      name,
      theme: RES_THEMES[i % RES_THEMES.length],
      x: 110 + (i + 0.5) * 700 / Math.max(state.names.length, 1),
      y: resY
    }));

    const processPositions = state.processes.map((p, i) => {
      const row = Math.floor(i / columns);
      const rowCount = Math.min(columns, state.processes.length - row * columns);
      return {
        p,
        x: 75 + (i % columns + 0.5) * 770 / Math.max(rowCount, 1),
        y: 342 + row * 145
      };
    });

    const procById = new Map(processPositions.map(item => [item.p.id, item]));
    const blocked = new Set(result && result.detection && !result.safe ? result.blocked : []);
    const focusResIdx = focus.startsWith('R:') ? Number(focus.slice(2)) : -1;

    // Thu thập danh sách cạnh để chia đều cổng xuất (trên tài nguyên) và cổng nhập (trên tiến trình).
    const resOut = resourcePositions.map(() => []);
    const procIn = new Map(state.processes.map(p => [p.id, []]));
    const rawEdges = [];

    processPositions.forEach(({ p }) => {
      resourcePositions.forEach((res, i) => {
        if (p.allocation[i] > 0) {
          const item = { kind: 'allocated', resIdx: i, resName: res.name, procId: p.id, amount: p.allocation[i], theme: res.theme };
          rawEdges.push(item);
          resOut[i].push(item);
          procIn.get(p.id).push(item);
        }
        if (p.pending && p.pending[i] > 0) {
          rawEdges.push({ kind: 'requested', resIdx: i, resName: res.name, procId: p.id, amount: p.pending[i], isBlocked: blocked.has(p.id) });
        }
      });
    });

    // Sắp xếp cổng từ trái sang phải để các dây không tự xoắn ở đầu ra/đầu vào.
    resOut.forEach(list => list.sort((a, b) => procById.get(a.procId).x - procById.get(b.procId).x));
    procIn.forEach(list => list.sort((a, b) => resourcePositions[a.resIdx].x - resourcePositions[b.resIdx].x));

    const geomEdges = rawEdges.map(item => {
      const res = resourcePositions[item.resIdx];
      const proc = procById.get(item.procId);

      if (item.kind === 'allocated') {
        const outList = resOut[item.resIdx];
        const outPos = outList.indexOf(item);
        const outSpread = Math.min(72, Math.max(0, (outList.length - 1) * 24));
        const x0 = res.x + (outList.length > 1 ? (outPos / (outList.length - 1) - 0.5) * outSpread : 0);
        const y0 = res.y + resH / 2 + 2;

        const inList = procIn.get(item.procId);
        const inPos = inList.indexOf(item);
        const maxAngle = Math.min(0.62, Math.max(0, (inList.length - 1) * 0.28));
        const angle = -Math.PI / 2 + (inList.length > 1 ? (inPos / (inList.length - 1) - 0.5) * 2 * maxAngle : 0);
        const x1 = proc.x + Math.cos(angle) * (procR + 5);
        const y1 = proc.y + Math.sin(angle) * (procR + 5);

        const dy = y1 - y0;
        const cx1 = x0 + (x1 - x0) * 0.14;
        const cy1 = y0 + dy * 0.44;
        const cx2 = x1 - (x1 - x0) * 0.14;
        const cy2 = y1 - dy * 0.42;
        return { ...item, x0, y0, cx1, cy1, cx2, cy2, x1, y1 };
      }

      // Cạnh yêu cầu (đang chờ): đi vòng thoáng sang bên để không đè lên cạnh cấp phát.
      const dir = proc.x >= res.x ? 1 : -1;
      const x0 = proc.x + dir * (procR + 2) * 0.84;
      const y0 = proc.y - (procR + 2) * 0.52;
      const x1 = res.x + dir * (resW / 2 + 4);
      const y1 = res.y + 10;
      const bend = dir * 48;
      const cx1 = x0 + bend;
      const cy1 = y0 - 72;
      const cx2 = x1 + bend;
      const cy2 = y1 + 78;
      return { ...item, x0, y0, cx1, cy1, cx2, cy2, x1, y1 };
    });

    const placedLabels = [];
    const edgesSvg = geomEdges.map(e => {
      const dim = (focus !== 'all' && focus !== e.procId && focusResIdx !== e.resIdx) ? ' graph-dimmed' : '';
      const pt = pickLabelPos(e, geomEdges, placedLabels);
      const d = `M ${e.x0.toFixed(1)} ${e.y0.toFixed(1)} C ${e.cx1.toFixed(1)} ${e.cy1.toFixed(1)}, ${e.cx2.toFixed(1)} ${e.cy2.toFixed(1)}, ${e.x1.toFixed(1)} ${e.y1.toFixed(1)}`;
      if (e.kind === 'allocated') {
        const marker = `alloc-arrow-${e.resIdx % RES_THEMES.length}`;
        const label = String(e.amount);
        const w = Math.max(22, label.length * 8 + 12);
        return `<g class="graph-edge allocated${dim}" data-edge-process="${esc(e.procId)}" data-edge-resource="${e.resIdx}"><title>${esc(e.resName)} cấp ${e.amount} đơn vị cho ${esc(e.procId)}</title><path class="edge-casing" d="${d}"/><path class="edge-line" d="${d}" style="stroke:${e.theme.stroke}" marker-end="url(#${marker})"/><rect x="${(pt.x - w / 2).toFixed(1)}" y="${(pt.y - 10).toFixed(1)}" width="${w}" height="20" rx="10" style="fill:#ffffff;stroke:${e.theme.border};stroke-width:1.4"/><text x="${pt.x.toFixed(1)}" y="${(pt.y + 3.8).toFixed(1)}" style="fill:${e.theme.text}">${label}</text></g>`;
      }
      const cls = e.isBlocked ? ' requested blocked-edge' : ' requested';
      const arrow = e.isBlocked ? 'blocked-arrow' : 'request-arrow';
      const label = `chờ ${e.amount}`;
      const w = Math.max(44, label.length * 6.5 + 12);
      return `<g class="graph-edge${cls}${dim}" data-edge-process="${esc(e.procId)}" data-edge-resource="${e.resIdx}"><title>${esc(e.procId)} đang chờ ${e.amount} đơn vị ${esc(e.resName)}</title><path class="edge-casing" d="${d}"/><path class="edge-line" d="${d}" marker-end="url(#${arrow})"/><rect x="${(pt.x - w / 2).toFixed(1)}" y="${(pt.y - 10).toFixed(1)}" width="${w}" height="20" rx="10"/><text x="${pt.x.toFixed(1)}" y="${(pt.y + 3.8).toFixed(1)}">${label}</text></g>`;
    }).join('');

    const orderNote = state.mode === 'prevention-order';
    const resourcesSvg = resourcePositions.map((res, i) => {
      const dots = renderResourceDots(state.total[i], state.available[i], res.theme);
      const focusedRes = focusResIdx === i;
      const dim = (focus !== 'all' && focusResIdx !== -1 && !focusedRes) ? ' graph-dimmed' : '';
      const nameY = dots ? -14 : -4;
      const detailY = dots ? 2 : 16;
      const orderTag = orderNote ? `<text class="order-badge" y="${-resH / 2 - 12}" style="fill:${res.theme.text}">f = ${i + 1}</text>` : '';
      const halfW = resW / 2;
      const halfH = resH / 2;
      return `<g role="button" tabindex="0" aria-label="Lọc theo tài nguyên ${esc(res.name)}" data-graph-resource="${i}" class="graph-resource${focusedRes ? ' is-focused' : ''}${dim}" transform="translate(${res.x.toFixed(1)} ${res.y})"><title>Tài nguyên ${esc(res.name)}: còn ${state.available[i]} / ${state.total[i]} · Nhấn để lọc các cạnh của ${esc(res.name)}</title>${orderTag}<rect class="resource-card" x="${-halfW}" y="${-halfH}" width="${resW}" height="${resH}" rx="12" style="fill:${res.theme.soft};stroke:${focusedRes ? res.theme.stroke : res.theme.border};stroke-width:${focusedRes ? 2.4 : 1.5}"/><rect x="${-halfW + 14}" y="${-halfH}" width="${resW - 28}" height="4" rx="2" fill="${res.theme.stroke}"/><text class="node-name" y="${nameY}" style="fill:${res.theme.text}">${esc(res.name)}</text><text class="node-detail" y="${detailY}">${state.available[i]} / ${state.total[i]} rảnh</text>${dots}</g>`;
    }).join('');

    const processesSvg = processPositions.map(({ p, x, y }) => {
      const heldParts = state.names.map((name, i) => p.allocation[i] ? `${p.allocation[i]}${name}` : '').filter(Boolean);
      const subText = blocked.has(p.id)
        ? 'Bế tắc'
        : p.pending
          ? 'Đang chờ'
          : (heldParts.length ? heldParts.join(' · ') : 'Chưa giữ');
      const dim = (focus !== 'all' && focusResIdx === -1 && focus !== p.id) ? ' graph-dimmed' : '';
      return `<g role="button" tabindex="0" aria-label="Xem tiến trình ${esc(p.id)}" data-graph-process="${esc(p.id)}" class="graph-process${p.pending ? ' is-waiting' : ''}${blocked.has(p.id) ? ' is-blocked' : ''}${focus === p.id ? ' is-focused' : ''}${dim}" transform="translate(${x.toFixed(1)} ${y})"><title>${esc(p.id)}: giữ [${p.allocation.join(', ')}]${p.pending ? ', đang chờ [' + p.pending.join(', ') + ']' : ''} · Nhấn để lọc</title><circle class="process-halo" r="${procR + 7}"/><circle r="${procR}"/><text class="node-name" y="5"${p.id.length > 6 ? ' textLength="46" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(p.id)}</text><text class="process-status" y="${procR + 20}">${esc(subText)}</text></g>`;
    }).join('');

    const empty = state.processes.length ? '' : `<text class="graph-empty" x="460" y="305">Chưa có tiến trình. Nhập lệnh bên trái để thêm mới.</text>`;
    const markers = [
      ...RES_THEMES.map((t, idx) => `<marker id="alloc-arrow-${idx}" markerWidth="8" markerHeight="8" refX="6.2" refY="3.2" orient="auto" markerUnits="strokeWidth"><path d="M0,0.4 L0,6 L6.4,3.2 Z" fill="${t.stroke}"/></marker>`),
      `<marker id="request-arrow" markerWidth="8" markerHeight="8" refX="6.2" refY="3.2" orient="auto" markerUnits="strokeWidth"><path d="M0,0.4 L0,6 L6.4,3.2 Z" fill="#c98836"/></marker>`,
      `<marker id="blocked-arrow" markerWidth="8" markerHeight="8" refX="6.2" refY="3.2" orient="auto" markerUnits="strokeWidth"><path d="M0,0.4 L0,6 L6.4,3.2 Z" fill="#be123c"/></marker>`
    ].join('');

    return `<svg class="allocation-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="Đồ thị cấp phát có ${state.names.length} tài nguyên và ${state.processes.length} tiến trình"><defs>${markers}</defs><rect width="100%" height="100%" fill="#ffffff"/><text class="graph-row-label" x="24" y="28">TÀI NGUYÊN${orderNote ? ' · THỨ TỰ ' + esc(state.names.join(' < ')) : ''}</text><text class="graph-row-label" x="24" y="294">TIẾN TRÌNH</text>${edgesSvg}${resourcesSvg}${processesSvg}${empty}</svg>`;
  }

  function waitFor(state, wfg, focus = 'all') {
    const width = 900;
    const height = 420;
    if (!wfg || !wfg.applicable) {
      return `<svg class="allocation-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Wait-for Graph không khả dụng"><rect width="100%" height="100%" fill="#fafcfb"/><text class="graph-empty" x="450" y="195">Đồ thị chờ đợi (Wait-for Graph) chỉ áp dụng khi mỗi loại tài nguyên có đúng 1 đơn vị.</text><text class="node-detail" x="450" y="226">Hãy chọn ví dụ "Đồ thị chờ đợi (Wait-for Graph)" hoặc khởi tạo tài nguyên có số lượng = 1.</text></svg>`;
    }
    const cx = 450;
    const cy = 215;
    const radius = wfg.nodes.length <= 2 ? 150 : 145;
    const positions = new Map();
    wfg.nodes.forEach((id, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(wfg.nodes.length, 1);
      positions.set(id, { id, x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
    });
    const cycleNodes = new Set(wfg.cycleNodes || []);
    const pairExists = new Set(wfg.edges.map(e => `${e.from}->${e.to}`));
    const edges = wfg.edges.map(edge => {
      const a = positions.get(edge.from);
      const b = positions.get(edge.to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const bidir = pairExists.has(`${edge.to}->${edge.from}`);
      const curve = bidir ? 34 : 18;
      const nx = -uy;
      const ny = ux;
      const startX = a.x + ux * 33 + nx * (bidir ? 8 : 0);
      const startY = a.y + uy * 33 + ny * (bidir ? 8 : 0);
      const endX = b.x - ux * 36 + nx * (bidir ? 8 : 0);
      const endY = b.y - uy * 36 + ny * (bidir ? 8 : 0);
      const ctrlX = (startX + endX) / 2 + nx * curve;
      const ctrlY = (startY + endY) / 2 + ny * curve;
      const labelX = (startX + endX) / 2 + nx * (curve * 0.62);
      const labelY = (startY + endY) / 2 + ny * (curve * 0.62);
      const isCycle = wfg.cycleEdgeKeys.has(`${edge.from}->${edge.to}`);
      const dim = focus !== 'all' && focus !== edge.from && focus !== edge.to ? ' graph-dimmed' : '';
      const label = edge.resources.join(',');
      const pathD = `M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`;
      return `<g class="graph-edge wfg-edge${isCycle ? ' blocked-edge' : ' requested'}${dim}"><title>${esc(edge.from)} chờ ${esc(edge.to)} (qua ${esc(label)})</title><path class="edge-casing" d="${pathD}"/><path class="edge-line" d="${pathD}" marker-end="url(#${isCycle ? 'blocked' : 'request'}-arrow)"/><rect x="${(labelX - Math.max(13, label.length * 4.5)).toFixed(1)}" y="${(labelY - 10).toFixed(1)}" width="${Math.max(26, label.length * 9)}" height="19" rx="9"/><text x="${labelX.toFixed(1)}" y="${(labelY + 3.2).toFixed(1)}">${esc(label)}</text></g>`;
    }).join('');
    const nodes = [...positions.values()].map(({ id, x, y }) => {
      const p = state.processes.find(item => item.id === id);
      const inCycle = cycleNodes.has(id);
      const dim = focus !== 'all' && focus !== id ? ' graph-dimmed' : '';
      return `<g role="button" tabindex="0" data-graph-process="${esc(id)}" class="graph-process${inCycle ? ' is-blocked' : p && p.pending ? ' is-waiting' : ''}${focus === id ? ' is-focused' : ''}${dim}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="process-halo" r="37"/><circle r="30"/><text class="node-name" y="5">${esc(id)}</text><text class="process-status" y="50">${inCycle ? 'Trong chu trình' : p && p.pending ? 'Đang chờ' : 'Không chờ'}</text></g>`;
    }).join('');
    const subtitle = wfg.hasCycle ? `Phát hiện chu trình: ${wfg.sampleCycle.join(' → ')}` : 'Không có chu trình chờ đợi (hệ thống không bế tắc)';
    return `<svg class="allocation-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="Đồ thị chờ đợi Wait-for Graph"><defs>${[['request', '#c98836'], ['blocked', '#be123c']].map(([id, color]) => `<marker id="${id}-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L6,3 Z" fill="${color}"/></marker>`).join('')}</defs><rect width="100%" height="100%" fill="#ffffff"/><text class="graph-row-label" x="24" y="34">ĐỒ THỊ CHỜ ĐỢI (WAIT-FOR GRAPH · RÚT GỌN TỪ RAG)</text><text class="wfg-subtitle ${wfg.hasCycle ? 'is-danger' : ''}" x="876" y="34">${esc(subtitle)}</text>${edges}${nodes}</svg>`;
  }

  function usage(state) {
    const width = 900;
    const height = 42 + state.names.length * 53;
    const max = Math.max(...state.total, 1);
    const rows = state.names.map((name, i) => {
      const y = 20 + i * 53;
      const allocated = state.total[i] - state.available[i];
      const scale = 590 / max;
      const allocatedWidth = allocated * scale;
      const availableWidth = state.available[i] * scale;
      return `<g><text class="usage-name" x="24" y="${y + 18}">${esc(name)}</text><rect x="95" y="${y}" width="${state.total[i] * scale}" height="26" rx="6" fill="#edf1f5"/>${allocatedWidth ? `<rect x="95" y="${y}" width="${allocatedWidth}" height="26" rx="5" fill="${palette[i % palette.length]}"/>` : ''}${allocatedWidth > 30 ? `<text class="usage-in-bar" x="${95 + allocatedWidth / 2}" y="${y + 18}">${allocated}</text>` : ''}${availableWidth > 30 ? `<text class="usage-remaining" x="${95 + allocatedWidth + availableWidth / 2}" y="${y + 18}">${state.available[i]}</text>` : ''}<text class="usage-value" x="725" y="${y + 18}">${allocated} đã cấp / ${state.total[i]} tổng</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${width} ${height}" class="usage-svg" role="img" aria-label="Biểu đồ sử dụng tài nguyên. ${esc(state.names.map((name, i) => `${name}: đã cấp ${state.total[i] - state.available[i]}, còn lại ${state.available[i]}`).join('; '))}">${rows}</svg><div class="usage-legend"><span><i></i>Đã cấp</span><span><i></i>Còn lại</span><span>Chiều dài thanh biểu diễn số đơn vị tài nguyên.</span></div>`;
  }

  root.OSLabGraphs = { allocation, waitFor, usage };
})(window);
