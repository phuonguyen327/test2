// ui.js — tầng render + modal CRUD: STRINGS (i18n tiếng Việt), board, thống kê.
// Task 5.1: STRINGS + renderBoard + renderStats.
// Task 5.2: modal tạo/sửa (validate, lỗi tiếng Việt), xóa có confirm.
// Task 5.3: nút chuyển trạng thái theo vị trí thẻ (Bắt đầu / Tạm dừng / Hoàn thành).
// Kéo-thả, tìm kiếm/lọc real-time: các task sau.
// Requirements: 1.1–1.7, 2.1, 2.2, 2.4, 4.1–4.3, 6.1

import {
  STATUSES, createTask, updateTask, deleteTask, moveTask, getTasks,
  advanceTask, pauseTask, subscribe
} from './store.js';
import { visibleTasks, ALL_PRIORITY } from './filter.js';
import { countByStatus, completionPercent } from './stats.js';
import { validateDraft, PRIORITIES } from './validate.js';

// ---------------------------------------------------------------------------
// STRINGS — mọi nhãn/nút/thông báo tiếng Việt của ứng dụng (Req 6.1).
// Khóa khớp với data-i18n / data-i18n-placeholder / data-i18n-aria trong index.html.
// ---------------------------------------------------------------------------

export const STRINGS = Object.freeze({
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
 * data-i18n-aria. Gọi một lần khi init (Req 6.1 — tĩnh cũng từ STRINGS).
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
 * task sau (modal/nút/kéo-thả) móc sự kiện. (Req 2.1, 6.1)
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

  // Nút chuyển trạng thái theo vị trí thẻ (task 5.3, Req 2.2, 2.4):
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

  // Nút Sửa / Xóa (Req 1.4, 1.5).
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

  // Kéo-thả (task 5.4, Req 2.3): card draggable, dragstart lưu task.id.
  makeDraggable(card, task);

  return card;
}

// ---------------------------------------------------------------------------
// Drag-and-drop (task 5.4) — Requirement 2.3
// ---------------------------------------------------------------------------

/** Id của task đang được kéo (fallback khi dataTransfer không đọc được). */
let draggedTaskId = null;

/**
 * Gắn thuộc tính + sự kiện kéo cho một card:
 * - draggable=true;
 * - dragstart: lưu task.id vào dataTransfer (text/plain) và biến dự phòng,
 *   thêm class .dragging lên card;
 * - dragend: gỡ .dragging, xoá id đang kéo, dọn cột đang highlight.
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

/** Đọc id task đang kéo: ưu tiên dataTransfer, fallback biến module. */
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
 * bindDragAndDrop(onMove) — gắn listeners lên 3 cột (Req 2.3):
 * - dragover: preventDefault (cho phép drop) + class .drag-over;
 * - dragleave: gỡ .drag-over;
 * - drop: gỡ .drag-over, gọi onMove(id, targetStatus) (mặc định
 *   store.moveTask) — drop vào cột nguồn là no-op phía store.
 * @param {(id: string, status: string) => unknown} onMove
 */
export function bindDragAndDrop(onMove = moveTask) {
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
 * tiến trình phần trăm hoàn thành. (Req 4.1, 4.2, 4.3)
 * @param {{todo: number, doing: number, done: number}} counts
 * @param {number} percent 0–100
 */
export function renderStats(counts, percent) {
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
 * thẻ vào 3 cột; cập nhật badge số lượng (đếm thẻ đang hiển thị) và thanh
 * tiến trình (tính trên toàn bộ task, Req 4.2). (Req 2.1, 3.x, 4.1, 4.3)
 * Ghi nhớ query/filter hiện tại để re-render khi 'tasks:changed' phát.
 */
let currentQuery = '';
let currentPriority = ALL_PRIORITY;

export function renderBoard(tasks, query = currentQuery, priorityFilter = currentPriority) {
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
// Modal CRUD (task 5.2) — Requirements 1.1, 1.3, 1.4, 1.5, 1.6, 1.7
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
 * thì bỏ trống để validateDraft áp mặc định 'Trung bình' (Req 1.7).
 * @returns {{title: string, description: string, assignee: string, priority: string, dueDate: string}}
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
 * Mở modal tạo mới: xoá form, tiêu đề "Thêm công việc" (Req 1.1).
 */
export function openCreateModal() {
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
 * Mở modal sửa với dữ liệu hiện tại của task (Req 1.4).
 * @param {object} task
 */
export function openEditModal(task) {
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
export function closeModal() {
  editingId = null;
  clearError();
  closeDialog();
}

/**
 * Xử lý submit form: validate draft; lỗi tiếng Việt hiện trong #modal-error
 * và giữ modal mở, state không đổi (Req 1.3); hợp lệ thì tạo/sửa qua store
 * (Req 1.2, 1.4) rồi đóng modal.
 * @returns {object} kết quả validate/store.
 */
export function submitModal() {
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
 * 'edit' → mở modal sửa; 'delete' → confirm tiếng Việt rồi xóa (Req 1.5);
 * 'advance' → tiến 1 cột (todo→doing, doing→done, Req 2.2);
 * 'pause' → lùi doing→todo (bổ sung có chủ đích, xem design.md).
 * @param {string} action 'edit' | 'delete' | 'advance' | 'pause'
 * @param {string} taskId
 */
export function handleCardAction(action, taskId) {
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

/** Gắn sự kiện click trên board (delegation) cho nút Sửa/Xóa của thẻ. */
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
// Tìm kiếm + lọc real-time (task 5.5) — Requirements 3.1–3.4
// ---------------------------------------------------------------------------

/**
 * Đặt từ khóa tìm kiếm hiện tại và render lại board theo state + filter.
 * @param {string} query
 */
export function setQuery(query) {
  currentQuery = String(query == null ? '' : query);
  renderBoard(getTasks());
}

/**
 * Đặt mức ưu tiên lọc ('Tất cả' | 'Thấp' | 'Trung bình' | 'Cao') và render lại.
 * @param {string} priority
 */
export function setPriorityFilter(priority) {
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
export function bindSearchFilter() {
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
 * render cho app.js. Tìm kiếm/lọc và kéo-thả thuộc task 5.4/5.5.
 * Subscribe 'tasks:changed' để render lại board sau mỗi mutation (bấm nút
 * chuyển trạng thái, tạo/sửa/xóa) — Req 2.4, 4.3.
 */
export function initUI() {
  applyStaticStrings();

  // Re-render board + stats ngay khi state đổi (kể cả từ nút chuyển trạng thái).
  subscribe(() => {
    renderBoard(getTasks());
  });

  // Nút "Thêm công việc" mở modal tạo (Req 1.1).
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

  // Tìm kiếm + lọc real-time (task 5.5, Req 3.1–3.4).
  bindSearchFilter();

  bindBoardActions();

  // Kéo-thả (task 5.4, Req 2.3): drop gọi store.moveTask(id, cột đích).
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
