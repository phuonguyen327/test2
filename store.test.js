// store.test.js — Property-based tests cho store.js
// Properties 1, 8, 9, 10 theo design.md "Correctness Properties".
// Dùng generator hand-rolled (seeded PRNG) + localStorage mock (Map-backed).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  STATUSES,
  loadTasks,
  saveTasks,
  getTasks,
  createTask,
  updateTask,
  deleteTask,
  moveTask,
  resetStore
} from './store.js';
import { PRIORITIES } from './validate.js';

// ---------------------------------------------------------------------------
// Seeded PRNG (mulberry32) + generators
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rng = mulberry32(12345);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const int = (min, max) => min + Math.floor(rng() * (max - min + 1));

// Chuỗi ngẫu nhiên từ alphabet có dấu tiếng Việt + ASCII + khoảng trắng
const CHARS = 'abcdefghijklmnopqrstuvwxyzáàảãạăâđêôơư1234567890 .\t';
function randString(maxLen = 12) {
  const n = int(0, maxLen);
  let s = '';
  for (let i = 0; i < n; i++) s += CHARS[Math.floor(rng() * CHARS.length)];
  return s;
}

function randNonEmptyTitle() {
  // Tiêu đề không trống sau trim: chữ + padding whitespace tuỳ ý
  return '  ' + randString(8).replace(/[\s.]/g, 'x') + int(1, 999) + '  ';
}

function randValidDueDate() {
  // Ngày lịch thật (YYYY-MM-DD)
  const y = int(2020, 2030);
  const m = int(1, 12);
  const d = int(1, 28);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function randDraft() {
  const withPriority = rng() < 0.8;
  const withDue = rng() < 0.7;
  return {
    title: randNonEmptyTitle(),
    description: randString(10),
    assignee: randString(8),
    ...(withPriority ? { priority: pick(PRIORITIES) } : {}),
    ...(withDue ? { dueDate: randValidDueDate() } : {})
  };
}

function randTaskList(maxLen = 12) {
  const n = int(0, maxLen);
  const list = [];
  for (let i = 0; i < n; i++) {
    const draft = randDraft();
    const d = new Date(Date.now() - int(0, 1e9)).toISOString();
    list.push({
      id: `id-${i}-${int(1000, 9999)}`,
      ...draft,
      dueDate: draft.dueDate ?? '',
      priority: draft.priority ?? 'Trung bình',
      status: pick(STATUSES),
      createdAt: d,
      updatedAt: d
    });
  }
  return list;
}

const ITER = 150;

// ---------------------------------------------------------------------------
// localStorage mock (Map-backed)
// ---------------------------------------------------------------------------

class MockLocalStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

const storage = new MockLocalStorage();

function installStorage() {
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true
  });
}

function uninstallStorage() {
  delete globalThis.localStorage;
}

// ---------------------------------------------------------------------------
// Property 1: Tạo công việc hợp lệ luôn vào cột Cần làm
// Validates: Requirements 1.2, 1.7
// ---------------------------------------------------------------------------

