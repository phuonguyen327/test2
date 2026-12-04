// script.js — TaskFlow single-file bundle (no ES modules, file:// friendly).
// Merged from: validate.js, filter.js, stats.js, store.js, ui.js, app.js.
// All identifiers share one top-level scope.
//
// Collision resolutions:
//  - PRIORITIES: defined in validate.js and filter.js (identical) → one declaration.
//  - STATUSES: defined in stats.js and store.js (identical) → one declaration.
//  - DATE_RE: defined in validate.js and store.js (identical) → one declaration.

// ===========================================================================
// validate.js — pure form validation for TaskFlow drafts.
// No DOM, no storage.
// ===========================================================================

const PRIORITIES = ['Thấp', 'Trung bình', 'Cao'];
const DEFAULT_PRIORITY = 'Trung bình';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalize a due date: keep it only if it matches 'YYYY-MM-DD' and is a real
 * calendar date; anything else becomes ''.
 * @param {unknown} value
 * @returns {string}
 */
function normalizeDueDate(value) {
  if (typeof value !== 'string') return '';
  const s = value.trim();
  if (!DATE_RE.test(s)) return '';
  const [y, mo, d] = s.split('-').map(Number);
  // Reject well-formed patterns that are not real dates (e.g. 2024-02-31).
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return s;
}

/**
 * Validate and normalize a task draft.
 * @param {object} draft
 * @returns {{ok: true, task: object} | {ok: false, field: string, message: string}}
 */
function validateDraft(draft) {
  const source = draft == null ? {} : draft;

  const title = typeof source.title === 'string' ? source.title.trim() : '';
  if (title === '') {
    return { ok: false, field: 'title', message: 'Tiêu đề không được để trống.' };
  }

  const priority =
    typeof source.priority === 'string' && PRIORITIES.includes(source.priority)
      ? source.priority
      : DEFAULT_PRIORITY;

  return {
    ok: true,
    task: {
      title,
      description: typeof source.description === 'string' ? source.description.trim() : '',
      assignee: typeof source.assignee === 'string' ? source.assignee.trim() : '',
      priority,
      dueDate: normalizeDueDate(source.dueDate)
    }
  };
}

// ===========================================================================
// filter.js — tìm kiếm + lọc (pure functions, không chạm DOM/storage)
// (PRIORITIES đã khai báo ở phần validate.js — dùng chung.)
// ===========================================================================

const ALL_PRIORITY = 'Tất cả';

/**
 * Khớp từ khóa với tiêu đề hoặc người phụ trách (không phân biệt hoa/thường).
 * Query rỗng (sau trim) → true.
 */
function matchesQuery(task, query) {
  const q = String(query == null ? '' : query).trim().toLowerCase();
  if (q === '') return true;
  const title = String(task.title == null ? '' : task.title).toLowerCase();
  const assignee = String(task.assignee == null ? '' : task.assignee).toLowerCase();
  return title.includes(q) || assignee.includes(q);
}

/**
 * Khớp mức ưu tiên: 'Tất cả' → true; ngược lại so sánh bằng task.priority.
 */
function matchesPriority(task, p) {
  const priority = p == null || p === '' ? ALL_PRIORITY : p;
  if (priority === ALL_PRIORITY) return true;
  return task.priority === priority;
}

/**
 * Thẻ hiển thị khi và chỉ khi thoả cả tìm kiếm VÀ lọc (AND).
 */
function isVisible(task, query, p) {
  return matchesQuery(task, query) && matchesPriority(task, p);
}

/**
 * Trả về mảng task hiển thị theo query + priority filter.
 */
function visibleTasks(tasks, query, p) {
  if (!Array.isArray(tasks)) return [];
  return tasks.filter((t) => isVisible(t, query, p));
}

// ===========================================================================
// stats.js — thống kê thuần: đếm cột, phần trăm hoàn thành.
// (STATUSES dùng chung với store.js bên dưới.)
// ===========================================================================

const STATUSES = ['todo', 'doing', 'done'];

/**
 * Đếm số thẻ theo từng cột trạng thái.
 * @param {Array<{status: string}>} tasks
 * @returns {{todo: number, doing: number, done: number}}
 */
function countByStatus(tasks) {
  const counts = { todo: 0, doing: 0, done: 0 };
  if (!Array.isArray(tasks)) return counts;
  for (const task of tasks) {
    const status = task && task.status;
    if (status === 'todo' || status === 'doing' || status === 'done') {
      counts[status] += 1;
    }
  }
  return counts;
}

