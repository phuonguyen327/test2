# Implementation Plan: TaskFlow — Team Task Manager

## Overview

Xây dựng ứng dụng TaskFlow dạng single-page thuần HTML/CSS/JS (ES modules), theo kiến trúc một chiều State → Render → DOM với 6 file: `index.html`, `styles.css`, `store.js`, `validate.js`, `filter.js`, `stats.js`, `ui.js`, `app.js`. Tầng pure (validate/filter/stats/store) được triển khai trước để dễ kiểm thử property-based (vitest), sau đó lớp UI (3 cột, modal, drag-and-drop, tìm kiếm/lọc, thống kê) và cuối cùng bootstrap bằng `app.js`. Tất cả chuỗi hiển thị lấy từ bảng `STRINGS` tiếng Việt trong `ui.js`.

## Tasks

- [x] 1. Khởi tạo cấu trúc dự án và khung trang
  - Tạo `index.html`: khai báo `<!DOCTYPE html>`, `lang="vi"`, link `styles.css`, `<script type="module" src="app.js">`, khối bố cục: header (tiêu đề app, nút "Thêm công việc", ô tìm kiếm, select lọc ưu tiên), thanh thống kê, 3 cột (`todo`, `doing`, `done`) mỗi cột có tiêu đề + badge số lượng + vùng chứa thẻ.
  - Tạo `styles.css`: layout 3 cột (CSS grid/flex), kiểu thẻ, badge ưu tiên (Thấp/Trung bình/Cao khác màu), modal overlay, thanh tiến trình, banner lỗi lưu trữ.
  - Khai báo DOM ids/class theo đúng tên mà `ui.js` sẽ truy vấn (board, modal, stats).
  - _Requirements: 2.1, 6.1, 6.2_

- [x] 2. Tầng pure: validate, filter, stats
  - [x] 2.1 Triển khai `validate.js`
    - `validateDraft(draft)` trả `{ok:true, task: normalized}` hoặc `{ok:false, field:'title', message:'Tiêu đề không được để trống.'}`; trim title/description/assignee; priority thuộc `['Thấp','Trung bình','Cao']`, mặc định `'Trung bình'`; dueDate phải `YYYY-MM-DD` hoặc rỗng, sai định dạng → `''`.
    - _Requirements: 1.3, 1.7_

  - [ ]* 2.2 Property test cho validate (Property 2)
    - **Property 2: Tiêu đề trống bị từ chối và state bất biến**
    - **Validates: Requirements 1.3**
    - Sinh chuỗi toàn whitespace/empty, `validateDraft` luôn trả lỗi.

  - [x] 2.3 Triển khai `filter.js`
    - `matchesQuery`, `matchesPriority` (p `'Tất cả'` → true), `isVisible`, `visibleTasks`; so khớp `toLowerCase()` title/assignee.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [ ]* 2.4 Property test cho filter (Property 6)
    - **Property 6: Hiển thị thẻ thoả mãn đồng thời tìm kiếm và lọc**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
    - Với `q` rỗng và `p='Tất cả'` mọi task visible; kết hợp q+p là AND.

  - [x] 2.5 Triển khai `stats.js`
    - `countByStatus(tasks)` → `{todo, doing, done}`; `completionPercent(tasks)` → 0 khi rỗng, ngược lại `Math.round(done/total*100)`.
    - _Requirements: 4.1, 4.2_

  - [ ]* 2.6 Property test cho stats (Property 7)
    - **Property 7: Thống kê luôn là hàm thuần của state**
    - **Validates: Requirements 4.1, 4.2, 4.3**
    - Đếm từng cột bằng số task theo status; percent = done/total.

- [x] 3. Tầng store: state + persistence
  - [x] 3.1 Triển khai `store.js`
    - `STATUSES = ['todo','doing','done']`; `loadTasks` (try/catch, JSON hỏng/null/không mảng → `[]`, ép ràng buộc status/priority khi đọc); `saveTasks` (key `taskflow.tasks`, try/catch);
    - `createTask` (id `crypto.randomUUID()` fallback, status `'todo'`, `createdAt`), `updateTask` (merge, giữ status, `updatedAt`, no-op + `console.warn` khi id không tồn tại), `deleteTask`, `moveTask`, `getTasks`, `subscribe` phát `tasks:changed` sau mỗi mutation; module giữ state nội bộ.
    - _Requirements: 1.2, 2.2, 2.3, 5.1, 5.2, 5.3_

  - [x] 3.2 Property test cho store (Properties 1, 8, 9, 10)
    - **Property 1: Tạo công việc hợp lệ luôn vào cột Cần làm**
    - **Validates: Requirements 1.2, 1.7**
    - **Property 8: Lưu trữ là vòng lặp khép kín và cập nhật tức thời**
    - **Validates: Requirements 5.1, 5.2**
    - **Property 9: Ưu tiên được bảo toàn qua lưu/tải**
    - **Validates: Requirements 1.7, 5.2**
    - **Property 10: Đọc hỏng luôn về trạng thái an toàn**
    - **Validates: Requirements 5.3**
    - Dùng storage mock (Map-backed) cho các vòng lặp save/load và mutation; test riêng dữ liệu hỏng trong storage.

