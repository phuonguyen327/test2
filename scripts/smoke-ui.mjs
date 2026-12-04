// Smoke check cho ui.js (task 5.1) — chạy bằng Node, DOM shim tối thiểu.
// Cách chạy: node scripts/smoke-ui.mjs

// ---- Micro-DOM shim ----
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attrs = {};
    this._text = '';
    this._cls = '';
    this.hidden = false;
  }
  set className(v) { this._cls = String(v); }
  get className() { return this._cls; }
  set textContent(v) { this._text = String(v); }
  get textContent() { return this._text; }
  get childNodes() { return this.children; }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren() { this.children = []; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  addEventListener(type, fn) { (this._listeners ??= {})[type] ??= []; this._listeners[type].push(fn); }
  dispatch(type, event = {}) { for (const fn of (this._listeners ?? {})[type] ?? []) fn(event); }
  focus() {}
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

// ---- Import ui.js sau khi DOM sẵn sàng ----
const { renderBoard, renderStats, STRINGS, initUI } = await import('../ui.js');

// ---- Dữ liệu mẫu ----
const tasks = [
  { id: 'a', title: 'Viết báo cáo', description: 'Bản tổng kết quý', assignee: 'An', priority: 'Cao', dueDate: '2025-01-31', status: 'todo' },
  { id: 'b', title: 'Fix bug login', description: '', assignee: 'Bình', priority: 'Thấp', dueDate: '', status: 'doing' },
  { id: 'c', title: 'Deploy', description: '', assignee: 'Cường', priority: 'Trung bình', dueDate: '', status: 'done' },
  { id: 'd', title: 'Viết tài liệu', description: '', assignee: 'An', priority: 'Trung bình', dueDate: '', status: 'todo' }
];

const assert = (cond, msg) => {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; }
  else { console.log('ok  -', msg); }
};

// 1. renderBoard không filter: mỗi cột đúng số thẻ, badge đúng, percent 25%.
renderBoard(tasks, '', 'Tất cả');
assert(getEl('cards-todo').children.every((c) => c.className === 'card'), 'cột todo chỉ chứa card');
assert(getEl('cards-todo').children.length === 2, 'cột todo có 2 thẻ');
assert(getEl('cards-doing').children.length === 1, 'cột doing có 1 thẻ');
assert(getEl('cards-done').children.length === 1, 'cột done có 1 thẻ');
assert(getEl('count-todo').textContent === '2', 'badge todo = 2');
assert(getEl('count-doing').textContent === '1', 'badge doing = 1');
assert(getEl('count-done').textContent === '1', 'badge done = 1');
assert(getEl('stats-percent').textContent === '25%', 'percent = 25%');
assert(getEl('progress-bar').style.width === '25%', 'progress width = 25%');

// Nội dung thẻ: title, assignee, badge ưu tiên, hạn chót.
const cardA = getEl('cards-todo').children[0];
assert(cardA.dataset.taskId === 'a', 'card có data-task-id');
assert(cardA.children[0].textContent === 'Viết báo cáo', 'card hiển thị tiêu đề');
assert(cardA.children[2].children[0].textContent === 'An', 'card hiển thị assignee');
const prioBadge = cardA.children[2].children[1];
assert(prioBadge.dataset.priority === 'Cao' && prioBadge.textContent === 'Cao', 'badge ưu tiên Cao');
const due = cardA.children[2].children[2];
assert(due.textContent.includes('2025-01-31'), 'card hiển thị hạn chót');

// 2. Lọc query 'an' → chỉ thẻ của An hiển thị (title/assignee, không hoa/thường).
renderBoard(tasks, 'an', 'Tất cả');
assert(getEl('cards-todo').children.length === 2, "query 'an': 2 thẻ (báo cáo + tài liệu của An)");
const cardCount = (id) => getEl(id).children.filter((c) => c.className === 'card').length;
assert(cardCount('cards-doing') === 0, "query 'an': cột doing không có thẻ");
assert(getEl('cards-doing').children[0].className === 'empty-hint', 'cột trống có gợi ý empty-hint');

// 3. Lọc ưu tiên Cao → chỉ 1 thẻ; badge cập nhật theo thẻ hiển thị.
renderBoard(tasks, '', 'Cao');
assert(getEl('cards-todo').children.length === 1, "lọc 'Cao': 1 thẻ todo");
assert(cardCount('cards-doing') === 0, "lọc 'Cao': doing không có thẻ");
assert(getEl('count-todo').textContent === '1', 'badge todo đếm thẻ hiển thị = 1');

// 4. renderStats độc lập: đặt tay counts + percent, clamped 0–100.
renderStats({ todo: 9, doing: 9, done: 9 }, 150);
assert(getEl('progress-bar').style.width === '100%', 'percent > 100 bị kẹp về 100%');

// 5. initUI: API render + banner save error.
const ui = initUI();
ui.showSaveError();
assert(getEl('storage-banner').hidden === false, 'banner lỗi lưu trữ hiện');
ui.hideSaveError();
assert(getEl('storage-banner').hidden === true, 'banner lỗi lưu trữ ẩn');

// 6. STRINGS: khóa i18n cần thiết đều có chuỗi tiếng Việt.
for (const key of ['appTitle', 'addTask', 'columnTodo', 'columnDoing', 'columnDone',
  'edit', 'remove', 'start', 'pause', 'complete', 'errorTitleRequired',
  'deleteConfirm', 'storageError', 'emptyColumn']) {
  assert(typeof STRINGS[key] === 'string' && STRINGS[key].length > 0, `STRINGS.${key} có giá trị`);
}

console.log(process.exitCode ? '\nSMOKE FAILED' : '\nSMOKE PASSED');