/**
 * Phần trăm hoàn thành: done/total*100, làm tròn 0 chữ số; 0 khi rỗng.
 * @param {Array<{status: string}>} tasks
 * @returns {number}
 */
function completionPercent(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) return 0;
  const total = tasks.length;
  const done = tasks.filter((t) => t && t.status === 'done').length;
  return Math.round((done / total) * 100);
}

// ===========================================================================
// store.js — state + persistence (LocalStorage) cho TaskFlow.
// (validateDraft, PRIORITIES, DEFAULT_PRIORITY, STATUSES đã khai báo ở trên.)
// ===========================================================================

const STORAGE_KEY = 'taskflow.tasks';
const VERSION_KEY = 'taskflow.version';

/** @type {Array<object>} Trạng thái nội bộ — single source of truth. */
let tasks = [];

const listeners = new Set();        // 'tasks:changed'
const saveErrorListeners = new Set(); // báo về UI để hiện banner "Không thể lưu dữ liệu."
let saveFailed = false;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function nowISO() {
  return new Date().toISOString();
}

function generateId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Ép ràng buộc một task thô (từ storage hoặc input) về dạng hợp lệ.
 * Thiếu status hợp lệ → 'todo'; priority không hợp lệ → 'Trung bình'.
 */
function sanitizeTask(raw) {
  const id = typeof raw.id === 'string' && raw.id !== '' ? raw.id : generateId();
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowISO();
  const priority =
    typeof raw.priority === 'string' && PRIORITIES.includes(raw.priority)
      ? raw.priority
      : DEFAULT_PRIORITY;
  return {
    id,
    title: typeof raw.title === 'string' ? raw.title.trim() : '',
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    assignee: typeof raw.assignee === 'string' ? raw.assignee.trim() : '',
    priority,
    dueDate: typeof raw.dueDate === 'string' && DATE_RE.test(raw.dueDate) ? raw.dueDate : '',
    status: STATUSES.includes(raw.status) ? raw.status : 'todo',
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : createdAt
  };
}

/** Snapshot không cho phép mutation state từ ngoài. */
function snapshot() {
  return tasks.map((t) => ({ ...t }));
}

function emit(eventName = 'tasks:changed') {
  for (const listener of listeners) {
    try {
      listener(snapshot(), eventName);
    } catch (err) {
      console.warn('tasks:changed listener error', err);
    }
  }
}

function notifySaveError(err) {
  for (const listener of saveErrorListeners) {
    try {
      listener(err);
    } catch (e) {
      console.warn('save-error listener error', e);
    }
  }
}

/**
 * Ghi state hiện tại vào LocalStorage. Không ném lỗi ra ngoài:
 * khi ghi lỗi (quota, private mode) bật cờ saveFailed và báo các listener
 * để UI hiện banner "Không thể lưu dữ liệu." — app vẫn chạy in-memory.
 * @returns {boolean} true nếu ghi thành công.
 */
