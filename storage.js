/**
 * storage.js — LocalStorage task persistence
 * Handles all CRUD operations for homework tasks.
 * Data is stored under the key 'hw_tasks' as JSON.
 */

const Storage = (() => {
  const KEY = 'hw_tasks';

  /** Load all tasks from localStorage. Returns an array. */
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.warn('Storage.load failed:', e);
      return [];
    }
  }

  /** Save the full tasks array to localStorage. */
  function save(tasks) {
    try {
      localStorage.setItem(KEY, JSON.stringify(tasks));
    } catch (e) {
      console.warn('Storage.save failed:', e);
    }
  }

  /** Add one or multiple tasks. Returns updated array. */
  function add(tasksToAdd) {
    const existing = load();
    const newTasks = Array.isArray(tasksToAdd) ? tasksToAdd : [tasksToAdd];
    const merged = [...existing, ...newTasks];
    save(merged);
    return merged;
  }

  /** Update a task by id. Returns updated array. */
  function update(id, changes) {
    const tasks = load().map(t =>
      t.id === id ? { ...t, ...changes, updatedAt: new Date().toISOString() } : t
    );
    save(tasks);
    return tasks;
  }

  /** Delete a task by id. Returns updated array. */
  function remove(id) {
    const tasks = load().filter(t => t.id !== id);
    save(tasks);
    return tasks;
  }

  /** Clear all tasks. */
  function clear() {
    localStorage.removeItem(KEY);
  }

  /** Toggle completion status. Returns updated array. */
  function toggleComplete(id) {
    const tasks = load().map(t =>
      t.id === id
        ? { ...t, completed: !t.completed, updatedAt: new Date().toISOString() }
        : t
    );
    save(tasks);
    return tasks;
  }

  return { load, save, add, update, remove, clear, toggleComplete };
})();