- - [x] 4. Checkpoint - Tầng logic hoàn tất
  - Chạy toàn bộ test pure layer (vitest, chế độ run một lần), đảm bảo pass trước khi sang UI. Nếu có câu hỏi, hỏi người dùng.
  - _Requirements: 5.3_

- [x] 5. Tầng UI: render, modal, chuyển trạng thái
  - [x] 5.1 Triển khai `ui.js` — bảng `STRINGS` và render board
    - Bảng `STRINGS` chứa mọi nhãn/nút/thông báo tiếng Việt (Tên cột: Cần làm/Đang làm/Hoàn thành; nút: Thêm công việc, Sửa, Xóa, Bắt đầu, Tạm dừng, Hoàn thành; lỗi modal...).
    - `renderBoard(tasks, query, priorityFilter)` dùng `visibleTasks` để render thẻ vào 3 cột; thẻ hiển thị tiêu đề, assignee, badge ưu tiên, hạn chót (input date tại form).
    - Cập nhật badge số lượng mỗi cột và thanh tiến trình phần trăm qua `renderStats`.
    - _Requirements: 2.1, 4.1, 4.2, 4.3, 6.1_

  - [x] 5.2 Triển khai modal CRUD trong `ui.js`
    - Modal dùng chung tạo/sửa với `input[name=title]`, `textarea[name=description]`, `input[name=assignee]`, `select[name=priority]` (Tất cả 3 option, mặc định Trung bình), `input[type=date][name=dueDate]`; nút Xác nhận/Huỷ; hiển thị lỗi tiếng Việt trong modal khi validate fail, giữ modal mở; `openCreateModal`/`openEditModal(task)` điền sẵn dữ liệu; xóa dùng `window.confirm` tiếng Việt.
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 6.1_

  - [x] 5.3 Triển khai nút chuyển trạng thái theo vị trí thẻ
    - Cột `todo`: nút "Bắt đầu" (→doing); cột `doing`: "Tạm dừng" (→todo) và "Hoàn thành" (→done); cột `done`: không nút tiến. Gọi `store.moveTask`.
    - _Requirements: 2.2, 2.4_

  - [x] 5.4 Triển khai drag-and-drop
    - `draggable=true` trên card; `dragstart` lưu `task.id` (dataTransfer); cột nghe `dragover` (preventDefault) và `drop` → `moveTask(id, targetStatus)`; render lại board.
    - _Requirements: 2.3_

  - [x] 5.5 Triển khai tìm kiếm + lọc real-time
    - Ô tìm kiếm nghe `input`, select lọc gồm "Tất cả" + 3 mức ưu tiên; mọi render board đi qua `visibleTasks(currentQuery, currentPriority)`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 6. Bootstrap và wiring
  - [x] 6.1 Triển khai `app.js`
    - Dùng trực tiếp các hàm module-level của `store.js` (không có `createStore()`): import `loadTasks`, `subscribe`, `getTasks`; gọi `initUI()`, subscribe render lại board+stats khi `tasks:changed`; giữ `currentQuery`/`currentPriority` trong closure; render lần đầu từ `loadTasks()`; banner "Không thể lưu dữ liệu." khi save throw (nối từ store qua callback).
    - _Requirements: 4.3, 5.1, 5.2, 5.3, 6.2_

  - [~] 6.2 Viết integration test UI
    - **Property 3: Chỉnh sửa là vòng lặp khép kín** — mở form sửa, điền sẵn, xác nhận, state có đúng 1 task id cũ với bản nháp chuẩn hoá (Validates: Requirements 1.4)
    - **Property 4: Chuyển trạng thái bằng nút luôn tới cột liền kề** (Validates: Requirements 2.2, 2.4)
    - **Property 5: Kéo-thả đặt trạng thái theo cột đích** (Validates: Requirements 2.3)
    - Dùng Playwright (hoặc jsdom) chạy luồng: tạo task qua modal, sửa, xóa với confirm, bấm nút chuyển trạng thái, mô phỏng drop, reload trang kiểm tra khôi phục từ LocalStorage.

- [~] 7. Final checkpoint - Đảm bảo mọi test pass
  - Chạy toàn bộ test (pure + UI integration, chế độ run một lần), mở `index.html` tĩnh để smoke test các tiêu chí UI (6.1, 1.6). Nếu có câu hỏi, hỏi người dùng.

## Notes

- Tasks đánh dấu `*` là tùy chọn (test), có thể bỏ qua để có MVP nhanh hơn. Tasks 3.2 (store/persistence) và 6.2 (UI integration) là bắt buộc vì chúng phủ Properties 1, 8, 9, 10 và luồng UI chính.
- Mọi test chạy chế độ one-shot (vitest run / playwright test), không watch mode.
- Không CDN, không thư viện ngoài ngoài dev-dependencies test (vitest, playwright).
- Mọi chuỗi hiển thị phải lấy từ `STRINGS` trong `ui.js` để bảo đảm Requirement 6.1.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.3", "2.5"] },
    { "id": 2, "tasks": ["2.2", "2.4", "2.6"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3", "5.4"] },
    { "id": 9, "tasks": ["5.5"] },
    { "id": 10, "tasks": ["6.1"] },
    { "id": 11, "tasks": ["6.2"] },
    { "id": 12, "tasks": ["7"] }
  ]
}
```
