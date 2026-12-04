// validate.js — pure form validation for TaskFlow drafts.
// No DOM, no storage. See design.md "validate.js".

export const PRIORITIES = ['Thấp', 'Trung bình', 'Cao'];
export const DEFAULT_PRIORITY = 'Trung bình';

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
export function validateDraft(draft) {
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
