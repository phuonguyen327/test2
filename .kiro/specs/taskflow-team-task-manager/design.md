# Design Document

## Overview

TaskFlow là ứng dụng quản lý công việc nhóm dạng single-page, thuần HTML/CSS/JavaScript, không build tool, không framework, không backend. Tài liệu này mô tả kiến trúc, các module, giao diện giữa các module, mô hình dữ liệu, chiến lược hiển thị, và các correctness property dùng để kiểm thử.

Ngôn ngữ mã minh họa: JavaScript (ES2020, browser, module ES).

## Architecture

Kiến trúc một chiều: **State → Render → DOM**, kèm tầng persistence đối xứng với state.

```
index.html
  └── app.js (ES module, type="module")
        ├── store.js       — state + persistence + mutation (localStorage)
        ├── validate.js    — validation form (tiêu đề, ưu tiên, hạn chót)
        ├── filter.js      — tìm kiếm + lọc (pure functions)
        ├── stats.js       — đếm cột, phần trăm hoàn thành (pure)
        └── ui.js          — render cột/thẻ, modal, drag-drop, i18n strings
styles.css
```

Toàn bộ file JS là ES modules nối nhau qua `<script type="module" src="app.js">`. Không có CDN, không thư viện ngoài.

### Nguyên tắc cốt lõi

1. **Single source of truth**: mảng `tasks` là trạng thái duy nhất. DOM luôn render lại từ state (re-render cột bị ảnh hưởng).
2. **Mutations đi qua store**: mọi thay đổi (create/update/delete/move) gọi hàm trong `store.js`, store lưu LocalStorage ngay lập tức rồi phát event `tasks:changed`.
3. **Pure functions tách biệt**: validate, filter, stats là hàm thuần, không chạm DOM, không chạm storage — thuận tiện cho property-based testing.
4. **Unidirectional data flow**: sự kiện DOM → mutation trên store → event → render.

## Components and Interfaces

### store.js

```js
// ---- Model (xem Data Models) ----
export const STATUSES = ['todo', 'doing', 'done'];

export function loadTasks()            // đọc localStorage, parse, fallback []
export function saveTasks(tasks)        // JSON.stringify, ghi ngay
export function getTasks()              // snapshot mảng hiện tại
export function createTask(draft)      // id mới, status 'todo', push, save, notify
export function updateTask(id, draft)   // giữ status, merge, save, notify
export function deleteTask(id)          // remove, save, notify
export function moveTask(id, status)    // đổi status, save, notify
                                        // (status trùng cột nguồn → no-op re-render)
export function subscribe(listener)    // đăng ký listener 'tasks:changed'
```

- `id` sinh bằng `crypto.randomUUID()` (fallback `Date.now()+random`).
- `createTask` đặt `createdAt`; `updateTask` đặt `updatedAt`.
- `loadTasks` bọc `try/catch`: parse lỗi, `null`, hoặc không phải mảng → trả `[]` (Req 5.3).

### validate.js

```js
export function validateDraft(draft) {
  // returns { ok: true, task: normalizedDraft }
  //      or { ok: false, field: 'title', message: 'Tiêu đề không được để trống.' }
}
```

- Tiêu đề: bắt buộc sau `trim()`; khoảng trắng thuần bị coi là trống (Req 1.3).
- Mô tả, Người phụ trách: tùy chọn, `trim()` trước khi lưu.
- Ưu tiên: phải thuộc `['Thấp','Trung bình','Cao']`, mặc định `'Trung bình'` (Req 1.7).
- Hạn chót: chuỗi ngày `YYYY-MM-DD` hoặc rỗng; giá trị bất kỳ khác bị bỏ qua thành rỗng.

### filter.js

```js
export function matchesQuery(task, query)   // case-insensitive, khớp title hoặc assignee
export function matchesPriority(task, p)    // p === 'Tất cả' → true
export function isVisible(task, query, p)   // matchesQuery AND matchesPriority
export function visibleTasks(tasks, query, p)
```

So khớp dùng `String.prototype.toLowerCase()` (Unicode-safe cho tiếng Việt có dấu).

### stats.js

```js
export function countByStatus(tasks)  // {todo: n, doing: n, done: n}
export function completionPercent(tasks) // total=0 → 0, ngược lại done/total*100 (làm tròn 0 chữ số)
```

### ui.js