describe('Property 1: Tạo công việc hợp lệ luôn vào cột Cần làm', () => {
  beforeEach(() => {
    installStorage();
    storage.clear();
    resetStore();
  });
  afterEach(uninstallStorage);

  it('createTask với draft hợp lệ → status todo, priority như draft (hoặc Trung bình)', () => {
    for (let i = 0; i < ITER; i++) {
      storage.clear();
      resetStore();
      const draft = randDraft();
      const before = getTasks().length;
      const res = createTask(draft);
      expect(res.ok).toBe(true);
      const tasks = getTasks();
      expect(tasks.length).toBe(before + 1);
      const t = tasks[tasks.length - 1];
      expect(t.status).toBe('todo');
      expect(t.title).toBe(draft.title.trim());
      // Priority: như draft nếu hợp lệ, ngược lại mặc định 'Trung bình'
      const expectedPriority = PRIORITIES.includes(draft.priority)
        ? draft.priority
        : 'Trung bình';
      expect(t.priority).toBe(expectedPriority);
      expect(t.dueDate).toBe(
        draft.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(draft.dueDate) ? draft.dueDate : ''
      );
      // Thẻ nằm trong cột Cần làm: trong danh sách lọc theo status 'todo'
      expect(getTasks().some((x) => x.id === t.id && x.status === 'todo')).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Property 8: Lưu trữ là vòng lặp khép kín và cập nhật tức thời
// Validates: Requirements 5.1, 5.2
// ---------------------------------------------------------------------------

describe('Property 8: Lưu trữ là vòng lặp khép kín và cập nhật tức thời', () => {
  beforeEach(() => {
    installStorage();
    storage.clear();
    resetStore();
  });
  afterEach(uninstallStorage);

  it('saveTasks(list) rồi loadTasks() trả về danh sách bằng danh sách ban đầu', () => {
    for (let i = 0; i < ITER; i++) {
      storage.clear();
      const list = randTaskList();
      saveTasks(list);
      const loaded = loadTasks();
      // So sánh theo giá trị ngữ nghĩa (sanitizeTask giữ nguyên các trường hợp lệ)
      const norm = (l) =>
        l
          .map((t) => ({
            id: t.id,
            title: t.title.trim(),
            description: (t.description ?? '').trim(),
            assignee: (t.assignee ?? '').trim(),
            priority: t.priority,
            dueDate: t.dueDate,
            status: t.status,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt
          }))
          .sort((a, b) => a.id.localeCompare(b.id));
      expect(norm(loaded)).toEqual(norm(list));
    }
  });

  it('sau mỗi mutation, JSON trong localStorage bằng snapshot state ngay sau mutation', () => {
    for (let i = 0; i < ITER; i++) {
      storage.clear();
      resetStore();
      loadTasks();
      const checkSync = () => {
        const stored = JSON.parse(storage.getItem('taskflow.tasks'));
        expect(stored).toEqual(getTasks());
      };

      const res = createTask(randDraft());
      expect(res.ok).toBe(true);
      checkSync();

      const id = getTasks()[0].id;
      const upd = updateTask(id, randDraft());
      if (upd.ok) checkSync();

      if (rng() < 0.5) {
        moveTask(id, pick(STATUSES));
        checkSync();
      }
      if (rng() < 0.3) {
        deleteTask(id);
        checkSync();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Property 9: Ưu tiên được bảo toàn qua lưu/tải
// Validates: Requirements 1.7, 5.2
// ---------------------------------------------------------------------------

describe('Property 9: Ưu tiên được bảo toàn qua lưu/tải', () => {
  beforeEach(() => {
    installStorage();
    storage.clear();
    resetStore();
  });
  afterEach(uninstallStorage);

  it('priority hợp lệ không đổi qua save/load; draft thiếu priority → Trung bình', () => {
    for (let i = 0; i < ITER; i++) {
      storage.clear();
      const p = pick(PRIORITIES);
      const list = [
        {
          id: 'p-test',
          title: 'Task ưu tiên',
          description: '',
          assignee: '',
          priority: p,
          dueDate: '',
          status: pick(STATUSES),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ];
      saveTasks(list);
      const loaded = loadTasks();
      expect(loaded.length).toBe(1);
      expect(loaded[0].priority).toBe(p);

      // Task mới không chọn priority
      resetStore();
      createTask({ title: randNonEmptyTitle() });
      const created = getTasks();
      expect(created[created.length - 1].priority).toBe('Trung bình');
    }
  });
});

// ---------------------------------------------------------------------------
// Property 10: Đọc hỏng luôn về trạng thái an toàn
// Validates: Requirements 5.3
// ---------------------------------------------------------------------------

describe('Property 10: Đọc hỏng luôn về trạng thái an toàn', () => {
  beforeEach(() => {
    installStorage();
    storage.clear();
    resetStore();
  });
  afterEach(uninstallStorage);

  const CORRUPT_VALUES = [
    'not json {{{',
    '[1, 2, 3',
    '{"a":1}',
    'null',
    '42',
    '"chuỗi"',
    '{}',
    '[]',
    '[null, 42, "abc"]',
    '[{"title":"Thiếu trường"}]',
    '[{"id":"x","title":"Không status","priority":"Sai mức"}]',
    '[{"id":"y","title":"Ok","status":"lệnh_vờ","priority":"Cao","createdAt":"2024-01-01T00:00:00Z","updatedAt":"2024-01-01T00:00:00Z"}]'
  ];

  it('giá trị hỏng → loadTasks không ném, trả [] hoặc danh sách đã ép ràng buộc', () => {
    for (let i = 0; i < ITER; i++) {
      storage.clear();
      // Chu kỳ qua các dạng hỏng + biến thể ngẫu nhiên
      let raw = CORRUPT_VALUES[i % CORRUPT_VALUES.length];
      if (rng() < 0.3) {
        // Biến thể: chèn rác JSON ngẫu nhiên
        raw = raw.slice(0, int(0, raw.length)) + randString(4);
      }
      storage.setItem('taskflow.tasks', raw);

      let result;
      expect(() => {
        result = loadTasks();
      }).not.toThrow();
      expect(Array.isArray(result)).toBe(true);
      for (const t of result) {
        expect(STATUSES).toContain(t.status);
        expect(PRIORITIES).toContain(t.priority);
        expect(typeof t.id).toBe('string');
        expect(t.id).not.toBe('');
      }
      // Chuỗi JSON không hợp lệ / null / không-mảng → []
      const isPlainInvalid =
        raw === 'null' ||
        raw === '42' ||
        raw === '"chuỗi"' ||
        raw === '{}' ||
        (raw.startsWith('[') === false);
      if (isPlainInvalid) expect(result).toEqual([]);
      // Mảng chứa object hợp lệ từng phần vẫn giữ được các task "sửa được"
      if (raw.startsWith('[{"title":"Ok"')) {
        expect(result.length).toBe(1);
        expect(result[0].status).toBe('todo'); // status 'lệnh_vờ' ép về 'todo'
        expect(result[0].priority).toBe('Cao');
      }
      if (raw === '[{"id":"x","title":"Không status","priority":"Sai mức"}]') {
        expect(result.length).toBe(1);
        expect(result[0].priority).toBe('Trung bình');
        expect(result[0].status).toBe('todo');
      }
    }
  });
});