function persist() {
  const storage = getStorage();
  if (!storage) {
    saveFailed = true;
    notifySaveError(new Error('localStorage không khả dụng'));
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    try {
      storage.setItem(VERSION_KEY, '1');
    } catch {
      // version key là tuỳ chọn, bỏ qua lỗi riêng của nó
    }
    saveFailed = false;
    return true;
  } catch (err) {
    saveFailed = true;
    notifySaveError(err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

/**
 * Đọc danh sách task từ LocalStorage. JSON hỏng, null, hoặc không phải mảng
 * → trả [].
 * @returns {Array<object>} snapshot state sau khi tải.
 */
function loadTasks() {
  const storage = getStorage();
  let raw = null;
  if (storage) {
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  let parsed = null;
  try {
    parsed = raw == null ? null : JSON.parse(raw);
  } catch {
    parsed = null;
  }
  tasks = Array.isArray(parsed)
    ? parsed.filter((t) => t != null && typeof t === 'object').map(sanitizeTask)
    : [];
  return snapshot();
}

/**
 * Ghi danh sách task (đã ép ràng buộc) vào LocalStorage và thay state nội bộ.
 * @param {Array<object>} list
 * @returns {boolean}
 */
function saveTasks(list) {
  tasks = Array.isArray(list)
    ? list.filter((t) => t != null && typeof t === 'object').map(sanitizeTask)
    : [];
  return persist();
}

/** @returns {Array<object>} snapshot mảng task hiện tại. */
function getTasks() {
  return snapshot();
}

/**
 * Tạo task mới: luôn vào cột 'todo', priority mặc định 'Trung bình'.
 * @returns {{ok: true, task: object} | {ok: false, field: string, message: string}}
 */
function createTask(draft) {
  const res = validateDraft(draft);
  if (!res.ok) return res;
  const ts = nowISO();
  const task = {
    id: generateId(),
    ...res.task,
    status: 'todo',
    createdAt: ts,
    updatedAt: ts
  };
  tasks.push(task);
  persist();
  emit();
  return { ok: true, task: { ...task } };
}

/** Bí danh của createTask. */
const addTask = createTask;

/**
 * Sửa task: merge draft đã chuẩn hoá, giữ nguyên status/id/createdAt,
 * đặt updatedAt.
 * @returns {{ok: true, task: object} | {ok: false, field?: string, message?: string, reason?: string}}
 */
function updateTask(id, draft) {
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    console.warn(`updateTask: không tìm thấy task id="${id}"`);
    return { ok: false, reason: 'not-found' };
  }
  const res = validateDraft(draft);
  if (!res.ok) return res;
  const prev = tasks[idx];
  tasks[idx] = {
    ...prev,
    ...res.task,
    id: prev.id,
    status: prev.status,
    createdAt: prev.createdAt,
    updatedAt: nowISO()
  };
  persist();
  emit();
  return { ok: true, task: { ...tasks[idx] } };
}

/**
 * Xóa task theo id. Id không tồn tại → no-op im lặng + console.warn.
 * @returns {boolean} true nếu đã xóa.
 */
function deleteTask(id) {
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    console.warn(`deleteTask: không tìm thấy task id="${id}"`);
    return false;
  }
  tasks.splice(idx, 1);
  persist();
  emit();
  return true;
}

/**
 * Chuyển task sang cột đích (kéo-thả). Thả vào chính cột nguồn
 * là no-op: status không đổi, thứ tự thẻ không đổi, nhưng vẫn sync
 * storage/event như mọi mutation để giữ nhất quán.
 * @returns {boolean} true nếu task tồn tại và status hợp lệ.
 */
function moveTask(id, status) {
  if (!STATUSES.includes(status)) {
    console.warn(`moveTask: status không hợp lệ "${status}"`);
    return false;
  }
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    console.warn(`moveTask: không tìm thấy task id="${id}"`);
    return false;
  }
  if (task.status === status) {
    // Same-column drop: no-op re-render, vẫn lưu + phát event.
    persist();
    emit();
    return true;
  }
  task.status = status;
  task.updatedAt = nowISO();
  persist();
  emit();
  return true;
}

/**
 * Nút tiến: todo→doing, doing→done; done không tiến thêm.
 * @returns {boolean}
 */
function advanceTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    console.warn(`advanceTask: không tìm thấy task id="${id}"`);
    return false;
  }
  if (task.status === 'done') {
    console.warn('advanceTask: task đã hoàn thành, không có nút tiến');
    return false;
  }
  return moveTask(id, task.status === 'todo' ? 'doing' : 'done');
}

/**
 * Nút "Tạm dừng": doing→todo.
 * @returns {boolean}
 */
function pauseTask(id) {
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    console.warn(`pauseTask: không tìm thấy task id="${id}"`);
    return false;
  }
  if (task.status !== 'doing') {
    console.warn('pauseTask: chỉ áp dụng cho task đang làm (doing)');
    return false;
  }
  return moveTask(id, 'todo');
}

/**
 * Đăng ký listener cho event 'tasks:changed', phát sau mỗi mutation.
 * @param {(tasks: Array<object>, event: string) => void} listener
 * @returns {() => void} hàm huỷ đăng ký.
 */
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Đăng ký listener báo lỗi ghi LocalStorage (quota/private mode) để UI hiện
 * banner "Không thể lưu dữ liệu.".
 * @param {(err: unknown) => void} listener
 * @returns {() => void} hàm huỷ đăng ký.
 */
function onSaveError(listener) {
  saveErrorListeners.add(listener);
  return () => saveErrorListeners.delete(listener);
}

/** @returns {boolean} true nếu lần ghi gần nhất thất bại (để hiện banner). */
function hasSaveError() {
  return saveFailed;
}

