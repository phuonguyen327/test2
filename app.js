// app.js — bootstrap (task 6.1). Nối store (module-level) ↔ UI.
// Requirements: 4.3, 5.1, 5.2, 5.3, 6.2

import {
  loadTasks,
  getTasks,
  subscribe,
  onSaveError,
  hasSaveError
} from './store.js';
import { initUI } from './ui.js';

function bootstrap() {
  // currentQuery / currentPriority giữ trong closure app (xem design.md);
  // mọi render board đi qua visibleTasks bên trong ui.renderBoard.
  let currentQuery = '';
  let currentPriority = 'Tất cả';

  const ui = initUI();

  // Re-render board + stats mỗi khi state đổi (tasks:changed).
  subscribe(() => {
    ui.renderBoard(getTasks(), currentQuery, currentPriority);
  });

  // Tìm kiếm / lọc real-time: cập nhật closure + render lại (Req 3.1–3.4).
  // ui.bindSearchFilter đã gắn DOM events; app giữ quyền sở hữu giá trị
  // qua API setQuery/setPriorityFilter khi cần điều khiển từ mã.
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
  // tự ẩn khi ghi lại thành công (Req 5.2, 5.3).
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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => bootstrap());
} else {
  bootstrap();
}
