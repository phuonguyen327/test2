// store.js — state + persistence (LocalStorage) cho TaskFlow.
// Store module-level: mọi mutation cập nhật state bộ nhớ, ghi LocalStorage
// ngay lập tức, rồi phát event 'tasks:changed'. Xem design.md "store.js".

import { validateDraft, PRIORITIES, DEFAULT_PRIORITY } from './validate.js';

export const STATUSES = ['todo', 'doing', 'done'];

const STORAGE_KEY = 'taskflow.tasks';
const VERSION_KEY = 'taskflow.version';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
 * Thiếu status hợp lệ → 'todo'; priority không hợp lệ → 'Trung bình' (Req 5.3, 1.7).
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
 * → trả []. Task đọc được luôn bị ép ràng buộc (status/priority) để không
 * bao giờ ném lỗi ra ngoài (Req 5.3).
 * @returns {Array<object>} snapshot state sau khi tải.
 */
export function loadTasks() {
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
export function saveTasks(list) {
  tasks = Array.isArray(list)
    ? list.filter((t) => t != null && typeof t === 'object').map(sanitizeTask)
    : [];
  return persist();
}

/** @returns {Array<object>} snapshot mảng task hiện tại. */
export function getTasks() {
  return snapshot();
}

/**
 * Tạo task mới: luôn vào cột 'todo' (Req 1.2), priority mặc định 'Trung bình'
 * khi bỏ trống (Req 1.7). Draft chuẩn hoá qua validateDraft; title rỗng →
 * trả lỗi, state không đổi (Req 1.3).
 * @returns {{ok: true, task: object} | {ok: false, field: string, message: string}}
 */
export function createTask(draft) {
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
export const addTask = createTask;

/**
 * Sửa task: merge draft đã chuẩn hoá, giữ nguyên status/id/createdAt,
 * đặt updatedAt. Id không tồn tại → no-op + console.warn. Draft không hợp lệ
 * (title rỗng) → trả lỗi, state không đổi.
 * @returns {{ok: true, task: object} | {ok: false, field?: string, message?: string, reason?: string}}
 */
export function updateTask(id, draft) {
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
export function deleteTask(id) {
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
 * Chuyển task sang cột đích (kéo-thả, Req 2.3). Thả vào chính cột nguồn
 * là no-op: status không đổi, thứ tự thẻ không đổi, nhưng vẫn sync
 * storage/event như mọi mutation để giữ nhất quán. Id/status không hợp lệ
 * → no-op + console.warn.
 * @returns {boolean} true nếu task tồn tại và status hợp lệ.
 */
export function moveTask(id, status) {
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
 * Nút tiến: todo→doing, doing→done; done không tiến thêm (Req 2.2, 2.4).
 * @returns {boolean}
 */
export function advanceTask(id) {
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
 * Nút "Tạm dừng": doing→todo (bổ sung có chủ đích cho Req 2.2, xem design.md).
 * @returns {boolean}
 */
export function pauseTask(id) {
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
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Đăng ký listener báo lỗi ghi LocalStorage (quota/private mode) để UI hiện
 * banner "Không thể lưu dữ liệu.".
 * @param {(err: unknown) => void} listener
 * @returns {() => void} hàm huỷ đăng ký.
 */
export function onSaveError(listener) {
  saveErrorListeners.add(listener);
  return () => saveErrorListeners.delete(listener);
}

/** @returns {boolean} true nếu lần ghi gần nhất thất bại (để hiện banner). */
export function hasSaveError() {
  return saveFailed;
}

/** Đặt lại state nội bộ (dùng cho test). Không ghi storage. */
export function resetStore() {
  tasks = [];
  saveFailed = false;
}
