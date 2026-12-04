// Smoke check cho nút chuyển trạng thái theo vị trí thẻ (task 5.3) — Node + DOM shim.
// Cách chạy: node scripts/smoke-status-buttons.mjs
// Req 2.2, 2.4: todo → "Bắt đầu"; doing → "Tạm dừng" + "Hoàn thành"; done → không nút tiến.

// ---- DOM shim (đủ cho card + delegation + subscription re-render) ----
class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._parent = null;
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this.value = '';
    this._text = '';
    this._cls = '';
    this.hidden = false;
    this.open = false;
    this.type = '';
    this._listeners = {};
  }
  set className(v) { this._cls = String(v); }
  get className() { return this._cls; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  get childNodes() { return this.children; }
  appendChild(node) { node._parent = this; this.children.push(node); return node; }
  replaceChildren() { this.children = []; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(type, fn) { (this._listeners[type] ??= []).push(fn); }
  dispatch(type, event = {}) { for (const fn of this._listeners[type] ?? []) fn(event); }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatch('close'); }
  closest(selector) {
    let node = this;
    while (node) {
      if (matchesSelector(node, selector)) return node;
      node = node._parent;
    }
    return null;
  }
}

function matchesSelector(el, selector) {
  if (selector === '.card') return (el._cls || '').split(/\s+/).includes('card');
  if (selector === '[data-action]') return el.dataset && el.dataset.action != null;
  const m = selector.match(/^\[data-action="(.+)"\]$/);
  if (m) return el.dataset && el.dataset.action === m[1];
  return false;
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

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k)
};

globalThis.window = { confirm: () => true };

// Pre-seed board + cột + modal ids cần thiết.
getEl('board');
for (const s of ['todo', 'doing', 'done']) {
  getEl(`cards-${s}`);
  getEl(`count-${s}`);
}
getEl('stats-percent');
getEl('progress-bar');
getEl('progress-bar-wrap');
getEl('task-modal');
getEl('task-form');
getEl('modal-title');
getEl('modal-error');
getEl('btn-add');
getEl('btn-cancel');
getEl('btn-close-modal');
getEl('storage-banner');

// ---- Import store + ui ----
const store = await import('../store.js');
const { initUI, renderBoard, STRINGS } = await import('../ui.js');

const assert = (cond, msg) => {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; }
  else { console.log('ok  -', msg); }
};

const findCard = (status, id) =>
  getEl(`cards-${status}`).children.find((c) => c.className === 'card' && c.dataset.taskId === id);

const findBtn = (card, action) => {
  for (const child of card.children) {
    if (!child.children) continue;
    const btn = child.children.find((b) => b.dataset && b.dataset.action === action);
    if (btn) return btn;
  }
  return null;
};

const allButtons = (card) =>
  card.children.flatMap((child) => (child.children || []).filter((b) => b.dataset && b.dataset.action));

const statusButtons = (card) =>
  card.children.find((c) => c.className === 'card-status-actions');

store.resetStore();
initUI();

// Seed: 1 task mỗi cột (qua saveTasks để ép ràng buộc).
const seeded = [
  { id: 't1', title: 'Task A', assignee: 'An', priority: 'Cao', dueDate: '', status: 'todo' },
  { id: 't2', title: 'Task B', assignee: 'Bình', priority: 'Trung bình', dueDate: '', status: 'doing' },
  { id: 't3', title: 'Task C', assignee: 'Cường', priority: 'Thấp', dueDate: '', status: 'done' }
];
store.saveTasks(seeded);
store.getTasks(); // trigger không cần — render thủ công:
renderBoard(store.getTasks(), '', 'Tất cả');

// 1. Vị trí thẻ quyết định nút (Req 2.4).
const cardTodo = findCard('todo', 't1');
const cardDoing = findCard('doing', 't2');
const cardDone = findCard('done', 't3');
assert(cardTodo && cardDoing && cardDone, 'mỗi cột có thẻ tương ứng');

const btnStart = findBtn(cardTodo, 'advance');
assert(btnStart && btnStart.textContent === STRINGS.start, 'thẻ todo có đúng 1 nút "Bắt đầu" (advance)');
assert(!findBtn(cardTodo, 'pause'), 'thẻ todo không có nút Tạm dừng');

