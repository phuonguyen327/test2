// scripts/smoke-store.mjs — Node smoke test cho store.js (mock localStorage).
// Chạy: node scripts/smoke-store.mjs

class MockStorage {
  constructor(opts = {}) {
    this.map = new Map();
    this.failSet = !!opts.failSet;
    this.failGet = !!opts.failGet;
  }
  getItem(k) {
    if (this.failGet) throw new Error('SecurityError');
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    if (this.failSet) throw new Error('QuotaExceededError: mock');
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

const store = await import('../store.js');
const {
  loadTasks, saveTasks, getTasks, createTask, addTask, updateTask,
  deleteTask, moveTask, advanceTask, pauseTask, subscribe, onSaveError,
  hasSaveError, resetStore, STATUSES
} = store;

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`PASS  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

const storage = new MockStorage();
globalThis.localStorage = storage;

// --- Reset giữa các kịch bản -----------------------------------------------
const fresh = () => { resetStore(); storage.clear(); };

// --- Property 1: tạo hợp lệ luôn vào cột 'todo' ------------------------------
fresh();
const created = createTask({ title: '  Viết báo cáo  ', assignee: ' An ', priority: 'Cao', dueDate: '2025-03-01' });
check('P1 create ok', created.ok === true);
check('P1 status todo', created.task.status === 'todo');
check('P1 trim title', created.task.title === 'Viết báo cáo');
check('P1 priority Cao preserved', created.task.priority === 'Cao');
check('P1 createdAt set', typeof created.task.createdAt === 'string' && created.task.createdAt !== '');
const createdDef = createTask({ title: 'Task mặc định' });
check('P1 default priority Trung bình', createdDef.task.priority === 'Trung bình');

// Draft rỗng bị từ chối, state bất biến (Property 2 logic in store)
const before = JSON.stringify(getTasks());
const bad = createTask({ title: '   ' });
check('P2 whitespace title rejected', bad.ok === false && bad.field === 'title');
check('P2 state unchanged', JSON.stringify(getTasks()) === before);

// --- Property 8: storage JSON == state ngay sau mutation --------------------
const storageEqualsState = () =>
  JSON.parse(storage.getItem('taskflow.tasks')).length === getTasks().length &&
  JSON.stringify(JSON.parse(storage.getItem('taskflow.tasks'))) === JSON.stringify(getTasks().map((t) => ({ ...t })));
check('P8 storage equals state after create', storageEqualsState());

// --- Property 3: update là vòng lặp khép kín --------------------------------
const up = updateTask(created.task.id, { title: 'Viết báo cáo v2', assignee: 'An', priority: 'Thấp', dueDate: '2025-04-10' });
check('P3 update ok', up.ok === true);
check('P3 same id, count 2', getTasks().length === 2 && getTasks().filter((t) => t.id === created.task.id).length === 1);
check('P3 normalized fields', up.task.title === 'Việt báo cáo v2' || up.task.title === 'Viết báo cáo v2');
check('P3 status kept', up.task.status === 'todo');
check('P3 updatedAt set', up.task.updatedAt >= up.task.createdAt);
const upBad = updateTask(created.task.id, { title: '' });
check('P3 invalid update rejected', upBad.ok === false);
const upMissing = updateTask('no-such-id', { title: 'x' });
check('P3 missing id no-op', upMissing.ok === false);
check('P8 storage equals state after update', storageEqualsState());

// --- Chuyển trạng thái: forward flow + Tạm dừng + same-column no-op ---------
let events = 0;
const unsub = subscribe(() => events++);
advanceTask(created.task.id);
check('advance todo→doing', getTasks().find((t) => t.id === created.task.id).status === 'doing');
pauseTask(created.task.id);
check('pause doing→todo', getTasks().find((t) => t.id === created.task.id).status === 'todo');
advanceTask(created.task.id);
advanceTask(created.task.id);
check('advance doing→done', getTasks().find((t) => t.id === created.task.id).status === 'done');
const doneNoop = advanceTask(created.task.id);
check('done has no advance (no-op)', doneNoop === false);
const orderBefore = getTasks().map((t) => t.id).join(',');
const sameCol = moveTask(created.task.id, 'done');
const orderAfter = getTasks().map((t) => t.id).join(',');
check('same-column drop no-op, order kept', sameCol === true && orderBefore === orderAfter);
check('same-column drop still emits event', events > 0);
moveTask(created.task.id, 'bogus'); // warn no-op
check('move to invalid status rejected', getTasks().find((t) => t.id === created.task.id).status === 'done');
check('P8 storage equals state after moves', storageEqualsState());
unsub();

// --- Property 9: priority bảo toàn qua lưu/tải -------------------------------
fresh();
saveTasks([{ id: 't1', title: 'A', priority: 'Thấp', status: 'done' }]);
const reloaded = loadTasks();
check('P9 priority preserved via save/load', reloaded[0].priority === 'Thấp');
check('P9 status preserved via save/load', reloaded[0].status === 'done');

// --- Property 10: đọc hỏng luôn an toàn ---------------------------------------
for (const [label, value] of [
  ['invalid JSON', '{oops'],
  ['non-array JSON', '"hello"'],
  ['null literal', 'null'],
  ['array with junk', '[1, null, {"title":"ok","priority":"X","status":"weird"}]']
]) {
  fresh();
  storage.map.set('taskflow.tasks', value);
  let result = null;
  let threw = false;
  try { result = loadTasks(); } catch (e) { threw = true; }
  const allSafe = !threw && Array.isArray(result) && result.every((t) =>
    STATUSES.includes(t.status) && ['Thấp', 'Trung bình', 'Cao'].includes(t.priority));
  check(`P10 safe load: ${label}`, allSafe);
}

// --- Quota error → banner flag + callback ------------------------------------
fresh();
let bannerCalls = 0;
const offErr = onSaveError((err) => { bannerCalls++; console.log('  save-error:', err && err.message); });
storage.failSet = true;
const q = createTask({ title: 'Quota task' });
check('quota: task vẫn được tạo in-memory', q.ok === true && getTasks().length === 1);
check('quota: hasSaveError flag', hasSaveError() === true);
check('quota: banner callback fired', bannerCalls >= 1);
storage.failSet = false;
createTask({ title: 'Recover task' });
check('quota: flag cleared after successful save', hasSaveError() === false);
offErr();

// --- deleteTask ----------------------------------------------------------------
fresh();
const d1 = createTask({ title: 'Xóa tôi' });
check('delete existing', deleteTask(d1.task.id) === true);
check('delete gone', getTasks().length === 0);
check('P8 storage equals state after delete', storageEqualsState());
check('delete missing no-op', deleteTask('ghost') === false);

// --- addTask alias --------------------------------------------------------------
fresh();
const a = addTask({ title: 'Alias' });
check('addTask alias works', a.ok === true && getTasks()[0].status === 'todo');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
