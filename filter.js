// filter.js — tìm kiếm + lọc (pure functions, không chạm DOM/storage)
// Requirements 3.1–3.4, Property 6

export const ALL_PRIORITY = 'Tất cả';
export const PRIORITIES = ['Thấp', 'Trung bình', 'Cao'];

/**
 * Khớp từ khóa với tiêu đề hoặc người phụ trách (không phân biệt hoa/thường).
 * Query rỗng (sau trim) → true.
 */
export function matchesQuery(task, query) {
  const q = String(query == null ? '' : query).trim().toLowerCase();
  if (q === '') return true;
  const title = String(task.title == null ? '' : task.title).toLowerCase();
  const assignee = String(task.assignee == null ? '' : task.assignee).toLowerCase();
  return title.includes(q) || assignee.includes(q);
}

/**
 * Khớp mức ưu tiên: 'Tất cả' → true; ngược lại so sánh bằng task.priority.
 */
export function matchesPriority(task, p) {
  const priority = p == null || p === '' ? ALL_PRIORITY : p;
  if (priority === ALL_PRIORITY) return true;
  return task.priority === priority;
}

/**
 * Thẻ hiển thị khi và chỉ khi thoả cả tìm kiếm VÀ lọc (AND).
 */
export function isVisible(task, query, p) {
  return matchesQuery(task, query) && matchesPriority(task, p);
}

/**
 * Trả về mảng task hiển thị theo query + priority filter.
 */
export function visibleTasks(tasks, query, p) {
  if (!Array.isArray(tasks)) return [];
  return tasks.filter((t) => isVisible(t, query, p));
}