/** Đặt lại state nội bộ (dùng cho test). Không ghi storage. */
function resetStore() {
  tasks = [];
  saveFailed = false;
}

// ===========================================================================
// ui.js — tầng render + modal CRUD: STRINGS (i18n tiếng Việt), board, thống kê.
// (createTask, updateTask, deleteTask, moveTask, getTasks, advanceTask,
//  pauseTask, subscribe, visibleTasks, ALL_PRIORITY, countByStatus,
//  completionPercent, validateDraft, PRIORITIES đã khai báo ở trên.)
// ===========================================================================

// ---------------------------------------------------------------------------
// STRINGS — mọi nhãn/nút/thông báo tiếng Việt của ứng dụng.
// ---------------------------------------------------------------------------

const STRINGS = Object.freeze({
  // App / header
  appTitle: 'TaskFlow',
  addTask: 'Thêm công việc',
  searchPlaceholder: 'Tìm theo tiêu đề hoặc người phụ trách…',
  searchLabel: 'Tìm kiếm',
  filterLabel: 'Lọc theo mức độ ưu tiên',

  // Ưu tiên
  allPriorities: 'Tất cả',
  priorityLow: 'Thấp',
  priorityMedium: 'Trung bình',
  priorityHigh: 'Cao',

  // Cột
  columnTodo: 'Cần làm',
  columnDoing: 'Đang làm',
  columnDone: 'Hoàn thành',

  // Thống kê
  donePercent: 'Hoàn thành',
  statsLabel: 'Thống kê',

  // Modal
  modalCreateTitle: 'Thêm công việc',
  modalEditTitle: 'Sửa công việc',
  close: 'Đóng',
  labelTitle: 'Tiêu đề',
  labelDescription: 'Mô tả',
  labelAssignee: 'Người phụ trách',
  labelPriority: 'Mức độ ưu tiên',
  labelDueDate: 'Hạn chót',
  confirm: 'Xác nhận',
  cancel: 'Huỷ',

  // Nút trên thẻ
  edit: 'Sửa',
  remove: 'Xóa',
  start: 'Bắt đầu',
  pause: 'Tạm dừng',
  complete: 'Hoàn thành',

  // Thông báo / lỗi
  errorTitleRequired: 'Tiêu đề không được để trống.',
  errorDueDateInvalid: 'Hạn chót không hợp lệ.',
  deleteConfirm: 'Bạn có chắc muốn xóa công việc này?',
  storageError: 'Không thể lưu dữ liệu.',
  emptyColumn: 'Chưa có công việc.',

  // Ngày
  dueDatePrefix: 'Hạn:'
});

/** Nhãn cột theo status. */
const COLUMN_TITLES = {
  todo: STRINGS.columnTodo,
  doing: STRINGS.columnDoing,
  done: STRINGS.columnDone
};

// ---------------------------------------------------------------------------
// Helpers DOM
// ---------------------------------------------------------------------------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function byId(id) {
  return document.getElementById(id);
}

/**
 * Áp chuỗi STRINGS lên mọi phần tử có data-i18n / data-i18n-placeholder /
 * data-i18n-aria. Gọi một lần khi init.
 */
function applyStaticStrings() {
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key in STRINGS) node.textContent = STRINGS[key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key in STRINGS) node.setAttribute('placeholder', STRINGS[key]);
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((node) => {
    const key = node.getAttribute('data-i18n-aria');
    if (key in STRINGS) node.setAttribute('aria-label', STRINGS[key]);
  });
  document.title = `${STRINGS.appTitle} — Quản lý công việc nhóm`;
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

/**
 * Tạo thẻ (card) cho một task. Hiển thị: tiêu đề, mô tả, người phụ trách,
 * badge ưu tiên (màu theo data-priority), hạn chót. data-task-id để các
 * event handler móc sự kiện.
 */
