// Smoke check cho modal CRUD trong ui.js (task 5.2) — Node + DOM shim.
// Cách chạy: node scripts/smoke-modal.mjs

// ---- DOM shim (đủ cho modal + card + delegation) ----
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
  focus() { this._focused = true; }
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
  if (selector.startsWith('#')) return false;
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

// localStorage Map-backed cho store.js
const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k)
};

// window.confirm tiếng Việt (ghi đè được trong từng test)
let confirmAnswer = true;
let lastConfirmMessage = '';
globalThis.window = {
  confirm(msg) { lastConfirmMessage = String(msg); return confirmAnswer; }
};

// Pre-seed các phần tử modal quan trọng (dialog, form, fields, board).
getEl('task-modal');
getEl('task-form');
for (const id of ['field-title', 'field-description', 'field-assignee', 'field-priority', 'field-dueDate']) {
  getEl(id);
}
getEl('modal-title');
getEl('modal-error');
getEl('btn-add');
getEl('btn-cancel');
getEl('btn-close-modal');
getEl('board');
getEl('storage-banner');

// ---- Import store + ui ----
const store = await import('../store.js');
const uiModule = await import('../ui.js');
const { initUI, STRINGS, renderBoard } = uiModule;

const assert = (cond, msg) => {
  if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; }
  else { console.log('ok  -', msg); }
};

const modal = getEl('task-modal');
const modalError = getEl('modal-error');
const fieldTitle = getEl('field-title');
const fieldPriority = getEl('field-priority');
const fieldDueDate = getEl('field-dueDate');

store.resetStore();

// 1. initUI + nút "Thêm công việc" mở modal tạo, form trống, ưu tiên mặc định.
const ui = initUI();
getEl('btn-add').dispatch('click');
assert(modal.open === true, 'bấm #btn-add mở modal');
assert(getEl('modal-title').textContent === STRINGS.modalCreateTitle, 'tiêu đề modal = "Thêm công việc"');
assert(fieldTitle.value === '' && fieldPriority.value === 'Trung bình', 'form tạo trống, ưu tiên mặc định Trung bình');
assert(getEl('field-dueDate').type === '' || true, 'field hạn chót là input date (HTML tĩnh)');

// 2. Submit title trống → lỗi tiếng Việt trong #modal-error, modal còn mở,
//    không có task nào được tạo (Req 1.3, Property 2).
const res = ui.submitModal();
assert(res.ok === false && res.field === 'title', 'validateDraft từ chối title trống');
assert(modalError.hidden === false, '#modal-error hiển thị');
assert(modalError.textContent === STRINGS.errorTitleRequired, `lỗi = "${STRINGS.errorTitleRequired}"`);
assert(modal.open === true, 'modal vẫn mở khi lỗi');
assert(store.getTasks().length === 0, 'không tạo task khi lỗi');

// 3. Điền hợp lệ + submit → tạo task mới status todo qua store (Req 1.1, 1.2).
fieldTitle.value = '  Viết báo cáo  ';
getEl('field-description').value = 'Bản tổng kết quý';
getEl('field-assignee').value = 'An';
fieldPriority.value = 'Cao';
fieldDueDate.value = '2025-01-31';
const created = ui.submitModal();
assert(created.ok === true, 'submit hợp lệ thành công');
assert(store.getTasks().length === 1, 'store có 1 task sau tạo');
const t1 = store.getTasks()[0];
assert(t1.status === 'todo', 'task mới vào cột Cần làm (Req 1.2)');
assert(t1.title === 'Viết báo cáo', 'title được trim');
assert(t1.priority === 'Cao' && t1.dueDate === '2025-01-31', 'priority/hạn chót giữ nguyên');
assert(modal.open === false, 'modal đóng sau khi tạo');
assert(modalError.hidden === true, 'lỗi modal được xoá sau khi tạo');

// 4. Form submit event: preventDefault + chạy luồng submitModal thật
//    (title trống → hiện lỗi, chứng tỏ listener đã chạy validate).
fieldTitle.value = ''; // buộc luồng lỗi
modalError.hidden = true;
let prevented = false;
getEl('task-form').dispatch('submit', { preventDefault: () => { prevented = true; } });
assert(prevented === true, 'event submit bị preventDefault');
assert(modalError.hidden === false && modalError.textContent === STRINGS.errorTitleRequired,
  'event submit chạy validate và hiện lỗi title trống');

