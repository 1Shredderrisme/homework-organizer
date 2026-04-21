/**
 * app.js — Main application controller
 *
 * Wires together: OCR → Parser → Storage → UI rendering.
 * Handles all user interactions: upload, camera, task CRUD, filtering, sorting.
 */

(function () {
  'use strict';

  // ─── State ────────────────────────────────────────────────────────────────
  let currentFilter = 'all';
  let currentSort   = 'priority';
  let activeSource  = null;  // 'file' | 'camera' | 'text'
  let cameraStream  = null;
  let editingId     = null;

  // ─── DOM references ───────────────────────────────────────────────────────
  const $  = id => document.getElementById(id);
  const $$ = sel => document.querySelectorAll(sel);

  // ─── Initialise ───────────────────────────────────────────────────────────
  function init() {
    bindTabSwitching();
    bindUploadDrop();
    bindCameraControls();
    bindExtractButton();
    bindTaskListEvents();
    bindFilterSort();
    bindModals();
    bindHeaderActions();
    renderTasks();
  }

  // ─── Tab switching ────────────────────────────────────────────────────────
  function bindTabSwitching() {
    $$('.input-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.input-tab').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-selected','false'); });
        $$('.tab-content').forEach(c => c.classList.add('hidden'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        $('tab-' + btn.dataset.tab).classList.remove('hidden');
        activeSource = btn.dataset.tab;
        checkExtractReady();
      });
    });
  }

  // ─── File upload & drag-and-drop ─────────────────────────────────────────
  function bindUploadDrop() {
    const zone = $('dropZone');
    const fileInput = $('fileInput');

    zone.addEventListener('click', () => fileInput.click());
    zone.addEventListener('keypress', e => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });

    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragging'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragging'));
    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('dragging');
      const file = e.dataTransfer.files[0];
      if (file) loadImageFile(file);
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files[0]) loadImageFile(fileInput.files[0]);
    });
  }

  function loadImageFile(file) {
    if (!file.type.startsWith('image/')) { showToast('Please upload an image file.'); return; }

    const reader = new FileReader();
    reader.onload = e => {
      const preview = $('imagePreview');
      preview.src = e.target.result;
      preview.classList.remove('hidden');
      $('dropZoneContent').classList.add('hidden');
      activeSource = 'file';
      checkExtractReady();
    };
    reader.readAsDataURL(file);
  }

  // ─── Camera ───────────────────────────────────────────────────────────────
  function bindCameraControls() {
    $('startCameraBtn').addEventListener('click', startCamera);
    $('captureBtn').addEventListener('click', capturePhoto);
    $('retakeBtn').addEventListener('click', retakePhoto);
    $('mobileCameraBtn').addEventListener('click', () => $('mobileCameraInput').click());
    $('mobileCameraInput').addEventListener('change', () => {
      if ($('mobileCameraInput').files[0]) loadImageFile($('mobileCameraInput').files[0]);
    });
  }

  async function startCamera() {
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const feed = $('cameraFeed');
      feed.srcObject = cameraStream;
      feed.classList.remove('hidden');
      $('cameraPlaceholder').classList.add('hidden');
      $('startCameraBtn').classList.add('hidden');
      $('captureBtn').classList.remove('hidden');
    } catch (e) {
      showToast('Camera access denied or unavailable. Try the upload or paste text method.');
    }
  }

  function capturePhoto() {
    const feed = $('cameraFeed');
    const canvas = $('cameraCanvas');
    canvas.width  = feed.videoWidth;
    canvas.height = feed.videoHeight;
    canvas.getContext('2d').drawImage(feed, 0, 0);

    const dataURL = canvas.toDataURL('image/jpeg', 0.9);
    const preview = $('capturedPhoto');
    preview.src = dataURL;
    preview.classList.remove('hidden');
    feed.classList.add('hidden');

    // Stop stream
    if (cameraStream) { cameraStream.getTracks().forEach(t => t.stop()); cameraStream = null; }
    $('captureBtn').classList.add('hidden');
    $('retakeBtn').classList.remove('hidden');

    activeSource = 'camera';
    checkExtractReady();
  }

  function retakePhoto() {
    $('capturedPhoto').classList.add('hidden');
    $('retakeBtn').classList.add('hidden');
    $('cameraFeed').classList.add('hidden');
    $('cameraPlaceholder').classList.remove('hidden');
    $('startCameraBtn').classList.remove('hidden');
    activeSource = null;
    checkExtractReady();
  }

  // ─── Extract button readiness ─────────────────────────────────────────────
  function checkExtractReady() {
    const tab  = document.querySelector('.input-tab.active').dataset.tab;
    let ready = false;
    if (tab === 'upload')  ready = !$('imagePreview').classList.contains('hidden');
    if (tab === 'camera')  ready = !$('capturedPhoto').classList.contains('hidden');
    if (tab === 'text')    ready = $('rawTextInput').value.trim().length > 5;
    $('extractBtn').disabled = !ready;
  }

  // ─── Text input change listener ────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    $('rawTextInput').addEventListener('input', checkExtractReady);
  });

  // ─── Extract button → OCR + parse ────────────────────────────────────────
  function bindExtractButton() {
    $('extractBtn').addEventListener('click', runExtraction);
  }

  async function runExtraction() {
    const tab = document.querySelector('.input-tab.active').dataset.tab;
    $('extractBtn').disabled = true;
    $('extractBtn').textContent = 'Processing…';

    try {
      let rawText = '';

      if (tab === 'text') {
        // Use pasted text directly
        rawText = $('rawTextInput').value;
        showExtractedReview(rawText);
        processTextToTasks(rawText);
        return;
      }

      // Run OCR on image
      const imgSrc = tab === 'upload'
        ? $('imagePreview').src
        : $('capturedPhoto').src;

      // Show progress UI
      $('ocrProgress').classList.remove('hidden');
      $('extractedReview').classList.add('hidden');

      rawText = await OCR.recognize(imgSrc, handleOCRProgress);
      rawText = OCR.cleanRawText(rawText);

      $('ocrProgress').classList.add('hidden');

      if (!rawText.trim()) {
        showToast('No text detected. Try a clearer image or use "Paste Text".');
        return;
      }

      showExtractedReview(rawText);
      processTextToTasks(rawText);

    } catch (e) {
      console.error('Extraction error:', e);
      showToast('OCR failed — try a clearer image or paste the text manually.');
      $('ocrProgress').classList.add('hidden');
    } finally {
      $('extractBtn').disabled = false;
      $('extractBtn').innerHTML = `
        <svg viewBox="0 0 20 20" fill="none" width="18" height="18" aria-hidden="true">
          <path d="M5 6l5-4 5 4M5 14l5 4 5-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        Extract Tasks`;
    }
  }

  function handleOCRProgress({ status, progress }) {
    const pct = Math.round(progress * 100);
    const labels = { loading: 'Loading OCR engine…', init: 'Initializing…', recognizing: 'Recognizing text…', done: 'Done!' };
    $('progressLabel').textContent = labels[status] || 'Processing…';
    $('progressBarFill').style.width = pct + '%';
    $('progressPct').textContent = pct + '%';
  }

  function showExtractedReview(text) {
    const area = $('extractedText');
    area.value = text;
    $('extractedReview').classList.remove('hidden');
    // If user edits the text, re-parse on extract button click
    area.addEventListener('input', () => {
      $('extractBtn').dataset.reviewMode = 'true';
    }, { once: true });
  }

  function processTextToTasks(rawText) {
    // If there is a user-edited version in the review area, use that
    const reviewArea = $('extractedText');
    const textToParse = !reviewArea.classList.contains('hidden')
      ? reviewArea.value
      : rawText;

    const newTasks = Parser.parse(textToParse);

    if (!newTasks.length) {
      showToast('No tasks found — try editing the extracted text and extracting again.');
      return;
    }

    Storage.add(newTasks);
    renderTasks();
    showToast(`${newTasks.length} task${newTasks.length > 1 ? 's' : ''} added!`);

    // Auto-scroll to task list on mobile
    if (window.innerWidth < 900) {
      document.querySelector('.panel-tasks').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  // ─── Task list rendering ──────────────────────────────────────────────────
  function renderTasks() {
    let tasks = Storage.load();

    // Filter
    if (currentFilter === 'urgent') tasks = tasks.filter(t => !t.completed && t.priority === 'urgent');
    else if (currentFilter === 'high') tasks = tasks.filter(t => !t.completed && (t.priority === 'urgent' || t.priority === 'high'));
    else if (currentFilter === 'active') tasks = tasks.filter(t => !t.completed);
    else if (currentFilter === 'done') tasks = tasks.filter(t => t.completed);

    // Sort
    tasks = Parser.sort(tasks, currentSort);

    const list = $('taskList');
    list.innerHTML = '';

    if (tasks.length === 0) {
      $('emptyState').classList.remove('hidden');
    } else {
      $('emptyState').classList.add('hidden');
      tasks.forEach(task => list.appendChild(renderTaskCard(task)));
    }

    updateStats();
  }

  function renderTaskCard(task) {
    const card = document.createElement('div');
    card.className = `task-card priority-${task.priority} ${task.completed ? 'completed' : ''}`;
    card.dataset.id = task.id;
    card.setAttribute('role', 'listitem');

    // Build deadline display
    let deadlineHtml = '';
    if (task.deadlineDisplay) {
      const today = new Date(); today.setHours(0,0,0,0);
      const isOverdue = task.deadlineDate && new Date(task.deadlineDate) < today && !task.completed;
      const isSoon = !isOverdue && task.priority === 'urgent';
      deadlineHtml = `
        <span class="task-deadline ${isOverdue ? 'overdue' : isSoon ? 'soon' : ''}">
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <circle cx="6" cy="6" r="5" stroke="currentColor" stroke-width="1.2"/>
            <path d="M6 3v3.2L8 8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
          </svg>
          ${isOverdue ? 'OVERDUE · ' : ''}${task.deadlineDisplay}
        </span>`;
    }

    const badgeClass = { urgent:'badge-urgent', high:'badge-high', medium:'badge-medium', low:'badge-low' }[task.priority];

    card.innerHTML = `
      <div class="task-checkbox" data-action="toggle" data-id="${task.id}" role="checkbox"
           aria-checked="${task.completed}" aria-label="Mark as ${task.completed ? 'incomplete' : 'complete'}"
           tabindex="0"></div>
      <div class="task-content">
        <div class="task-name">${escapeHtml(task.name)}</div>
        <div class="task-meta">
          ${task.subject ? `<span class="task-subject">${escapeHtml(task.subject)}</span>` : ''}
          ${deadlineHtml}
          <span class="task-priority-badge ${badgeClass}">${task.priority}</span>
        </div>
        ${task.notes ? `<div class="task-notes">${escapeHtml(task.notes)}</div>` : ''}
      </div>
      <div class="task-actions">
        <button class="task-action-btn" data-action="edit" data-id="${task.id}" title="Edit task" aria-label="Edit task">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 10.5L10.5 2l1.5 1.5L3.5 12H2v-1.5z" stroke="currentColor" stroke-width="1.2" fill="none"/>
          </svg>
        </button>
        <button class="task-action-btn delete" data-action="delete" data-id="${task.id}" title="Delete task" aria-label="Delete task">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 4h10M5 4V2h4v2M6 6.5v4M8 6.5v4M3 4l.8 8h6.4L11 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>`;

    return card;
  }

  // ─── Task list event delegation ────────────────────────────────────────────
  function bindTaskListEvents() {
    $('taskList').addEventListener('click', handleTaskAction);
    $('taskList').addEventListener('keypress', e => {
      if (e.key === 'Enter' || e.key === ' ') handleTaskAction(e);
    });
  }

  function handleTaskAction(e) {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const { action, id } = el.dataset;
    if (action === 'toggle') {
      Storage.toggleComplete(id);
      renderTasks();
    } else if (action === 'edit') {
      openEditModal(id);
    } else if (action === 'delete') {
      if (confirm('Delete this task?')) {
        Storage.remove(id);
        renderTasks();
        showToast('Task deleted.');
      }
    }
  }

  // ─── Stats update ─────────────────────────────────────────────────────────
  function updateStats() {
    const all   = Storage.load();
    const total = all.length;
    const done  = all.filter(t => t.completed).length;
    const urgent = all.filter(t => !t.completed && t.priority === 'urgent').length;
    const pct   = total ? Math.round(done / total * 100) : 0;

    $('statTotal').textContent  = total;
    $('statDone').textContent   = done;
    $('statUrgent').textContent = urgent;
    $('statPct').textContent    = pct + '%';

    // SVG progress ring: circumference = 2π×15.9 ≈ 99.9 ≈ 100
    $('progressRing').setAttribute('stroke-dasharray', `${pct} 100`);
  }

  // ─── Filter & Sort ────────────────────────────────────────────────────────
  function bindFilterSort() {
    $$('.filter-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.filter-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter;
        renderTasks();
      });
    });

    $('sortSelect').addEventListener('change', e => {
      currentSort = e.target.value;
      renderTasks();
    });
  }

  // ─── Edit Modal ───────────────────────────────────────────────────────────
  function bindModals() {
    // Edit modal
    $('closeModal').addEventListener('click', closeEditModal);
    $('cancelEdit').addEventListener('click', closeEditModal);
    $('saveEdit').addEventListener('click', saveEdit);
    $('editModal').addEventListener('click', e => { if (e.target === $('editModal')) closeEditModal(); });

    // Add modal
    $('addManualBtn').addEventListener('click', () => openAddModal());
    $('closeAddModal').addEventListener('click', closeAddModal);
    $('cancelAdd').addEventListener('click', closeAddModal);
    $('saveAdd').addEventListener('click', saveAdd);
    $('addModal').addEventListener('click', e => { if (e.target === $('addModal')) closeAddModal(); });

    // Close on Escape
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closeEditModal(); closeAddModal(); }
    });
  }

  function openEditModal(id) {
    const task = Storage.load().find(t => t.id === id);
    if (!task) return;
    editingId = id;

    $('editName').value         = task.name;
    $('editSubject').value      = task.subject || '';
    $('editDeadlineDate').value = task.deadlineDate || '';
    $('editPriority').value     = task.priority;
    $('editNotes').value        = task.notes || '';

    $('editModal').classList.remove('hidden');
    $('editName').focus();
  }

  function closeEditModal() {
    $('editModal').classList.add('hidden');
    editingId = null;
  }

  function saveEdit() {
    if (!editingId) return;
    const name = $('editName').value.trim();
    if (!name) { $('editName').focus(); return; }

    const deadlineDate = $('editDeadlineDate').value;
    let deadlineDisplay = null;
    if (deadlineDate) {
      const d = new Date(deadlineDate + 'T00:00:00');
      deadlineDisplay = Parser.formatDate(d);
    }

    Storage.update(editingId, {
      name,
      subject:        $('editSubject').value,
      deadlineDate:   deadlineDate || null,
      deadlineDisplay,
      priority:       $('editPriority').value,
      notes:          $('editNotes').value.trim() || null,
    });

    closeEditModal();
    renderTasks();
    showToast('Task updated.');
  }

  // ─── Add Manual Task Modal ────────────────────────────────────────────────
  function openAddModal() {
    $('addName').value  = '';
    $('addSubject').value = '';
    $('addDeadlineDate').value = '';
    $('addNotes').value = '';
    $('addModal').classList.remove('hidden');
    $('addName').focus();
  }

  function closeAddModal() { $('addModal').classList.add('hidden'); }

  function saveAdd() {
    const name = $('addName').value.trim();
    if (!name) { $('addName').focus(); return; }

    const deadlineDate = $('addDeadlineDate').value;
    let deadlineDisplay = null, priority = 'low';
    if (deadlineDate) {
      const d = new Date(deadlineDate + 'T00:00:00');
      deadlineDisplay = Parser.formatDate(d);
      priority = Parser.priorityFromDate(d);
    }

    const task = {
      id:              Parser.uid(),
      name,
      subject:         $('addSubject').value,
      deadlineDate:    deadlineDate || null,
      deadlineDisplay,
      deadlineText:    deadlineDate || null,
      priority,
      notes:           $('addNotes').value.trim() || null,
      completed:       false,
      createdAt:       new Date().toISOString(),
    };

    Storage.add(task);
    closeAddModal();
    renderTasks();
    showToast('Task added!');
  }

  // ─── Header buttons ────────────────────────────────────────────────────────
  function bindHeaderActions() {
    $('clearAllBtn').addEventListener('click', () => {
      if (!Storage.load().length) { showToast('No tasks to clear.'); return; }
      if (confirm('Clear all tasks? This cannot be undone.')) {
        Storage.clear();
        renderTasks();
        showToast('All tasks cleared.');
      }
    });

    $('exportBtn').addEventListener('click', exportTasks);
  }

  function exportTasks() {
    const tasks = Storage.load();
    if (!tasks.length) { showToast('No tasks to export.'); return; }

    const lines = ['Auto Homework Organizer — Export', '='.repeat(40), ''];
    Parser.sort(tasks, 'priority').forEach((t, i) => {
      const done = t.completed ? '[DONE] ' : '';
      lines.push(`${i + 1}. ${done}${t.name}`);
      if (t.subject)        lines.push(`   Subject:  ${t.subject}`);
      if (t.deadlineDisplay) lines.push(`   Due:      ${t.deadlineDisplay}`);
      if (t.notes)          lines.push(`   Notes:    ${t.notes}`);
      lines.push(`   Priority: ${t.priority.toUpperCase()}`);
      lines.push('');
    });
    lines.push(`Exported: ${new Date().toLocaleString()}`);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `homework-tasks-${new Date().toISOString().slice(0,10)}.txt`
    });
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported to text file!');
  }

  // ─── Toast notification ───────────────────────────────────────────────────
  let toastTimer;
  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.add('hidden'), 3000);
  }

  // ─── Utility ──────────────────────────────────────────────────────────────
  function escapeHtml(str) {
    return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ─── Boot ─────────────────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose for console debugging
  window._HW = { Storage, Parser, OCR };
})();