function createCard(task) {
  const card = el('article', 'card');
  card.dataset.taskId = task.id;

  card.appendChild(el('h3', 'card-title', task.title));

  if (task.description) {
    card.appendChild(el('p', 'card-description', task.description));
  }

  const meta = el('div', 'card-meta');

  if (task.assignee) {
    meta.appendChild(el('span', 'card-assignee', task.assignee));
  }

  const prio = el(
    'span',
    'badge badge-priority',
    task.priority
  );
  prio.dataset.priority = task.priority; // CSS tô màu theo Thấp/Trung bình/Cao
  meta.appendChild(prio);

  if (task.dueDate) {
    meta.appendChild(el('span', 'card-dueDate', `${STRINGS.dueDatePrefix} ${task.dueDate}`));
  }

  if (meta.childNodes.length > 0) card.appendChild(meta);

  // Nút chuyển trạng thái theo vị trí thẻ:
  // todo → "Bắt đầu" (→doing); doing → "Tạm dừng" (→todo) + "Hoàn thành" (→done);
  // done → không nút tiến.
  const statusActions = el('div', 'card-status-actions');
  if (task.status === 'todo') {
    const btnStart = el('button', 'btn btn-small btn-start', STRINGS.start);
    btnStart.type = 'button';
    btnStart.dataset.action = 'advance';
    statusActions.appendChild(btnStart);
  } else if (task.status === 'doing') {
    const btnPause = el('button', 'btn btn-small btn-pause', STRINGS.pause);
    btnPause.type = 'button';
    btnPause.dataset.action = 'pause';
    const btnComplete = el('button', 'btn btn-small btn-complete', STRINGS.complete);
    btnComplete.type = 'button';
    btnComplete.dataset.action = 'advance';
    statusActions.appendChild(btnPause);
    statusActions.appendChild(btnComplete);
  }
  if (statusActions.childNodes.length > 0) card.appendChild(statusActions);

  // Nút Sửa / Xóa.
  const actions = el('div', 'card-actions');
  const btnEdit = el('button', 'btn btn-small', STRINGS.edit);
  btnEdit.type = 'button';
  btnEdit.dataset.action = 'edit';
  const btnDelete = el('button', 'btn btn-small btn-danger', STRINGS.remove);
  btnDelete.type = 'button';
  btnDelete.dataset.action = 'delete';
  actions.appendChild(btnEdit);
  actions.appendChild(btnDelete);
  card.appendChild(actions);

  // Kéo-thả: card draggable, dragstart lưu task.id.
  makeDraggable(card, task);

  return card;
}

// ---------------------------------------------------------------------------
// Drag-and-drop — Requirement 2.3
// ---------------------------------------------------------------------------

/** Id của task đang được kéo (fallback khi dataTransfer không đọc được). */
let draggedTaskId = null;

/**
 * Gắn thuộc tính + sự kiện kéo cho một card.
 */
function makeDraggable(card, task) {
  card.draggable = true;
  card.setAttribute('draggable', 'true');

  card.addEventListener('dragstart', (event) => {
    draggedTaskId = task.id;
    if (event.dataTransfer) {
      try {
        event.dataTransfer.setData('text/plain', task.id);
        if ('effectAllowed' in event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
        }
      } catch {
        // Một số môi trường cấm setData — dùng draggedTaskId.
      }
    }
    if (card.classList) card.classList.add('dragging');
  });

  card.addEventListener('dragend', () => {
    draggedTaskId = null;
    if (card.classList) card.classList.remove('dragging');
    clearDragOver();
  });
}

/** Đọc id task đang kéo: ưu tiên dataTransfer, fallback biến. */
function getDraggedId(event) {
  if (event.dataTransfer && typeof event.dataTransfer.getData === 'function') {
    try {
      const id = event.dataTransfer.getData('text/plain');
      if (id) return id;
    } catch {
      // bỏ qua, dùng fallback
    }
  }
  return draggedTaskId;
}

/** Gỡ class .drag-over khỏi mọi cột. */
function clearDragOver() {
  for (const status of STATUSES) {
    const column = byId(`column-${status}`);
    if (column && column.classList) column.classList.remove('drag-over');
  }
}

/**
 * bindDragAndDrop(onMove) — gắn listeners lên 3 cột.
 * @param {(id: string, status: string) => unknown} onMove
 */
function bindDragAndDrop(onMove = moveTask) {
  for (const status of STATUSES) {
    const column = byId(`column-${status}`);
    if (!column || typeof column.addEventListener !== 'function') continue;
    const targetStatus = column.dataset?.status || status;

    column.addEventListener('dragover', (event) => {
      if (event.preventDefault) event.preventDefault();
      if (event.dataTransfer && 'dropEffect' in event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }
      if (column.classList) column.classList.add('drag-over');
    });

    column.addEventListener('dragleave', (event) => {
      // Chỉ gỡ highlight khi chuột rời khỏi cột (không phải chuyển giữa con).
      const to = event.relatedTarget;
      if (to && typeof column.contains === 'function' && column.contains(to)) return;
      if (column.classList) column.classList.remove('drag-over');
    });

    column.addEventListener('drop', (event) => {
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      if (column.classList) column.classList.remove('drag-over');
      const id = getDraggedId(event);
      draggedTaskId = null;
      if (id) onMove(id, targetStatus);
    });
  }
}

