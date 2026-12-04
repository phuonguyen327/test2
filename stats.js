// stats.js — thống kê thuần: đếm cột, phần trăm hoàn thành.
// Pure functions: không chạm DOM, không chạm storage.

export const STATUSES = ['todo', 'doing', 'done'];

/**
 * Đếm số thẻ theo từng cột trạng thái.
 * @param {Array<{status: string}>} tasks
 * @returns {{todo: number, doing: number, done: number}}
 */
export function countByStatus(tasks) {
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
export function completionPercent(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) return 0;
  const total = tasks.length;
  const done = tasks.filter((t) => t && t.status === 'done').length;
  return Math.round((done / total) * 100);
}
