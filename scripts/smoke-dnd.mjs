// Smoke check cho drag-and-drop (task 5.4, Req 2.3) — chạy bằng Node,
// DOM shim theo pattern scripts/smoke-ui.mjs (mở rộng classList).
// Cách chạy: node scripts/smoke-dnd.mjs

// ---- Micro-DOM shim (classList + dataset) ----
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this._text = '';
    this._classes = new Set();
    this.hidden = false;
    this.classList = makeClassList(this._classes);
  }
  set className(v) {
    this._classes.clear();
    for (const c of String(v).split(/\s+/)) if (c) this._classes.add(c);
  }
  get className() { return [...this._classes].join(' '); }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  get childNodes() { return this.children; }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren() { this.children = []; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(type, fn) { (this._listeners ??= {})[type] ??= []; this._listeners[type].push(fn); }
  dispatch(type, event = {}) {
    for (const fn of (this._listeners ?? {})[type] ?? []) fn(event);
  }
  focus() {}
}

function makeClassList(set) {
  return {
    add: (...cs) => cs.forEach((c) => set.add(c)),
    remove: (...cs) => cs.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c)
  };
}

const registry = new Map();
function getEl(id) {
  if (!registry.has(id)) registry.set(id, new El('div'));
  return registry.get(id);
}

globalThis.document = {
  title: '',
  createElement: (tag) => new El(tag),
  getElementById: (id) => getEl(id),
  querySelectorAll: () => []
};

// Cột với data-status như index.html.
const columnFor = (s) => {
  const col = getEl(`column-${s}`);
  col.dataset.status = s;
  return col;
};
columnFor('todo');
columnFor('doing');
columnFor('done');

// dataTransfer giả lập: giữ chuỗi đã setData.
function makeDataTransfer() {
  const store = {};
  return {
    setData: (t, v) => { store[t] = String(v); },
    getData: (t) => store[t] ?? '',
    dropEffect: 'none',
    effectAllowed: 'none'
  };
}

// ---- Import sau khi DOM shim sẵn sàng ----
const { renderBoard, initUI, bindDragAndDrop } = await import('../ui.js');
const store = await import('../store.js');
const { createTask, getTasks, moveTask } = store;

const assert = (cond, msg) => {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; }
  else { console.log('ok  -', msg); }
};

// ---- Chuẩn bị dữ liệu + board ----
const r1 = createTask({ title: 'Viết báo cáo', assignee: 'An', priority: 'Cao', dueDate: '2025-01-31' });
const r2 = createTask({ title: 'Fix bug login', assignee: 'Bình', priority: 'Thấp', dueDate: '' });
assert(r1.ok && r2.ok, 'tạo 2 task ban đầu (cột todo)');

let latestTasks = null;
const unsub = store.subscribe((t) => { latestTasks = t; });

initUI();
renderBoard(getTasks(), '', 'Tất cả');
assert(getEl('cards-todo').children.length === 2, 'render ban đầu: 2 thẻ ở cột todo');

const cardA = getEl('cards-todo').children[0];
const taskA = getTasks().find((t) => t.title === 'Viết báo cáo');
assert(cardA.dataset.taskId === taskA.id, 'thẻ có data-task-id đúng');

// ---- 1. dragstart: card draggable, .dragging, id lưu vào dataTransfer ----
assert(cardA.getAttribute('draggable') === 'true', 'card có attribute draggable=true');
const dt = makeDataTransfer();
cardA.dispatch('dragstart', { dataTransfer: dt });
assert(cardA.classList.contains('dragging'), 'dragstart thêm class .dragging lên card');
assert(dt.getData('text/plain') === taskA.id, 'dragstart lưu task.id vào dataTransfer');

// ---- 2. dragover: preventDefault + .drag-over; dragleave gỡ ----
let prevented = false;
const colDoing = getEl('column-doing');
colDoing.dispatch('dragover', { preventDefault: () => { prevented = true; }, dataTransfer: makeDataTransfer() });
assert(prevented, 'dragover gọi preventDefault');
assert(colDoing.classList.contains('drag-over'), 'dragover thêm class .drag-over lên cột');
colDoing.dispatch('dragleave', {});
assert(!colDoing.classList.contains('drag-over'), 'dragleave gỡ class .drag-over');

// ---- 3. drop: moveTask(id, cột đích), cột đích là doing ----
colDoing.dispatch('dragover', { preventDefault: () => {}, dataTransfer: dt });
colDoing.dispatch('drop', { preventDefault: () => {}, dataTransfer: dt });
assert(!colDoing.classList.contains('drag-over'), 'drop gỡ class .drag-over');
const afterDrop = getTasks().find((t) => t.id === taskA.id);
assert(afterDrop.status === 'doing', 'thả vào cột doing → task.status = doing (Req 2.3)');
assert(latestTasks != null, 'moveTask phát tasks:changed');

// initUI đã subscribe → board tự re-render sau mutation.
assert(
  getEl('cards-doing').children.some((c) => c.dataset.taskId === taskA.id),
  'thẻ render lại trong cột doing sau drop'
);
assert(
  !getEl('cards-todo').children.some((c) => c.dataset.taskId === taskA.id),
  'thẻ rời khỏi cột todo sau drop'
);

// ---- 4. dragend gỡ .dragging ----
cardA.dispatch('dragend', {});
assert(!cardA.classList.contains('dragging'), 'dragend gỡ class .dragging');

// ---- 5. Kéo thẻ sang cột done, và drop về chính cột nguồn (no-op) ----
const cardB = getEl('cards-todo').children[0];
const taskB = getTasks().find((t) => t.id === cardB.dataset.taskId);
const dtB = makeDataTransfer();
cardB.dispatch('dragstart', { dataTransfer: dtB });
getEl('column-done').dispatch('drop', { preventDefault: () => {}, dataTransfer: dtB });
assert(getTasks().find((t) => t.id === taskB.id).status === 'done', 'thả vào cột done → status = done');

// Drop thẻ đã làm lên chính cột doing: status không đổi (no-op, không lỗi).
const cardA2 = getEl('cards-doing').children.find((c) => c.dataset.taskId === taskA.id);
const dtA2 = makeDataTransfer();
cardA2.dispatch('dragstart', { dataTransfer: dtA2 });
getEl('column-doing').dispatch('drop', { preventDefault: () => {}, dataTransfer: dtA2 });
assert(getTasks().find((t) => t.id === taskA.id).status === 'doing', 'drop vào cột nguồn: status không đổi (no-op)');

// ---- 6. bindDragAndDrop tùy chỉnh onMove ----
let movedWith = null;
bindDragAndDrop((id, status) => { movedWith = { id, status }; });
const dt3 = makeDataTransfer();
cardA2.dispatch('dragstart', { dataTransfer: dt3 });
getEl('column-todo').dispatch('drop', { preventDefault: () => {}, dataTransfer: dt3 });
assert(movedWith && movedWith.id === taskA.id && movedWith.status === 'todo',
  'bindDragAndDrop(onMove) gọi onMove(id, cột đích)');

unsub();
console.log(process.exitCode ? '\nSMOKE FAILED' : '\nSMOKE PASSED');