/**
 * renderStats(counts, percent) — cập nhật badge số lượng mỗi cột và thanh
 * tiến trình phần trăm hoàn thành.
 * @param {{todo: number, doing: number, done: number}} counts
 * @param {number} percent 0–100
 */
function renderStats(counts, percent) {
  const safe = { todo: 0, doing: 0, done: 0, ...counts };
  const pct = Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0;

  for (const status of STATUSES) {
    const badge = byId(`count-${status}`);
    if (badge) badge.textContent = String(safe[status] ?? 0);
  }

  const percentEl = byId('stats-percent');
  if (percentEl) percentEl.textContent = `${pct}%`;

  const fill = byId('progress-bar');
  if (fill) fill.style.width = `${pct}%`;

  const track = byId('progress-bar-wrap');
  if (track) {
    track.setAttribute('aria-valuenow', String(pct));
    track.setAttribute('aria-valuetext', `${pct}% ${STRINGS.donePercent.toLowerCase()}`);
  }
}

/**
 * renderBoard(tasks, query, priorityFilter) — lọc qua visibleTasks rồi render
 * thẻ vào 3 cột; cập nhật badge số lượng và thanh tiến trình.
 * Ghi nhớ query/filter hiện tại để re-render khi 'tasks:changed' phát.
 */
let currentQuery = '';
let currentPriority = ALL_PRIORITY;

function renderBoard(tasks, query = currentQuery, priorityFilter = currentPriority) {
  const list = Array.isArray(tasks) ? tasks : [];
  if (query !== undefined) currentQuery = query;
  if (priorityFilter !== undefined) currentPriority = priorityFilter;
  const visible = visibleTasks(list, currentQuery, currentPriority);

  for (const status of STATUSES) {
    const container = byId(`cards-${status}`);
    if (!container) continue;
    container.replaceChildren();

    const cardsForStatus = visible.filter((t) => t && t.status === status);
    if (cardsForStatus.length === 0) {
      const hint = el('p', 'empty-hint', STRINGS.emptyColumn);
      container.appendChild(hint);
    } else {
      for (const task of cardsForStatus) {
        container.appendChild(createCard(task));
      }
    }
  }

  // Badge đếm thẻ đang hiển thị mỗi cột; percent trên toàn bộ danh sách.
  renderStats(countByStatus(visible), completionPercent(list));
}

// ---------------------------------------------------------------------------
// Modal CRUD
// ---------------------------------------------------------------------------

/** Task đang được sửa (null = đang tạo mới). */
let editingId = null;

function modalDialog() {
  return byId('task-modal');
}

function modalTitleEl() {
  return byId('modal-title');
}

function showError(message) {
  const err = byId('modal-error');
  if (err) {
    err.textContent = message;
    err.hidden = false;
  }
}

function clearError() {
  const err = byId('modal-error');
  if (err) {
    err.textContent = '';
    err.hidden = true;
  }
}

function setFieldValue(id, value) {
  const field = byId(id);
  if (field) field.value = value == null ? '' : String(value);
}

/** Mở dialog (fallback cho môi trường không có showModal). */
function openDialog() {
  const dlg = modalDialog();
  if (!dlg) return;
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.open = true;
}

/** Đóng dialog. */
function closeDialog() {
  const dlg = modalDialog();
  if (!dlg) return;
  if (typeof dlg.close === 'function') dlg.close();
  else dlg.open = false;
}

/**
 * Đọc form modal thành draft. Trường ưu tiên không thuộc 3 giá trị hợp lệ
 * thì bỏ trống để validateDraft áp mặc định 'Trung bình'.
 */
function readDraftFromForm() {
  const priorityField = byId('field-priority');
  const dueDateField = byId('field-dueDate');
  return {
    title: (byId('field-title')?.value ?? '').trim(),
    description: byId('field-description')?.value ?? '',
    assignee: byId('field-assignee')?.value ?? '',
    priority: priorityField && PRIORITIES.includes(priorityField.value) ? priorityField.value : '',
    dueDate: dueDateField ? dueDateField.value : ''
  };
}

/**
 * Mở modal tạo mới: xoá form, tiêu đề "Thêm công việc".
 */