```js
export function initUI()
// - renderBoard(tasks, query, priorityFilter)
// - renderStats(counts, percent)
// - openCreateModal() / openEditModal(task) / closeModal()
// - bindDragAndDrop(onMove)
// - STRINGS (bảng hằng chuỗi tiếng Việt: labels, buttons, messages)
```

- Modal: một `<dialog>` (hoặc div overlay) dùng chung cho tạo/sửa; form gồm `input[name=title]`, `textarea[name=description]`, `input[name=assignee]`, `select[name=priority]` (3 option + mặc định), `input[type=date][name=dueDate]`.
- Thẻ (card): hiển thị tiêu đề, người phụ trách, ưu tiên (badge màu), hạn chót; nút `Sửa`, `Xóa` (confirm `window.confirm`), và nút chuyển trạng thái theo vị trí: cột `todo` → nút "Bắt đầu" (→doing); `doing` → nút "Tạm dừng" (→todo) và "Hoàn thành" (→done); `done` → không nút tiến (Req 2.2, 2.4).

  Ghi chú thiết kế (bổ sung có chủ đích cho Req 2.2): nút "Tạm dừng" (Đang làm → Cần làm) là một bổ sung có chủ đích so với dòng yêu cầu gốc của Req 2.2 (chỉ bắt buộc tiến tới `done`), nhằm cho phép người dùng đưa task đang làm trở lại cột Cần làm khi bị gián đoạn. Nút lùi này tồn tại song song với luồng tiến chuẩn và không thay thế hành vi "Bắt đầu"/"Hoàn thành".
- Drag-and-drop: `draggable=true` trên card, `dragstart` lưu `task.id`, các cột nghe `dragover` (chặn default) và `drop` → `moveTask(id, targetStatus)`. Khi task được thả vào chính cột nguồn (cột chứa task trước khi kéo), `moveTask` coi đây là no-op: status không đổi, chỉ render lại cột (re-render) và vẫn ghi sync storage/event như mọi mutation để giữ nhất quán — không sinh lỗi, không đổi thứ tự thẻ.
- Tìm kiếm: `input` event → re-render theo `isVisible`; lọc là `<select>` với "Tất cả" + 3 mức ưu tiên.
- Toàn bộ chuỗi hiển thị lấy từ `STRINGS` (tiếng Việt) — không chuỗi hard-code rải rác (Req 6.1).

### app.js (bootstrap)

`store.js` chỉ chứa các hàm module-level (không có `createStore()`); `app.js` gọi trực tiếp các hàm đó:

```js
import { loadTasks, subscribe, getTasks } from './store.js';
import { initUI } from './ui.js';

const ui = initUI();
subscribe(() => ui.renderAll(getTasks()));
ui.renderAll(loadTasks());   // render lần đầu từ LocalStorage
```

Giữ `currentQuery` và `currentPriority` trong closure app; mọi render đi qua `visibleTasks`.

## Data Models

```js
// Task
{
  id: string,            // UUID
  title: string,         // bắt buộc, đã trim
  description: string,   // tùy chọn
  assignee: string,      // tùy chọn, free-text
  priority: 'Thấp' | 'Trung bình' | 'Cao',
  dueDate: string,       // 'YYYY-MM-DD' | ''
  status: 'todo' | 'doing' | 'done',
  createdAt: string,     // ISO 8601
  updatedAt: string
}
```

LocalStorage key: `taskflow.tasks`. Giá trị: JSON mảng Task. Version key `taskflow.version = 1` để hỗ trợ migrate sau này.

Ép ràng buộc khi đọc: task thiếu `status` hợp lệ → coi là `todo`; `priority` không hợp lệ → `Trung bình`. Vậy load không bao giờ ném lỗi ra ngoài (Req 5.3).

## Error Handling

| Tình huống | Xử lý |
|---|---|
| Tiêu đề trống/whitespace | Thông báo đỏ trong modal "Tiêu đề không được để trống.", giữ modal mở, state không đổi (Req 1.3) |
| LocalStorage đọc lỗi / JSON hỏng / không phải mảng | `loadTasks` trả `[]`, app chạy bình thường (Req 5.3) |
| LocalStorage ghi lỗi (quota, private mode) | `try/catch`, hiển thị banner "Không thể lưu dữ liệu." ở đầu trang, tiếp tục hoạt động in-memory |
| ID không tồn tại khi update/delete/move | No-op im lặng, log `console.warn` |
| dueDate sai định dạng | Chuẩn hoá thành `''` |

## Testing Strategy

Kiểm thử bằng Playwright (hoặc jsdom + vitest cho tầng pure). Tầng pure (validate, filter, stats, store với storage mock) dùng property-based testing (100+ iterations mỗi property); tầng UI dùng example/integration test.

