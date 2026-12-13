const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../js/simulation.js');
const { Simulation, analyze, waitForGraph, ragHasCycle, coffmanConditions } = globalThis.OSLab;

function conservation(state) {
  state.total.forEach((value, i) => assert.equal(value, state.available[i] + state.processes.reduce((n, p) => n + p.allocation[i], 0)));
  assert.ok(state.available.every(n => n >= 0));
}

test('Banker sample produces a valid sequence without mutating state', () => {
  const sim = new Simulation();
  const before = JSON.stringify(sim.state);
  const result = analyze(sim.state);
  assert.equal(result.safe, true);
  assert.equal(new Set(result.sequence).size, 5);
  assert.equal(JSON.stringify(sim.state), before);
  conservation(sim.state);
});

test('a grant that is available but unsafe waits, preserving allocation', () => {
  const sim = new Simulation(); sim.reset();
  sim.execute('resource init A=1 B=1');
  sim.execute('process add P1 max=1,1'); sim.execute('process add P2 max=1,1');
  sim.execute('request P1 1,0');
  const result = sim.execute('request P2 0,1');
  assert.equal(result.warning, true);
  assert.deepEqual(sim.state.available, [0, 1]);
  assert.deepEqual(sim.state.processes[1].allocation, [0, 0]);
  assert.equal(analyze(sim.state).safe, true);
  conservation(sim.state);
});

test('deadlock detection and cancellation unblock the waiting process', () => {
  const sim = new Simulation(); sim.load('deadlock');
  assert.deepEqual(analyze(sim.state, true).blocked, ['P1', 'P2']);
  sim.execute('process cancel P2');
  assert.equal(analyze(sim.state, true).safe, true);
  assert.equal(sim.state.processes[0].pending, null);
  assert.deepEqual(sim.state.processes[0].allocation, [1, 1]);
  conservation(sim.state);
});

test('prevention never grants a partial package and blocks repeat acquisition', () => {
  const sim = new Simulation(); sim.load('prevention');
  assert.deepEqual(sim.state.processes[1].allocation, [0, 0, 0]);
  sim.execute('process cancel P1');
  assert.deepEqual(sim.state.processes[0].allocation, [3, 2, 3]);
  sim.execute('release P2 1,0,0');
  assert.throws(() => sim.execute('request P2 1,0,0'), /toàn bộ Max/);
  conservation(sim.state);
});

test('invalid requests and invalid initialization leave state untouched', () => {
  const sim = new Simulation();
  for (const command of ['request P2 8,0,0', 'release P1 1,0,0', 'process add P1 max=1,1,1', 'request P2 1,-1,0', 'mode detection', 'safe extra']) {
    const before = JSON.stringify(sim.state);
    assert.throws(() => sim.execute(command));
    assert.equal(JSON.stringify(sim.state), before);
  }
  sim.reset();
  const before = JSON.stringify(sim.state);
  assert.throws(() => sim.execute('resource init A=5 A=6'));
  assert.equal(JSON.stringify(sim.state), before);
});

test('resource conservation holds across a sequence of valid operations', () => {
  const sim = new Simulation();
  for (const command of ['request P2 1,0,2', 'release P2 1,0,1', 'process add P6 max=3,2,2', 'request P6 1,1,1', 'process cancel P3', 'process cancel P6']) {
    sim.execute(command); conservation(sim.state);
  }
});

test('non-holder waiting for a resource is not misreported as part of deadlock', () => {
  const sim = new Simulation(); sim.load('prevention');
  assert.equal(analyze(sim.state, true).safe, true);
  conservation(sim.state);
});

test('prevention-order enforces strict resource ordering A < B < C', () => {
  const sim = new Simulation(); sim.load('prevention-order');
  // P1 đang giữ B (index 1) -> xin A (index 0) phải bị từ chối.
  assert.throws(() => sim.execute('request P1 1,0,0'), /Vi phạm thứ tự tài nguyên/);
  // P1 xin C (index 2 > 1) hợp lệ.
  sim.execute('request P1 0,0,1');
  assert.deepEqual(sim.state.processes[0].allocation, [0, 1, 1]);
  const coffman = coffmanConditions(sim.state, null);
  assert.equal(coffman[3].status, 'broken');
  conservation(sim.state);
});

test('Wait-for Graph detects exact cycle and rejects multi-instance', () => {
  const sim = new Simulation();
  assert.equal(waitForGraph(sim.state).applicable, false);
  assert.throws(() => sim.execute('view wfg'), /đúng 1 đơn vị/);

  sim.load('wfg');
  const wfg = waitForGraph(sim.state);
  assert.equal(wfg.applicable, true);
  assert.equal(wfg.hasCycle, true);
  assert.deepEqual([...wfg.cycleNodes].sort(), ['P1', 'P2', 'P3', 'P5']);
  assert.equal(sim.execute('view wfg').view, 'wfg');
  conservation(sim.state);
});

test('counterexample has a RAG cycle without deadlock', () => {
  const sim = new Simulation(); sim.load('cycle-safe');
  assert.equal(ragHasCycle(sim.state), true);
  const res = analyze(sim.state, true);
  assert.equal(res.safe, true);
  assert.equal(res.ragCycle, true);
  conservation(sim.state);
});

test('multi-instance detection identifies deadlocked set P1..P4', () => {
  const sim = new Simulation(); sim.load('detect');
  const res = analyze(sim.state, true);
  assert.equal(res.safe, false);
  assert.deepEqual(res.blocked, ['P1', 'P2', 'P3', 'P4']);
  conservation(sim.state);
});