function openCreateModal() {
  editingId = null;
  setFieldValue('field-title', '');
  setFieldValue('field-description', '');
  setFieldValue('field-assignee', '');
  setFieldValue('field-priority', 'Trung bình');
  setFieldValue('field-dueDate', '');
  if (modalTitleEl()) modalTitleEl().textContent = STRINGS.modalCreateTitle;
  clearError();
  openDialog();
}

/**
 * Mở modal sửa với dữ liệu hiện tại của task.
 * @param {object} task
 */
function openEditModal(task) {
  if (!task || !task.id) return;
  editingId = task.id;
  setFieldValue('field-title', task.title ?? '');
  setFieldValue('field-description', task.description ?? '');
  setFieldValue('field-assignee', task.assignee ?? '');
  setFieldValue('field-priority', PRIORITIES.includes(task.priority) ? task.priority : 'Trung bình');
  setFieldValue('field-dueDate', task.dueDate ?? '');
  if (modalTitleEl()) modalTitleEl().textContent = STRINGS.modalEditTitle;
  clearError();
  openDialog();
}

/** Đóng modal và xoá trạng thái sửa. */
function closeModal() {
  editingId = null;
  clearError();
  closeDialog();
}

/**
 * Xử lý submit form: validate draft; lỗi tiếng Việt hiện trong #modal-error
 * và giữ modal mở; hợp lệ thì tạo/sửa qua store rồi đóng modal.
 * @returns {object} kết quả validate/store.
 */
function submitModal() {
  const draft = readDraftFromForm();
  const res = validateDraft(draft);
  if (!res.ok) {
    showError(res.message);
    const field = byId(`field-${res.field}`);
    if (field && typeof field.focus === 'function') field.focus();
    return res;
  }

  const result = editingId ? updateTask(editingId, res.task) : createTask(res.task);
  if (result && result.ok === false) {
    // Id không tồn tại hoặc lỗi từ store: giữ modal mở + báo lỗi.
    showError(result.message || STRINGS.errorTitleRequired);
    return result;
  }
  closeModal();
  return result;
}

/**
 * Hành động trên thẻ theo data-action của nút.
 * 'edit' → mở modal sửa; 'delete' → confirm tiếng Việt rồi xóa;
 * 'advance' → tiến 1 cột (todo→doing, doing→done);
 * 'pause' → lùi doing→todo.
 * @param {string} action 'edit' | 'delete' | 'advance' | 'pause'
 * @param {string} taskId
 */
function handleCardAction(action, taskId) {
  if (!taskId) return;
  if (action === 'edit') {
    const task = getTasks().find((t) => t.id === taskId);
    if (task) openEditModal(task);
  } else if (action === 'delete') {
    if (typeof window !== 'undefined' && window.confirm(STRINGS.deleteConfirm)) {
      deleteTask(taskId);
    }
  } else if (action === 'advance') {
    advanceTask(taskId);
  } else if (action === 'pause') {
    pauseTask(taskId);
  }
}

/** Gắn sự kiện click trên board (delegation) cho nút của thẻ. */
function bindBoardActions() {
  const board = byId('board');
  if (!board) return;
  board.addEventListener('click', (event) => {
    const target = event.target;
    const button =
      target && typeof target.closest === 'function'
        ? target.closest('[data-action]')
        : null;
    if (!button) return;
    const card = button.closest ? button.closest('.card') : null;
    const taskId = card ? card.dataset.taskId : null;
    if (taskId) handleCardAction(button.dataset.action, taskId);
  });
}

// ---------------------------------------------------------------------------
// Tìm kiếm + lọc real-time
// ---------------------------------------------------------------------------

/**
 * Đặt từ khóa tìm kiếm hiện tại và render lại board theo state + filter.
 * @param {string} query
 */
function setQuery(query) {
  currentQuery = String(query == null ? '' : query);
  renderBoard(getTasks());
}

/**
 * Đặt mức ưu tiên lọc ('Tất cả' | 'Thấp' | 'Trung bình' | 'Cao') và render lại.
 * @param {string} priority
 */
function setPriorityFilter(priority) {
  currentPriority = PRIORITIES.includes(priority) || priority === ALL_PRIORITY
    ? priority
    : ALL_PRIORITY;
  renderBoard(getTasks());
}

/**
 * bindSearchFilter() — gắn sự kiện real-time:
 * - #search-input 'input' → setQuery(value);
 * - #filter-priority 'change' và 'input' → setPriorityFilter(value).
 */