## Correctness Properties

### Property 1: Tạo công việc hợp lệ luôn vào cột Cần làm

*For any* bản nháp hợp lệ (tiêu đề không trống, ưu tiên hợp lệ, hạn chót hợp lệ hoặc rỗng), gọi `createTask` sẽ thêm đúng một task vào state với `status === 'todo'`, `priority` như bản nháp (hoặc 'Trung bình' nếu bỏ trống), và thẻ xuất hiện trong cột Cần làm.

**Validates: Requirements 1.2, 1.7**

### Property 2: Tiêu đề trống bị từ chối và state bất biến

*For any* chuỗi tiêu đề gồm toàn khoảng trắng (space, tab, newline) hoặc rỗng, `validateDraft` trả về kết quả lỗi, không task nào được tạo hay sửa, và danh sách task sau đó bằng chính nó.

**Validates: Requirements 1.3**

### Property 3: Chỉnh sửa là vòng lặp khép kín

*For any* task đã tồn tại và bản nháp sửa hợp lệ, mở form sửa điền sẵn dữ liệu hiện tại rồi xác nhận sẽ cho state có đúng một task với id cũ và các trường bằng bản nháp đã chuẩn hoá (trim, priority hợp lệ); số task không đổi.

**Validates: Requirements 1.4**

### Property 4: Chuyển trạng thái bằng nút luôn tới cột liền kề

*For any* task ở trạng thái `todo`, nút tiến đưa tới `doing`; *for any* task ở `doing`, nút tiến đưa tới `done`; task ở `done` không có nút tiến. Ngược lại nút lùi chỉ tồn tại ở `doing` (→`todo`) và `done` (→`doing`).

**Validates: Requirements 2.2, 2.4**

### Property 5: Kéo-thả đặt trạng thái theo cột đích

*For any* task và *any* cột đích trong {todo, doing, done}, sau khi thả task vào cột đích, `task.status` bằng cột đích và thẻ render nằm trong cột đó.

**Validates: Requirements 2.3**

### Property 6: Hiển thị thẻ thoả mãn đồng thời tìm kiếm và lọc

*For any* danh sách task, từ khóa `q` và bộ lọc `p`: một thẻ hiển thị khi và chỉ khi (`q` rỗng HOẶC title/assignee chứa `q` không phân biệt hoa/thường) VÀ (`p === 'Tất cả'` HOẶC `task.priority === p`). Đặc biệt với `q` rỗng và `p = 'Tất cả'`, mọi thẻ hiển thị.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

### Property 7: Thống kê luôn là hàm thuần của state

*For any* danh sách task: số đếm tại mỗi cột bằng số task có `status` tương ứng, và phần trăm hoàn thành bằng `done/total*100` (0 khi total = 0); và sau bất kỳ mutation nào, các con số render luôn bằng các giá trị tính lại từ state.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 8: Lưu trữ là vòng lặp khép kín và cập nhật tức thời

*For any* danh sách task hợp lệ, `saveTasks(tasks)` rồi `loadTasks()` trả về danh sách bằng danh sách ban đầu; và sau mỗi mutation (create/update/delete/move), nội dung JSON trong LocalStorage bằng snapshot state bộ nhớ ngay sau mutation.

**Validates: Requirements 5.1, 5.2**

### Property 9: Ưu tiên được bảo toàn qua lưu/tải

*For any* task với priority thuộc {'Thấp','Trung bình','Cao'}, sau khi lưu và tải lại, priority không đổi; và task mới không chọn priority thì priority là 'Trung bình'.

**Validates: Requirements 1.7, 5.2**

### Property 10: Đọc hỏng luôn về trạng thái an toàn

*For any* giá trị hỏng trong LocalStorage (chuỗi JSON không hợp lệ, `null`, không-mảng, task thiếu trường), `loadTasks` trả về danh sách rỗng hoặc danh sách đã ép ràng buộc hợp lệ, và không ném exception ra ngoài.

**Validates: Requirements 5.3**

**Ghi chú reflection:** Properties 3.1–3.4 được gộp vào Property 6; 4.1–4.3 gộp vào Property 7; 5.1–5.2 gộp vào Property 8. Các tiêu chí 1.1, 1.5, 1.6, 2.1, 6.1 (UI tĩnh/confirm/date-picker/nhãn tiếng Việt) được kiểm bằng example test hoặc smoke test, không phải property.
