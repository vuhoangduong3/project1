/* Logic mô phỏng quản lý tài nguyên và bế tắc, độc lập với DOM. */
(function (root) {
  'use strict';
  const copy = value => JSON.parse(JSON.stringify(value));
  const less = (a, b) => a.every((value, i) => value <= b[i]);
  const add = (a, b) => a.map((value, i) => value + b[i]);
  const subtract = (a, b) => a.map((value, i) => value - b[i]);
  const need = process => subtract(process.max, process.allocation);
  const modes = ['detection', 'avoidance', 'prevention', 'prevention-order'];

  function findCycleInfo(nodes, edges) {
    const adj = new Map(nodes.map(n => [n, []]));
    edges.forEach(edge => {
      if (adj.has(edge.from)) adj.get(edge.from).push(edge.to);
    });
    const reach = new Map();
    nodes.forEach(start => {
      const seen = new Set();
      const stack = [...(adj.get(start) || [])];
      while (stack.length) {
        const cur = stack.pop();
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const next of adj.get(cur) || []) stack.push(next);
      }
      reach.set(start, seen);
    });
    const cycleNodes = new Set(nodes.filter(n => reach.get(n).has(n)));
    const cycleEdgeKeys = new Set();
    edges.forEach(edge => {
      if (cycleNodes.has(edge.from) && cycleNodes.has(edge.to) && (edge.from === edge.to || reach.get(edge.to).has(edge.from))) {
        cycleEdgeKeys.add(`${edge.from}->${edge.to}`);
      }
    });
    // Tìm một chu trình mẫu dễ đọc để hiển thị cho người học.
    let sampleCycle = [];
    if (cycleNodes.size) {
      const start = [...cycleNodes][0];
      const queue = [[start]];
      const visited = new Set([start]);
      while (queue.length) {
        const path = queue.shift();
        const last = path[path.length - 1];
        for (const next of adj.get(last) || []) {
          if (next === start) { sampleCycle = [...path, start]; queue.length = 0; break; }
          if (cycleNodes.has(next) && !visited.has(next)) {
            visited.add(next);
            queue.push([...path, next]);
          }
        }
      }
    }
    return { hasCycle: cycleNodes.size > 0, cycleNodes: [...cycleNodes], cycleEdgeKeys, sampleCycle };
  }

  function ragHasCycle(state) {
    const nodes = [...state.processes.map(p => 'P:' + p.id), ...state.names.map((n, i) => 'R:' + i)];
    const edges = [];
    state.processes.forEach(p => {
      state.names.forEach((_, i) => {
        if (p.allocation[i] > 0) edges.push({ from: 'R:' + i, to: 'P:' + p.id });
        if (p.pending && p.pending[i] > 0) edges.push({ from: 'P:' + p.id, to: 'R:' + i });
      });
    });
    return findCycleInfo(nodes, edges).hasCycle;
  }

  function waitForGraph(state) {
    const applicable = state.total.length > 0 && state.total.every(n => n === 1);
    const nodes = state.processes.map(p => p.id);
    if (!applicable) {
      return { applicable: false, nodes, edges: [], hasCycle: false, cycleNodes: [], cycleEdgeKeys: new Set(), sampleCycle: [] };
    }
    const owner = Array(state.names.length).fill(null);
    state.processes.forEach(p => {
      p.allocation.forEach((v, i) => { if (v > 0) owner[i] = p.id; });
    });
    const edgeMap = new Map();
    state.processes.forEach(requester => {
      if (!requester.pending) return;
      state.names.forEach((resName, i) => {
        if (!requester.pending[i] || !owner[i] || owner[i] === requester.id) return;
        const key = `${requester.id}->${owner[i]}`;
        if (!edgeMap.has(key)) edgeMap.set(key, { from: requester.id, to: owner[i], resources: [resName] });
        else if (!edgeMap.get(key).resources.includes(resName)) edgeMap.get(key).resources.push(resName);
      });
    });
    const edges = [...edgeMap.values()];
    const cycle = findCycleInfo(nodes, edges);
    return { applicable: true, nodes, edges, ...cycle };
  }

  function analyze(state, detection = false) {
    let work = [...state.available];
    const finished = new Set();
    const sequence = [];
    const steps = [];
    // Tiến trình không giữ tài nguyên không thuộc tập giữ tài nguyên gây bế tắc.
    if (detection) state.processes.forEach(p => {
      if (p.allocation.every(n => n === 0)) finished.add(p.id);
    });
    let progress = true;
    while (progress) {
      progress = false;
      for (const process of state.processes) {
        if (finished.has(process.id)) continue;
        const requested = detection ? (process.pending || state.names.map(() => 0)) : need(process);
        if (!less(requested, work)) continue;
        const before = [...work];
        work = add(work, process.allocation);
        sequence.push(process.id);
        steps.push({ id: process.id, before, requested: [...requested], after: [...work] });
        finished.add(process.id);
        progress = true;
      }
    }
    const hasCycle = ragHasCycle(state);
    return {
      safe: finished.size === state.processes.length,
      sequence,
      steps,
      blocked: state.processes.filter(p => !finished.has(p.id)).map(p => p.id),
      detection,
      ragCycle: hasCycle
    };
  }

  function coffmanConditions(state, result) {
    const hasHoldAndWait = state.processes.some(p => p.pending && p.allocation.some(v => v > 0));
    const hasCycle = ragHasCycle(state);
    const deadlocked = Boolean(result && result.detection && !result.safe);
    return [
      {
        name: 'Tài nguyên găng (Mutual Exclusion)',
        status: 'active',
        detail: 'Mỗi đơn vị tài nguyên chỉ cấp cho một tiến trình tại một thời điểm.'
      },
      {
        name: 'Giữ và chờ (Hold & Wait)',
        status: state.mode === 'prevention' ? 'broken' : hasHoldAndWait ? 'triggered' : 'active',
        detail: state.mode === 'prevention'
          ? 'Đã bị phá vỡ: chế độ cấp trọn gói không cho tiến trình vừa giữ vừa chờ thêm.'
          : hasHoldAndWait
            ? 'Đang xảy ra: có tiến trình vừa giữ tài nguyên vừa chờ thêm tài nguyên khác.'
            : 'Có thể xảy ra khi tiến trình giữ tài nguyên rồi yêu cầu bổ sung.'
      },
      {
        name: 'Không trưng dụng (No Preemption)',
        status: 'active',
        detail: 'Tài nguyên chỉ được thu hồi khi tiến trình tự trả hoặc bị hủy.'
      },
      {
        name: 'Chờ đợi vòng tròn (Circular Wait)',
        status: state.mode === 'prevention-order' ? 'broken' : (deadlocked || hasCycle) ? 'triggered' : 'inactive',
        detail: state.mode === 'prevention-order'
          ? `Đã bị phá vỡ bởi thứ tự tài nguyên ${state.names.join(' < ')}.`
          : deadlocked
            ? 'Đang có chu trình chờ dẫn tới bế tắc.'
            : hasCycle
              ? 'RAG có chu trình nhưng chưa chắc bế tắc vì có tài nguyên nhiều đơn vị.'
              : 'Chưa phát hiện chu trình chờ trong đồ thị hiện tại.'
      }
    ];
  }

  function example(name = 'banker') {
    if (name === 'deadlock') return {
      names: ['A', 'B'], total: [1, 1], available: [0, 0], mode: 'detection',
      processes: [
        { id: 'P1', max: [1, 1], allocation: [1, 0], pending: [0, 1], started: false },
        { id: 'P2', max: [1, 1], allocation: [0, 1], pending: [1, 0], started: false }
      ]
    };
    if (name === 'prevention') return {
      names: ['A', 'B', 'C'], total: [5, 3, 4], available: [2, 1, 2], mode: 'prevention',
      processes: [
        { id: 'P1', max: [3, 2, 2], allocation: [3, 2, 2], pending: null, started: true },
        { id: 'P2', max: [3, 2, 3], allocation: [0, 0, 0], pending: [3, 2, 3], started: false }
      ]
    };
    if (name === 'prevention-order') return {
      names: ['A', 'B', 'C'], total: [2, 2, 2], available: [1, 1, 2], mode: 'prevention-order',
      processes: [
        { id: 'P1', max: [1, 1, 1], allocation: [0, 1, 0], pending: null, started: false },
        { id: 'P2', max: [1, 1, 1], allocation: [1, 0, 0], pending: null, started: false }
      ]
    };
    if (name === 'detect') return {
      // Ví dụ phát hiện bế tắc nhiều đơn vị: P0..P4, R0(7), R1(2), R2(6), bị bế tắc {P1, P2, P3, P4}.
      names: ['R0', 'R1', 'R2'], total: [7, 2, 6], available: [0, 0, 0], mode: 'detection',
      processes: [
        { id: 'P0', max: [0, 1, 0], allocation: [0, 1, 0], pending: null, started: false },
        { id: 'P1', max: [4, 0, 2], allocation: [2, 0, 0], pending: [2, 0, 2], started: false, queuedAt: 1 },
        { id: 'P2', max: [3, 0, 4], allocation: [3, 0, 3], pending: [0, 0, 1], started: false, queuedAt: 2 },
        { id: 'P3', max: [3, 1, 1], allocation: [2, 1, 1], pending: [1, 0, 0], started: false, queuedAt: 3 },
        { id: 'P4', max: [6, 0, 4], allocation: [0, 0, 2], pending: [6, 0, 2], started: false, queuedAt: 4 }
      ]
    };
    if (name === 'wfg') return {
      // Ví dụ Wait-for Graph: 5 tiến trình, 5 tài nguyên 1 đơn vị.
      names: ['R1', 'R2', 'R3', 'R4', 'R5'], total: [1, 1, 1, 1, 1], available: [0, 0, 0, 0, 0], mode: 'detection',
      processes: [
        { id: 'P1', max: [1, 0, 1, 0, 0], allocation: [1, 0, 0, 0, 0], pending: [0, 0, 1, 0, 0], started: false, queuedAt: 1 },
        { id: 'P2', max: [0, 1, 1, 1, 1], allocation: [0, 0, 1, 0, 0], pending: [0, 1, 0, 1, 1], started: false, queuedAt: 2 },
        { id: 'P3', max: [0, 1, 0, 0, 1], allocation: [0, 0, 0, 0, 1], pending: [0, 1, 0, 0, 0], started: false, queuedAt: 3 },
        { id: 'P4', max: [0, 0, 0, 1, 0], allocation: [0, 0, 0, 1, 0], pending: null, started: false },
        { id: 'P5', max: [1, 1, 0, 0, 0], allocation: [0, 1, 0, 0, 0], pending: [1, 0, 0, 0, 0], started: false, queuedAt: 4 }
      ]
    };
    if (name === 'cycle-safe') return {
      // Phản ví dụ có chu trình P1→R1→P2→R2→P1 nhưng KHÔNG bế tắc.
      names: ['R1', 'R2'], total: [2, 1], available: [0, 0], mode: 'detection',
      processes: [
        { id: 'P1', max: [1, 1], allocation: [0, 1], pending: [1, 0], started: false, queuedAt: 1 },
        { id: 'P2', max: [1, 1], allocation: [1, 0], pending: [0, 1], started: false, queuedAt: 2 },
        { id: 'P3', max: [1, 0], allocation: [1, 0], pending: null, started: false }
      ]
    };
    return {
      // Ví dụ Banker 5 tiến trình, 3 tài nguyên (10, 5, 7).
      names: ['A', 'B', 'C'], total: [10, 5, 7], available: [3, 3, 2], mode: 'avoidance',
      processes: [
        { id: 'P1', max: [7, 5, 3], allocation: [0, 1, 0], pending: null, started: false },
        { id: 'P2', max: [3, 2, 2], allocation: [2, 0, 0], pending: null, started: false },
        { id: 'P3', max: [9, 0, 2], allocation: [3, 0, 2], pending: null, started: false },
        { id: 'P4', max: [2, 2, 2], allocation: [2, 1, 1], pending: null, started: false },
        { id: 'P5', max: [4, 3, 3], allocation: [0, 0, 2], pending: null, started: false }
      ]
    };
  }

  class Simulation {
    constructor() { this.state = example(); }
    load(name) { this.state = example(name); }
    reset() { this.state = { names: ['A', 'B', 'C'], total: [10, 5, 7], available: [10, 5, 7], mode: this.state.mode, processes: [] }; }
    parseVector(value) {
      const parts = String(value).split(',');
      if (parts.length !== this.state.names.length || parts.some(p => !/^\d+$/.test(p))) {
        throw new Error(`Cần ${this.state.names.length} số nguyên không âm theo thứ tự ${this.state.names.join(', ')}.`);
      }
      const vector = parts.map(Number);
      if (vector.some(n => !Number.isSafeInteger(n) || n > 9999)) throw new Error('Mỗi số lượng cần nằm trong khoảng 0–9999.');
      return vector;
    }
    getProcess(id) {
      const process = this.state.processes.find(p => p.id === id);
      if (!process) throw new Error(`Không tìm thấy tiến trình ${id}.`);
      return process;
    }
    canGrant(process, vector) {
      if (!less(vector, this.state.available)) return false;
      if (this.state.mode !== 'avoidance') return true;
      const trial = copy(this.state);
      trial.available = subtract(trial.available, vector);
      const candidate = trial.processes.find(p => p.id === process.id);
      candidate.allocation = add(candidate.allocation, vector);
      candidate.pending = null;
      return analyze(trial).safe;
    }
    grant(process, vector) {
      this.state.available = subtract(this.state.available, vector);
      process.allocation = add(process.allocation, vector);
      process.pending = null;
      if (this.state.mode === 'prevention') process.started = true;
    }
    retryPending() {
      const granted = [];
      const waiting = this.state.processes.filter(p => p.pending).sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0));
      for (const process of waiting) {
        if (this.canGrant(process, process.pending)) { this.grant(process, process.pending); granted.push(process.id); }
      }
      return granted;
    }
    execute(input) {
      const tokens = input.trim().split(/\s+/);
      const [command, sub, ...rest] = tokens;
      const state = this.state;
      if (!input.trim()) throw new Error('Hãy nhập một lệnh trước khi thực thi.');
      if (tokens.length > 100) throw new Error('Lệnh quá dài.');
      if (['help', 'status', 'safe', 'detect', 'reset'].includes(command)) {
        if (tokens.length !== 1) throw new Error(`Lệnh ${command} không nhận thêm tham số.`);
        if (command === 'reset') return { action: 'reset' };
        if (command === 'help') return { action: 'help', message: 'Đã mở hướng dẫn sử dụng.' };
        if (command === 'status') return { message: `Có ${state.processes.length} tiến trình; tài nguyên còn lại [${state.available.join(', ')}].` };
        return { analysis: analyze(state, command === 'detect'), message: command === 'detect' ? 'Đã kiểm tra bế tắc hiện tại.' : 'Đã chạy thuật toán kiểm tra an toàn.' };
      }
      if (command === 'view') {
        if (tokens.length !== 2 || !['rag', 'wfg'].includes(sub)) throw new Error('Dùng view rag hoặc view wfg.');
        if (sub === 'wfg' && !state.total.every(n => n === 1)) {
          throw new Error('Wait-for Graph chỉ áp dụng khi mỗi loại tài nguyên có đúng 1 đơn vị.');
        }
        return { action: 'view', view: sub, message: sub === 'wfg' ? 'Đã chuyển sang Đồ thị chờ đợi (Wait-for Graph).' : 'Đã chuyển sang Đồ thị cấp phát tài nguyên (RAG).' };
      }
      if (command === 'mode') {
        if (tokens.length !== 2 || !modes.includes(sub)) throw new Error('Dùng mode detection, mode avoidance, mode prevention hoặc mode prevention-order.');
        if (sub === state.mode) return { message: 'Chế độ này đang được sử dụng.' };
        if (state.processes.length) throw new Error('Hãy đặt lại mô phỏng trước khi đổi chế độ, hoặc tải ví dụ tương ứng.');
        state.mode = sub;
        return { message: 'Đã đổi chế độ xử lý.', changed: true };
      }
      if (command === 'resource' && sub === 'init') {
        if (state.processes.length) throw new Error('Hãy hủy các tiến trình hoặc đặt lại trước khi cấu hình tài nguyên.');
        if (!rest.length || rest.length > 6) throw new Error('Khai báo từ 1–6 loại tài nguyên, ví dụ resource init A=10 B=5 C=7.');
        const pairs = rest.map(part => {
          const match = part.match(/^([A-Z][A-Z0-9]{0,5})=(\d+)$/);
          if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) < 1 || Number(match[2]) > 9999) throw new Error('Tài nguyên cần có tên viết hoa và số lượng 1–9999, ví dụ A=10.');
          return [match[1], Number(match[2])];
        });
        if (new Set(pairs.map(p => p[0])).size !== pairs.length) throw new Error('Tên tài nguyên không được trùng nhau.');
        state.names = pairs.map(p => p[0]); state.total = pairs.map(p => p[1]); state.available = [...state.total];
        return { message: 'Đã khởi tạo tài nguyên hệ thống.', changed: true };
      }
      if (command === 'process' && sub === 'add') {
        if (rest.length !== 2 || !/^[A-Za-z][A-Za-z0-9_-]{0,11}$/.test(rest[0]) || !rest[1].startsWith('max=')) throw new Error('Cú pháp: process add P6 max=3,2,2. Mã gồm 1–12 ký tự chữ, số, _ hoặc -.');
        const id = rest[0].toUpperCase();
        if (state.processes.some(p => p.id === id)) throw new Error(`Tiến trình ${id} đã tồn tại.`);
        if (state.processes.length >= 40) throw new Error('Phiên mô phỏng hỗ trợ tối đa 40 tiến trình.');
        const max = this.parseVector(rest[1].slice(4));
        if (!less(max, state.total)) throw new Error('Nhu cầu tối đa không được vượt tổng tài nguyên.');
        state.processes.push({ id, max, allocation: state.names.map(() => 0), pending: null, started: false });
        return { message: `Đã thêm tiến trình ${id}.`, changed: true };
      }
      if (command === 'process' && sub === 'cancel') {
        if (rest.length !== 1) throw new Error('Cú pháp: process cancel P1.');
        const process = this.getProcess(rest[0].toUpperCase());
        state.available = add(state.available, process.allocation);
        state.processes = state.processes.filter(p => p !== process);
        const granted = this.retryPending();
        return { message: `Đã hủy ${process.id} và thu hồi tài nguyên.${granted.length ? ' Đã cấp tiếp cho ' + granted.join(', ') + '.' : ''}`, changed: true };
      }
      if (command === 'request' || command === 'release') {
        if (tokens.length !== 3) throw new Error(`Cú pháp: ${command} P1 ${state.names.map(() => 1).join(',')}.`);
        const process = this.getProcess(sub.toUpperCase());
        const vector = this.parseVector(rest[0]);
        if (vector.every(n => n === 0)) throw new Error('Cần ít nhất một giá trị lớn hơn 0.');
        if (command === 'release') {
          if (!less(vector, process.allocation)) throw new Error('Không thể trả nhiều hơn lượng tài nguyên đang giữ.');
          process.allocation = subtract(process.allocation, vector);
          state.available = add(state.available, vector);
          const granted = this.retryPending();
          return { message: `${process.id} đã trả [${vector.join(', ')}].${granted.length ? ' Đã cấp tiếp cho ' + granted.join(', ') + '.' : ''}`, changed: true };
        }
        if (process.pending) throw new Error(`${process.id} đang có yêu cầu chờ. Hãy xử lý yêu cầu đó trước.`);
        if (!less(vector, need(process))) throw new Error('Yêu cầu vượt quá nhu cầu còn lại của tiến trình.');
        if (state.mode === 'prevention' && (process.started || vector.some((v, i) => v !== process.max[i]))) {
          throw new Error('Chế độ phòng ngừa yêu cầu toàn bộ Max một lần, trước khi giữ tài nguyên.');
        }
        if (state.mode === 'prevention-order') {
          let highestHeld = -1;
          process.allocation.forEach((v, i) => { if (v > 0) highestHeld = i; });
          const lowestRequested = vector.findIndex(v => v > 0);
          if (highestHeld !== -1 && lowestRequested <= highestHeld) {
            throw new Error(`Vi phạm thứ tự tài nguyên (${state.names.join(' < ')}): ${process.id} đang giữ ${state.names[highestHeld]}, không được xin ${state.names[lowestRequested]} có thứ tự nhỏ hơn hoặc bằng.`);
          }
        }
        if (!this.canGrant(process, vector)) {
          process.pending = vector;
          process.queuedAt = Math.max(0, ...state.processes.map(p => p.queuedAt || 0)) + 1;
          return { message: `${process.id} đang chờ: ${less(vector, state.available) ? 'cấp phát sẽ khiến hệ thống không an toàn' : 'chưa đủ tài nguyên sẵn có'}.`, changed: true, warning: true };
        }
        this.grant(process, vector);
        return { message: `Đã cấp [${vector.join(', ')}] cho ${process.id}.`, changed: true };
      }
      throw new Error('Lệnh chưa đúng. Nhập help để xem cú pháp.');
    }
  }
  root.OSLab = { Simulation, analyze, need, waitForGraph, ragHasCycle, coffmanConditions, example };
})(typeof window !== 'undefined' ? window : globalThis);