const btnPause = findBtn(cardDoing, 'pause');
const btnComplete = findBtn(cardDoing, 'advance');
assert(btnPause && btnPause.textContent === STRINGS.pause, 'thẻ doing có nút "Tạm dừng" (pause)');
assert(btnComplete && btnComplete.textContent === STRINGS.complete, 'thẻ doing có nút "Hoàn thành" (advance)');

assert(!statusButtons(cardDone) || statusButtons(cardDone).children.length === 0,
  'thẻ done KHÔNG có nút chuyển trạng thái');
assert(!findBtn(cardDone, 'advance') && !findBtn(cardDone, 'pause'), 'thẻ done không có nút tiến/lùi');

// Thứ tự nút doing: Tạm dừng trước, Hoàn thành sau (theo tasks.md).
const sb = statusButtons(cardDoing);
assert(sb.children[0] === btnPause && sb.children[1] === btnComplete,
  'cột doing: Tạm dừng đứng trước Hoàn thành');

// 2. Click "Bắt đầu" (delegation trên board) → todo→doing, board re-render.
getEl('board').dispatch('click', { target: btnStart });
let t = store.getTasks().find((x) => x.id === 't1');
assert(t.status === 'doing', 'bấm "Bắt đầu": t1 chuyển sang doing (Req 2.2)');
assert(findCard('doing', 't1') && !findCard('todo', 't1'),
  'board re-render: thẻ t1 sang cột Đang làm');

// 3. Click "Hoàn thành" → doing→done.
const t1DoingCard = findCard('doing', 't1');
const t1CompleteBtn = findBtn(t1DoingCard, 'advance');
assert(t1CompleteBtn && t1CompleteBtn.textContent === STRINGS.complete, 't1 ở doing có nút "Hoàn thành"');
getEl('board').dispatch('click', { target: t1CompleteBtn });
t = store.getTasks().find((x) => x.id === 't1');
assert(t.status === 'done', 'bấm "Hoàn thành": t1 → done');
assert(findCard('done', 't1'), 'thẻ t1 render ở cột Hoàn thành');
assert(!findBtn(findCard('done', 't1'), 'advance'), 't1 sau khi done không còn nút tiến');

// 4. Click "Tạm dừng" trên t2 (doing) → về todo.
getEl('board').dispatch('click', { target: btnPause });
t = store.getTasks().find((x) => x.id === 't2');
assert(t.status === 'todo', 'bấm "Tạm dừng": t2 doing → todo');
assert(findCard('todo', 't2'), 'thẻ t2 render lại cột Cần làm');
const t2Start = findBtn(findCard('todo', 't2'), 'advance');
assert(t2Start && t2Start.textContent === STRINGS.start, 't2 ở todo có nút "Bắt đầu" trở lại');

// 5. advanceTask trên done → no-op (không có nút, API cũng chặn).
const t3Card = findCard('done', 't3');
getEl('board').dispatch('click', { target: t3Card.children[0] }); // không phải nút → không đổi
t = store.getTasks().find((x) => x.id === 't3');
assert(t.status === 'done', 'thẻ done giữ nguyên khi bấm ngoài nút');

// 6. Badge + percent cập nhật sau chuyển trạng thái (Req 4.3).
assert(getEl('count-todo').textContent === '1', 'badge todo = 1 sau các chuyển');
assert(getEl('count-doing').textContent === '0', 'badge doing = 0');
assert(getEl('count-done').textContent === '2', 'badge done = 2');
assert(getEl('stats-percent').textContent === '67%', 'percent = 67% (2/3 done)');

// 7. Mutation được persist (Req 5.1).
const persisted = JSON.parse(storageMap.get('taskflow.tasks'));
assert(persisted.find((x) => x.id === 't1').status === 'done', 'chuyển trạng thái được lưu localStorage');

// 8. STRINGS cho nút.
for (const key of ['start', 'pause', 'complete']) {
  assert(typeof STRINGS[key] === 'string' && STRINGS[key].length > 0, `STRINGS.${key} có giá trị`);
}

console.log(process.exitCode ? '\nSMOKE FAILED' : '\nSMOKE PASSED');