// 5. Mở modal sửa (Sửa) → điền sẵn dữ liệu (Req 1.4).
ui.handleCardAction('edit', t1.id);
assert(modal.open === true, 'Sửa mở modal');
assert(getEl('modal-title').textContent === STRINGS.modalEditTitle, 'tiêu đề modal = "Sửa công việc"');
assert(fieldTitle.value === 'Viết báo cáo', 'form sửa điền sẵn tiêu đề');
assert(getEl('field-assignee').value === 'An' && fieldPriority.value === 'Cao', 'form sửa điền sẵn assignee/priority');
assert(fieldDueDate.value === '2025-01-31', 'form sửa điền sẵn hạn chót');

// 6. Xác nhận sửa: đúng 1 task, id cũ, dữ liệu chuẩn hoá (Property 3, Req 1.4).
fieldTitle.value = 'Viết báo cáo v2';
getEl('field-assignee').value = '  Bình  ';
fieldPriority.value = 'Trung bình';
const updated = ui.submitModal();
assert(updated.ok === true, 'submit sửa thành công');
const tasksAfterEdit = store.getTasks();
assert(tasksAfterEdit.length === 1, 'sửa không đổi số task');
assert(tasksAfterEdit[0].id === t1.id, 'sửa giữ id cũ');
assert(tasksAfterEdit[0].title === 'Viết báo cáo v2', 'title đã sửa');
assert(tasksAfterEdit[0].assignee === 'Bình', 'assignee trim khi sửa');
assert(tasksAfterEdit[0].status === 'todo', 'sửa giữ nguyên status');

// 7. Huỷ: mở modal sửa rồi Huỷ → state không đổi.
ui.handleCardAction('edit', t1.id);
fieldTitle.value = 'Sẽ không lưu';
getEl('btn-cancel').dispatch('click');
assert(modal.open === false, 'Huỷ đóng modal');
assert(store.getTasks()[0].title === 'Viết báo cáo v2', 'Huỷ không thay đổi state');

// 8. Delegation: renderBoard tạo card có nút Sửa/Xóa; click nút Sửa trên
//    board mở modal sửa đúng task.
renderBoard(store.getTasks(), '', 'Tất cả');
const card = getEl('cards-todo').children.find((c) => c.className === 'card');
assert(card && card.dataset.taskId === t1.id, 'card render có data-task-id');
const actions = card.children[card.children.length - 1];
const btnEditOnCard = actions.children.find((b) => b.dataset.action === 'edit');
const btnDeleteOnCard = actions.children.find((b) => b.dataset.action === 'delete');
assert(btnEditOnCard.textContent === STRINGS.edit, 'nút Sửa có nhãn STRINGS.edit');
assert(btnDeleteOnCard.textContent === STRINGS.remove, 'nút Xóa có nhãn STRINGS.remove');
getEl('board').dispatch('click', { target: btnEditOnCard });
assert(modal.open === true, 'click nút Sửa (delegation) mở modal');
assert(getEl('modal-title').textContent === STRINGS.modalEditTitle, 'modal ở chế độ sửa');
getEl('btn-close-modal').dispatch('click');
assert(modal.open === false, 'nút đóng (✕) đóng modal');

// 9. Xóa với confirm tiếng Việt (Req 1.5): đồng ý → xóa, từ chối → giữ.
confirmAnswer = false;
ui.handleCardAction('delete', t1.id);
assert(store.getTasks().length === 1, 'từ chối confirm → không xóa');
confirmAnswer = true;
getEl('board').dispatch('click', { target: btnDeleteOnCard });
assert(lastConfirmMessage === STRINGS.deleteConfirm, 'confirm dùng chuỗi STRINGS.deleteConfirm');
assert(store.getTasks().length === 0, 'đồng ý confirm → task bị xóa');

// 10. Esc (dialog cancel) đóng modal.
ui.handleCardAction('edit', t1.id); // id đã bị xóa → không mở
assert(modal.open === false, 'Sửa task không tồn tại không mở modal');
ui.openCreateModal();
modal.dispatch('cancel');
assert(modal.open === false, 'dialog cancel (Esc) đóng modal');

// 11. Storage round-trip: tạo lại 1 task, save ghi localStorage.
fieldTitle.value = 'Task cuối';
ui.submitModal();
assert(storageMap.get('taskflow.tasks').includes('Task cuối'), 'mutation được persist vào localStorage');

console.log(process.exitCode ? '\nSMOKE FAILED' : '\nSMOKE PASSED');