function bindSearchFilter() {
  const search = byId('search-input');
  if (search) {
    search.addEventListener('input', () => {
      setQuery(search.value);
    });
  }
  const filterSelect = byId('filter-priority');
  if (filterSelect) {
    const onChange = () => setPriorityFilter(filterSelect.value);
    filterSelect.addEventListener('change', onChange);
    filterSelect.addEventListener('input', onChange);
  }
}

/**
 * initUI() — gắn chuỗi tĩnh, wiring modal CRUD + nút trên thẻ; trả về API
 * render cho phần bootstrap. Subscribe 'tasks:changed' để render lại board
 * sau mỗi mutation.
 */
function initUI() {
  applyStaticStrings();

  // Re-render board + stats ngay khi state đổi (kể cả từ nút chuyển trạng thái).
  subscribe(() => {
    renderBoard(getTasks());
  });

  // Nút "Thêm công việc" mở modal tạo.
  const btnAdd = byId('btn-add');
  if (btnAdd) btnAdd.addEventListener('click', openCreateModal);

  // Huỷ / nút đóng: đóng modal không thay đổi state.
  const btnCancel = byId('btn-cancel');
  if (btnCancel) btnCancel.addEventListener('click', closeModal);
  const btnClose = byId('btn-close-modal');
  if (btnClose) btnClose.addEventListener('click', closeModal);

  // Submit form: chặn method="dialog" mặc định để tự validate.
  const form = byId('task-form');
  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitModal();
    });
  }

  // Esc trên <dialog> phát 'cancel': đóng như Huỷ.
  const dlg = modalDialog();
  if (dlg) dlg.addEventListener('cancel', () => closeModal());

  // Tìm kiếm + lọc real-time.
  bindSearchFilter();

  bindBoardActions();

  // Kéo-thả: drop gọi store.moveTask(id, cột đích).
  bindDragAndDrop();

  return {
    renderBoard,
    renderStats,
    openCreateModal,
    openEditModal,
    closeModal,
    submitModal,
    handleCardAction,
    bindDragAndDrop,
    setQuery,
    setPriorityFilter,
    showSaveError() {
      const banner = byId('storage-banner');
      if (banner) banner.hidden = false;
    },
    hideSaveError() {
      const banner = byId('storage-banner');
      if (banner) banner.hidden = true;
    }
  };
}

// ===========================================================================
// app.js — bootstrap. Nối store (single scope) ↔ UI.
// ===========================================================================

function bootstrap() {
  // currentQuery / currentPriority giữ trong closure bootstrap;
  // mọi render board đi qua visibleTasks bên trong renderBoard.
  let currentQuery = '';
  let currentPriority = 'Tất cả';

  const ui = initUI();

  // Re-render board + stats mỗi khi state đổi (tasks:changed).
  subscribe(() => {
    ui.renderBoard(getTasks(), currentQuery, currentPriority);
  });

  // Tìm kiếm / lọc real-time: cập nhật closure + render lại.
  const searchInput = document.getElementById('search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      currentQuery = searchInput.value;
    });
  }
  const filterSelect = document.getElementById('filter-priority');
  if (filterSelect) {
    const syncPriority = () => {
      currentPriority = filterSelect.value || 'Tất cả';
    };
    filterSelect.addEventListener('change', syncPriority);
    filterSelect.addEventListener('input', syncPriority);
  }

  // Banner lỗi lưu trữ: hiện khi persist thất bại (quota/private mode),
  // tự ẩn khi ghi lại thành công.
  onSaveError(() => ui.showSaveError());
  subscribe(() => {
    if (hasSaveError()) ui.showSaveError();
    else ui.hideSaveError();
  });

  // Render lần đầu từ LocalStorage (loadTasks luôn an toàn, fallback []).
  const initial = loadTasks();
  ui.renderBoard(initial, currentQuery, currentPriority);

  // Nếu lần ghi gần nhất đã lỗi (từ phiên trước), hiện banner ngay.
  if (hasSaveError()) ui.showSaveError();
  else ui.hideSaveError();

  return {
    ui,
    getQuery: () => currentQuery,
    getPriorityFilter: () => currentPriority
  };
}

// Bootstrap tự chạy khi DOM sẵn sàng (hoặc ngay lập tức nếu đã load xong).
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrap());
  } else {
    bootstrap();
  }
}
