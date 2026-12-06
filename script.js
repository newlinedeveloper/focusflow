/**
 * FocusFlow — Pomodoro Timer + Task Management Web Application
 * Mobile-responsive Vanilla JS implementation with timestamp-based timer accuracy,
 * task-wise actual vs. estimated time attribution, and localStorage persistence.
 */
(function () {
  "use strict";

  const STORAGE_KEYS = {
    TASKS: "focusflow_tasks_v1",
    SETTINGS: "focusflow_settings_v1",
    TIMER: "focusflow_timer_v1",
    STATS: "focusflow_stats_v1",
    THEME: "focusflow_theme_v1"
  };

  const RING_CIRCUMFERENCE = 2 * Math.PI * 114;

  const DEFAULT_SETTINGS = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    sessionsBeforeLongBreak: 4,
    dailyGoalHours: 6,
    autoStartBreaks: false,
    autoStartFocus: false,
    soundEnabled: true,
    browserNotifications: false
  };

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  let settings = { ...DEFAULT_SETTINGS, ...loadJSON(STORAGE_KEYS.SETTINGS, {}) };
  let tasks = loadJSON(STORAGE_KEYS.TASKS, []);
  let statsHistory = loadJSON(STORAGE_KEYS.STATS, {});
  let filterMode = "all";
  let sortMode = "created";
  let pendingDeleteTaskId = null;

  let timer = {
    mode: "focus",
    status: "idle",
    totalDurationSec: settings.focusMinutes * 60,
    remainingSec: settings.focusMinutes * 60,
    endTimestampMs: null,
    selectedTaskId: null,
    lastCommittedFocusMs: null,
    cycleFocusCount: 0
  };

  const dom = {
    liveDate: document.getElementById("liveDate"),
    liveTime: document.getElementById("liveTime"),
    headerGoalText: document.getElementById("headerGoalText"),
    headerGoalBar: document.getElementById("headerGoalBar"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    iconSun: document.getElementById("iconSun"),
    iconMoon: document.getElementById("iconMoon"),
    openSettingsBtn: document.getElementById("openSettingsBtn"),
    toastBanner: document.getElementById("toastBanner"),

    toggleTaskFormBtn: document.getElementById("toggleTaskFormBtn"),
    taskForm: document.getElementById("taskForm"),
    taskFormModeLabel: document.getElementById("taskFormModeLabel"),
    cancelEditBtn: document.getElementById("cancelEditBtn"),
    editingTaskId: document.getElementById("editingTaskId"),
    taskTitle: document.getElementById("taskTitle"),
    taskDesc: document.getElementById("taskDesc"),
    estHours: document.getElementById("estHours"),
    estMinutes: document.getElementById("estMinutes"),
    taskPriority: document.getElementById("taskPriority"),
    taskCategory: document.getElementById("taskCategory"),
    taskDueDate: document.getElementById("taskDueDate"),
    saveTaskBtn: document.getElementById("saveTaskBtn"),
    formValidationMsg: document.getElementById("formValidationMsg"),
    filterBtns: document.querySelectorAll(".pill-btn"),
    taskSortSelect: document.getElementById("taskSortSelect"),
    taskListContainer: document.getElementById("taskListContainer"),

    timerPanel: document.querySelector(".timer-panel"),
    modeTabs: document.querySelectorAll(".mode-tab"),
    activeTaskName: document.getElementById("activeTaskName"),
    activeTaskTimeMeta: document.getElementById("activeTaskTimeMeta"),
    timerProgressRing: document.getElementById("timerProgressRing"),
    sessionTypeBadge: document.getElementById("sessionTypeBadge"),
    timerDisplay: document.getElementById("timerDisplay"),
    sessionCycleIndicator: document.getElementById("sessionCycleIndicator"),
    startResumeBtn: document.getElementById("startResumeBtn"),
    pauseBtn: document.getElementById("pauseBtn"),
    resetBtn: document.getElementById("resetBtn"),
    skipBtn: document.getElementById("skipBtn"),
    cycleDotsContainer: document.getElementById("cycleDotsContainer"),
    cycleHelperLabel: document.getElementById("cycleHelperLabel"),

    todayDateBadge: document.getElementById("todayDateBadge"),
    dailySummaryText: document.getElementById("dailySummaryText"),
    statCompletedTasks: document.getElementById("statCompletedTasks"),
    statActualFocus: document.getElementById("statActualFocus"),
    statCompletedSessions: document.getElementById("statCompletedSessions"),
    statRemainingTime: document.getElementById("statRemainingTime"),
    statTaskPct: document.getElementById("statTaskPct"),
    statTaskBar: document.getElementById("statTaskBar"),
    statTimeCompareText: document.getElementById("statTimeCompareText"),
    statTimeBar: document.getElementById("statTimeBar"),
    taskBreakdownList: document.getElementById("taskBreakdownList"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    resetDailyStatsBtn: document.getElementById("resetDailyStatsBtn"),

    settingsModal: document.getElementById("settingsModal"),
    closeSettingsBtn: document.getElementById("closeSettingsBtn"),
    settingsForm: document.getElementById("settingsForm"),
    setFocusMin: document.getElementById("setFocusMin"),
    setShortBreakMin: document.getElementById("setShortBreakMin"),
    setLongBreakMin: document.getElementById("setLongBreakMin"),
    setSessionsBeforeLong: document.getElementById("setSessionsBeforeLong"),
    setDailyGoalHours: document.getElementById("setDailyGoalHours"),
    setAutoStartBreaks: document.getElementById("setAutoStartBreaks"),
    setAutoStartFocus: document.getElementById("setAutoStartFocus"),
    setSoundEnabled: document.getElementById("setSoundEnabled"),
    setBrowserNotify: document.getElementById("setBrowserNotify"),
    restoreDefaultSettingsBtn: document.getElementById("restoreDefaultSettingsBtn"),

    deleteModal: document.getElementById("deleteModal"),
    deleteModalMessage: document.getElementById("deleteModalMessage"),
    cancelDeleteBtn: document.getElementById("cancelDeleteBtn"),
    confirmDeleteBtn: document.getElementById("confirmDeleteBtn")
  };

  /* ========================================================================
     1. UTILITIES & FORMATTING
     ======================================================================== */
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = String(str ?? "");
    return div.innerHTML;
  }

  function formatDurationHuman(totalSeconds) {
    const sec = Math.max(0, Math.round(totalSeconds));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
    if (hrs > 0) return `${hrs} ${hrs === 1 ? "hour" : "hours"}`;
    if (mins > 0) return `${mins} min`;
    if (sec > 0) return `${sec} sec`;
    return "0 min";
  }

  function formatDurationCompact(totalSeconds) {
    const sec = Math.max(0, Math.round(totalSeconds));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m`;
  }

  function formatMMSS(totalSeconds) {
    const clamped = Math.max(0, Math.ceil(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function getTodayStats() {
    const key = getTodayKey();
    if (!statsHistory[key]) {
      statsHistory[key] = {
        focusSeconds: 0,
        completedSessions: 0,
        completedTaskIds: []
      };
    }
    return statsHistory[key];
  }

  function persistAll() {
    saveJSON(STORAGE_KEYS.TASKS, tasks);
    saveJSON(STORAGE_KEYS.SETTINGS, settings);
    saveJSON(STORAGE_KEYS.TIMER, timer);
    saveJSON(STORAGE_KEYS.STATS, statsHistory);
  }

  let toastTimeout = null;
  function showToast(message) {
    dom.toastBanner.textContent = message;
    dom.toastBanner.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      dom.toastBanner.hidden = true;
    }, 5500);
  }

  function playCompletionChime() {
    if (!settings.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, ctx.currentTime + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.14);
        osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
      });
    } catch (_) {
      // Ignore audio block if user hasn't interacted yet
    }
  }

  function sendDesktopNotification(title, body) {
    if (!settings.browserNotifications || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      new Notification(title, { body });
    }
  }

  /* ========================================================================
     2. HEADER LIVE CLOCK & THEME
     ======================================================================== */
  function updateLiveHeaderClock() {
    const now = new Date();
    const isNarrow = window.innerWidth < 480;
    dom.liveDate.textContent = now.toLocaleDateString(undefined, {
      weekday: isNarrow ? undefined : "short",
      month: "short",
      day: "numeric",
      year: isNarrow ? undefined : "numeric"
    });
    dom.liveTime.textContent = now.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    dom.todayDateBadge.textContent = now.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric"
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    dom.iconSun.hidden = isDark;
    dom.iconMoon.hidden = !isDark;
    saveJSON(STORAGE_KEYS.THEME, theme);
  }

  /* ========================================================================
     3. ACCURATE FOCUS TIME ATTRIBUTION (ZERO DOUBLE-COUNTING)
     ======================================================================== */
  function flushRunningFocusTime(nowMs = Date.now()) {
    if (timer.mode !== "focus" || timer.status !== "running") return 0;
    if (!timer.lastCommittedFocusMs) {
      timer.lastCommittedFocusMs = nowMs;
      return 0;
    }

    const effectiveEndMs = timer.endTimestampMs ? Math.min(nowMs, timer.endTimestampMs) : nowMs;
    const deltaMs = effectiveEndMs - timer.lastCommittedFocusMs;
    const elapsedSec = Math.floor(deltaMs / 1000);

    if (elapsedSec <= 0) return 0;

    timer.lastCommittedFocusMs += elapsedSec * 1000;

    const today = getTodayStats();
    today.focusSeconds += elapsedSec;

    if (timer.selectedTaskId) {
      const task = tasks.find((t) => t.id === timer.selectedTaskId);
      if (task && !task.completed) {
        task.actualSeconds = (task.actualSeconds || 0) + elapsedSec;
      }
    }

    return elapsedSec;
  }

  /* ========================================================================
     4. POMODORO TIMER ENGINE
     ======================================================================== */
  function getModeDurationSeconds(mode) {
    if (mode === "shortBreak") return settings.shortBreakMinutes * 60;
    if (mode === "longBreak") return settings.longBreakMinutes * 60;
    return settings.focusMinutes * 60;
  }

  function switchTimerMode(newMode, autoStart = false) {
    if (timer.status === "running" && timer.mode === "focus") {
      flushRunningFocusTime(Date.now());
    }

    const duration = getModeDurationSeconds(newMode);
    timer.mode = newMode;
    timer.totalDurationSec = duration;
    timer.remainingSec = duration;

    if (autoStart) {
      const now = Date.now();
      timer.status = "running";
      timer.endTimestampMs = now + duration * 1000;
      timer.lastCommittedFocusMs = newMode === "focus" ? now : null;
    } else {
      timer.status = "idle";
      timer.endTimestampMs = null;
      timer.lastCommittedFocusMs = null;
    }

    persistAll();
    renderAll();
  }

  function startOrResumeTimer() {
    if (timer.status === "running") return;

    const now = Date.now();
    if (timer.remainingSec <= 0) {
      timer.remainingSec = getModeDurationSeconds(timer.mode);
      timer.totalDurationSec = timer.remainingSec;
    }

    timer.status = "running";
    timer.endTimestampMs = now + timer.remainingSec * 1000;
    timer.lastCommittedFocusMs = timer.mode === "focus" ? now : null;

    persistAll();
    renderTimer();
  }

  function pauseTimer() {
    if (timer.status !== "running") return;

    const now = Date.now();
    if (timer.mode === "focus") {
      flushRunningFocusTime(now);
    }

    timer.remainingSec = Math.max(0, Math.ceil((timer.endTimestampMs - now) / 1000));
    timer.status = "paused";
    timer.endTimestampMs = null;
    timer.lastCommittedFocusMs = null;

    persistAll();
    renderAll();
  }

  function resetTimer() {
    if (timer.status === "running" && timer.mode === "focus") {
      flushRunningFocusTime(Date.now());
    }

    const duration = getModeDurationSeconds(timer.mode);
    timer.status = "idle";
    timer.totalDurationSec = duration;
    timer.remainingSec = duration;
    timer.endTimestampMs = null;
    timer.lastCommittedFocusMs = null;

    persistAll();
    renderAll();
  }

  function completeCurrentSession(wasSkipped = false) {
    const now = Date.now();
    const finishedMode = timer.mode;

    if (finishedMode === "focus") {
      if (timer.status === "running") {
        flushRunningFocusTime(now);
      }

      if (!wasSkipped) {
        const today = getTodayStats();
        today.completedSessions += 1;
        timer.cycleFocusCount += 1;

        if (timer.selectedTaskId) {
          const task = tasks.find((t) => t.id === timer.selectedTaskId);
          if (task && !task.completed) {
            task.completedPomodoros = (task.completedPomodoros || 0) + 1;
          }
        }

        playCompletionChime();
        const isLongBreakDue = timer.cycleFocusCount >= settings.sessionsBeforeLongBreak;
        const nextMode = isLongBreakDue ? "longBreak" : "shortBreak";
        if (isLongBreakDue) {
          timer.cycleFocusCount = 0;
        }

        const msg = isLongBreakDue
          ? "Focus session complete! Time for a Long Break."
          : "Focus session complete! Time for a Short Break.";
        showToast(msg);
        sendDesktopNotification("FocusFlow", msg);

        switchTimerMode(nextMode, settings.autoStartBreaks);
        return;
      } else {
        switchTimerMode("shortBreak", false);
        return;
      }
    } else {
      if (!wasSkipped) {
        playCompletionChime();
        const msg = "Break finished! Ready for your next Focus session.";
        showToast(msg);
        sendDesktopNotification("FocusFlow", msg);
      }
      switchTimerMode("focus", !wasSkipped && settings.autoStartFocus);
    }
  }

  function tickTimer() {
    if (timer.status !== "running" || !timer.endTimestampMs) return;

    const now = Date.now();
    if (timer.mode === "focus") {
      flushRunningFocusTime(now);
    }

    const remaining = Math.ceil((timer.endTimestampMs - now) / 1000);
    if (remaining <= 0) {
      timer.remainingSec = 0;
      completeCurrentSession(false);
      return;
    }

    timer.remainingSec = remaining;
    persistAll();
    renderTimer();
    renderTasks();
    renderProductivityStats();
  }

  function recoverTimerOnLoad() {
    const saved = loadJSON(STORAGE_KEYS.TIMER, null);
    if (!saved) return;

    timer = { ...timer, ...saved };

    if (timer.selectedTaskId && !tasks.some((t) => t.id === timer.selectedTaskId)) {
      timer.selectedTaskId = null;
    }

    if (timer.status === "running" && timer.endTimestampMs) {
      const now = Date.now();
      if (timer.mode === "focus") {
        flushRunningFocusTime(now);
      }
      const remaining = Math.ceil((timer.endTimestampMs - now) / 1000);
      if (remaining <= 0) {
        timer.remainingSec = 0;
        completeCurrentSession(false);
      } else {
        timer.remainingSec = remaining;
      }
    }
  }

  /* ========================================================================
     5. TASK CRUD & SELECTION
     ======================================================================== */
  function openTaskFormForCreate() {
    dom.taskForm.classList.remove("collapsed");
    dom.taskFormModeLabel.textContent = "Create Task";
    dom.saveTaskBtn.textContent = "Add Task";
    dom.editingTaskId.value = "";
    dom.cancelEditBtn.hidden = true;
    dom.formValidationMsg.hidden = true;
    dom.taskForm.reset();
    dom.estHours.value = "1";
    dom.estMinutes.value = "0";
    dom.taskPriority.value = "Medium";
    dom.taskTitle.focus();
  }

  function openTaskFormForEdit(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    dom.taskForm.classList.remove("collapsed");
    dom.taskFormModeLabel.textContent = "Edit Task";
    dom.saveTaskBtn.textContent = "Update Task";
    dom.editingTaskId.value = task.id;
    dom.cancelEditBtn.hidden = false;
    dom.formValidationMsg.hidden = true;

    dom.taskTitle.value = task.title;
    dom.taskDesc.value = task.description || "";
    const totalMins = Math.round((task.estimatedSeconds || 0) / 60);
    dom.estHours.value = String(Math.floor(totalMins / 60));
    dom.estMinutes.value = String(totalMins % 60);
    dom.taskPriority.value = task.priority || "Medium";
    dom.taskCategory.value = task.category || "";
    dom.taskDueDate.value = task.dueDate || "";
    dom.taskTitle.scrollIntoView({ behavior: "smooth", block: "nearest" });
    dom.taskTitle.focus();
  }

  function handleTaskFormSubmit(e) {
    e.preventDefault();
    const title = dom.taskTitle.value.trim();
    const hours = Math.max(0, parseInt(dom.estHours.value, 10) || 0);
    const minutes = Math.max(0, Math.min(59, parseInt(dom.estMinutes.value, 10) || 0));
    const estimatedSeconds = hours * 3600 + minutes * 60;

    if (!title) {
      dom.formValidationMsg.textContent = "Please enter a task title.";
      dom.formValidationMsg.hidden = false;
      dom.taskTitle.focus();
      return;
    }

    if (estimatedSeconds <= 0) {
      dom.formValidationMsg.textContent = "Estimated time must be at least 1 minute.";
      dom.formValidationMsg.hidden = false;
      dom.estMinutes.focus();
      return;
    }

    dom.formValidationMsg.hidden = true;
    const editId = dom.editingTaskId.value;

    if (editId) {
      const existing = tasks.find((t) => t.id === editId);
      if (existing) {
        existing.title = title;
        existing.description = dom.taskDesc.value.trim();
        existing.estimatedSeconds = estimatedSeconds;
        existing.priority = dom.taskPriority.value;
        existing.category = dom.taskCategory.value.trim();
        existing.dueDate = dom.taskDueDate.value;
      }
      showToast("Task updated.");
    } else {
      const newTask = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        description: dom.taskDesc.value.trim(),
        estimatedSeconds,
        actualSeconds: 0,
        completedPomodoros: 0,
        priority: dom.taskPriority.value,
        category: dom.taskCategory.value.trim(),
        dueDate: dom.taskDueDate.value,
        completed: false,
        completedAt: null,
        createdAt: Date.now()
      };
      tasks.unshift(newTask);
      if (!timer.selectedTaskId) {
        timer.selectedTaskId = newTask.id;
      }
      showToast(`Added "${title}".`);
    }

    openTaskFormForCreate();
    persistAll();
    renderAll();
  }

  function selectTaskForFocus(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.completed) return;

    if (timer.status === "running" && timer.mode === "focus") {
      flushRunningFocusTime(Date.now());
    }

    timer.selectedTaskId = taskId;
    persistAll();
    renderAll();
  }

  function toggleTaskCompletion(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    if (timer.status === "running" && timer.mode === "focus" && timer.selectedTaskId === taskId) {
      flushRunningFocusTime(Date.now());
    }

    task.completed = !task.completed;
    const today = getTodayStats();

    if (task.completed) {
      task.completedAt = getTodayKey();
      if (!today.completedTaskIds.includes(task.id)) {
        today.completedTaskIds.push(task.id);
      }
      if (timer.selectedTaskId === task.id) {
        const nextPending = tasks.find((t) => !t.completed && t.id !== task.id);
        timer.selectedTaskId = nextPending ? nextPending.id : null;
      }
    } else {
      task.completedAt = null;
      today.completedTaskIds = today.completedTaskIds.filter((id) => id !== task.id);
      if (!timer.selectedTaskId) {
        timer.selectedTaskId = task.id;
      }
    }

    persistAll();
    renderAll();
  }

  function requestDeleteTask(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    pendingDeleteTaskId = taskId;
    dom.deleteModalMessage.textContent = `Delete "${task.title}"? This will remove the task from your list.`;
    dom.deleteModal.hidden = false;
  }

  function confirmDeleteTask() {
    if (!pendingDeleteTaskId) return;
    tasks = tasks.filter((t) => t.id !== pendingDeleteTaskId);
    if (timer.selectedTaskId === pendingDeleteTaskId) {
      const nextPending = tasks.find((t) => !t.completed);
      timer.selectedTaskId = nextPending ? nextPending.id : null;
    }
    pendingDeleteTaskId = null;
    dom.deleteModal.hidden = true;
    persistAll();
    renderAll();
  }

  /* ========================================================================
     6. RENDERING FUNCTIONS
     ======================================================================== */
  function getSortedFilteredTasks() {
    const priorityRank = { High: 1, Medium: 2, Low: 3 };

    const filtered = tasks.filter((t) => {
      if (filterMode === "pending") return !t.completed;
      if (filterMode === "completed") return t.completed;
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortMode === "priority") {
        const diff = (priorityRank[a.priority] || 9) - (priorityRank[b.priority] || 9);
        if (diff !== 0) return diff;
      } else if (sortMode === "dueDate") {
        const da = a.dueDate || "9999-12-31";
        const db = b.dueDate || "9999-12-31";
        if (da !== db) return da.localeCompare(db);
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function renderTasks() {
    const list = getSortedFilteredTasks();

    if (list.length === 0) {
      const emptyMsg =
        tasks.length === 0
          ? "No tasks yet. Create your first task above to allocate time and start focusing."
          : `No ${filterMode} tasks match the current filter.`;
      dom.taskListContainer.innerHTML = `<div class="empty-tasks-box">${escapeHtml(emptyMsg)}</div>`;
      return;
    }

    dom.taskListContainer.innerHTML = list
      .map((task) => {
        const est = task.estimatedSeconds || 0;
        const actual = task.actualSeconds || 0;
        const remaining = Math.max(0, est - actual);
        const pct = est > 0 ? Math.min(100, Math.round((actual / est) * 100)) : 0;
        const isSelected = timer.selectedTaskId === task.id && !task.completed;

        return `
          <article
            class="task-item ${isSelected ? "selected-task" : ""} ${task.completed ? "completed-task" : ""}"
            role="listitem"
            data-task-id="${escapeHtml(task.id)}"
          >
            <div class="task-item-top">
              <input
                type="checkbox"
                class="task-checkbox"
                data-action="toggle-complete"
                data-id="${escapeHtml(task.id)}"
                aria-label="Mark ${escapeHtml(task.title)} as ${task.completed ? "pending" : "completed"}"
                ${task.completed ? "checked" : ""}
              />
              <div class="task-main-info">
                <div class="task-title-row">
                  <span class="task-title-text">${escapeHtml(task.title)}</span>
                  <span class="badge-pill prio-${escapeHtml(task.priority)}">${escapeHtml(task.priority)}</span>
                  ${task.category ? `<span class="badge-pill cat-badge">${escapeHtml(task.category)}</span>` : ""}
                  ${task.completed ? `<span class="badge-pill status-badge-done">Completed</span>` : ""}
                </div>
                ${task.description ? `<p class="task-desc-text">${escapeHtml(task.description)}</p>` : ""}

                <div class="task-time-stats">
                  <span>Est: <strong>${formatDurationHuman(est)}</strong></span>
                  <span>Actual: <strong>${formatDurationHuman(actual)}</strong></span>
                  <span>Remaining: <strong>${formatDurationHuman(remaining)}</strong></span>
                  <span>Sessions: <strong>${task.completedPomodoros || 0}</strong></span>
                  ${task.dueDate ? `<span>Due: <strong>${escapeHtml(task.dueDate)}</strong></span>` : ""}
                </div>

                <div class="task-mini-bar" title="${pct}% of estimated time used">
                  <div class="task-mini-bar-fill" style="width: ${pct}%"></div>
                </div>
              </div>
            </div>

            <div class="task-actions-bar">
              <div>
                ${
                  task.completed
                    ? `<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-complete" data-id="${escapeHtml(task.id)}">Reopen Task</button>`
                    : `<button type="button" class="btn ${isSelected ? "btn-primary" : "btn-secondary"} btn-sm" data-action="select-focus" data-id="${escapeHtml(task.id)}">
                        ${isSelected ? "Selected for Focus" : "Focus on Task"}
                      </button>`
                }
              </div>
              <div class="task-crud-btns">
                <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(task.id)}">Edit</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="delete" data-id="${escapeHtml(task.id)}">Delete</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderTimer() {
    dom.timerPanel.dataset.sessionMode = timer.mode;

    dom.modeTabs.forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.mode === timer.mode);
    });

    const modeLabels = {
      focus: "FOCUS SESSION",
      shortBreak: "SHORT BREAK",
      longBreak: "LONG BREAK"
    };
    dom.sessionTypeBadge.textContent = modeLabels[timer.mode] || "FOCUS SESSION";

    const formatted = formatMMSS(timer.remainingSec);
    dom.timerDisplay.textContent = formatted;
    document.title = `${formatted} — FocusFlow`;

    const ratio =
      timer.totalDurationSec > 0
        ? Math.max(0, Math.min(1, timer.remainingSec / timer.totalDurationSec))
        : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    dom.timerProgressRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    dom.timerProgressRing.style.strokeDashoffset = String(offset);

    const activeTask = timer.selectedTaskId
      ? tasks.find((t) => t.id === timer.selectedTaskId && !t.completed)
      : null;

    if (activeTask) {
      const rem = Math.max(0, (activeTask.estimatedSeconds || 0) - (activeTask.actualSeconds || 0));
      dom.activeTaskName.textContent = activeTask.title;
      dom.activeTaskTimeMeta.textContent = `Actual: ${formatDurationHuman(activeTask.actualSeconds || 0)} • Remaining: ${formatDurationHuman(rem)} • ${activeTask.completedPomodoros || 0} sessions`;
    } else {
      dom.activeTaskName.textContent =
        "No pending task selected — select a task to log task focus time";
      dom.activeTaskTimeMeta.textContent = "";
    }

    if (timer.status === "running") {
      dom.startResumeBtn.textContent = "Running";
      dom.startResumeBtn.disabled = true;
      dom.pauseBtn.disabled = false;
    } else if (timer.status === "paused") {
      dom.startResumeBtn.textContent = "Resume";
      dom.startResumeBtn.disabled = false;
      dom.pauseBtn.disabled = true;
    } else {
      dom.startResumeBtn.textContent = "Start";
      dom.startResumeBtn.disabled = false;
      dom.pauseBtn.disabled = true;
    }

    const today = getTodayStats();
    const targetCycles = settings.sessionsBeforeLongBreak;
    const currentCycleNumber = Math.min(targetCycles, timer.cycleFocusCount + 1);
    dom.sessionCycleIndicator.textContent = `Cycle ${currentCycleNumber} of ${targetCycles} • ${today.completedSessions} Completed Today`;

    let dotsHtml = "";
    for (let i = 0; i < targetCycles; i++) {
      dotsHtml += `<span class="cycle-dot ${i < timer.cycleFocusCount ? "filled" : ""}"></span>`;
    }
    dom.cycleDotsContainer.innerHTML = dotsHtml;
    dom.cycleHelperLabel.textContent = `${timer.cycleFocusCount} / ${targetCycles} focus sessions toward Long Break`;
  }

  function renderProductivityStats() {
    const today = getTodayStats();
    const totalTasks = tasks.length;
    const completedTasksCount = tasks.filter((t) => t.completed).length;
    const pendingTasks = tasks.filter((t) => !t.completed);

    const totalPlannedSeconds = tasks.reduce((sum, t) => sum + (t.estimatedSeconds || 0), 0);
    const totalTaskActualSeconds = tasks.reduce((sum, t) => sum + (t.actualSeconds || 0), 0);
    const remainingEstimatedSeconds = pendingTasks.reduce(
      (sum, t) => sum + Math.max(0, (t.estimatedSeconds || 0) - (t.actualSeconds || 0)),
      0
    );

    const taskPct = totalTasks > 0 ? Math.round((completedTasksCount / totalTasks) * 100) : 0;
    const goalSeconds = Math.max(1800, Math.round(settings.dailyGoalHours * 3600));
    const goalPct = Math.min(100, Math.round((today.focusSeconds / goalSeconds) * 100));
    const plannedComparePct =
      totalPlannedSeconds > 0
        ? Math.min(100, Math.round((totalTaskActualSeconds / totalPlannedSeconds) * 100))
        : 0;

    dom.headerGoalText.textContent = `${formatDurationCompact(today.focusSeconds)} / ${formatDurationCompact(goalSeconds)} (${goalPct}%)`;
    dom.headerGoalBar.style.width = `${goalPct}%`;

    dom.dailySummaryText.textContent = `Today you focused for ${formatDurationHuman(today.focusSeconds)} and completed ${completedTasksCount} out of ${totalTasks} tasks.`;

    dom.statCompletedTasks.textContent = `${completedTasksCount} / ${totalTasks}`;
    dom.statActualFocus.textContent = formatDurationHuman(today.focusSeconds);
    dom.statCompletedSessions.textContent = String(today.completedSessions);
    dom.statRemainingTime.textContent = formatDurationHuman(remainingEstimatedSeconds);

    dom.statTaskPct.textContent = `${taskPct}%`;
    dom.statTaskBar.style.width = `${taskPct}%`;

    dom.statTimeCompareText.textContent = `${formatDurationCompact(totalTaskActualSeconds)} / ${formatDurationCompact(totalPlannedSeconds)}`;
    dom.statTimeBar.style.width = `${plannedComparePct}%`;

    if (tasks.length === 0) {
      dom.taskBreakdownList.innerHTML = `<div class="empty-tasks-box">No tasks added yet.</div>`;
      return;
    }

    dom.taskBreakdownList.innerHTML = tasks
      .map((t) => {
        const est = t.estimatedSeconds || 0;
        const act = t.actualSeconds || 0;
        const rem = Math.max(0, est - act);
        return `
          <div class="breakdown-row">
            <div class="breakdown-row-top">
              <span>${escapeHtml(t.title)}</span>
              <span>${t.completed ? "Done" : formatDurationCompact(rem) + " left"}</span>
            </div>
            <div class="breakdown-row-sub">
              <span>Est: ${formatDurationCompact(est)}</span>
              <span>Actual: ${formatDurationCompact(act)}</span>
              <span>${t.completedPomodoros || 0} Pomodoros</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderTasks();
    renderTimer();
    renderProductivityStats();
  }

  /* ========================================================================
     7. SETTINGS MODAL, CSV EXPORT & DAILY RESET
     ======================================================================== */
  function openSettingsModal() {
    dom.setFocusMin.value = String(settings.focusMinutes);
    dom.setShortBreakMin.value = String(settings.shortBreakMinutes);
    dom.setLongBreakMin.value = String(settings.longBreakMinutes);
    dom.setSessionsBeforeLong.value = String(settings.sessionsBeforeLongBreak);
    dom.setDailyGoalHours.value = String(settings.dailyGoalHours);
    dom.setAutoStartBreaks.checked = Boolean(settings.autoStartBreaks);
    dom.setAutoStartFocus.checked = Boolean(settings.autoStartFocus);
    dom.setSoundEnabled.checked = Boolean(settings.soundEnabled);
    dom.setBrowserNotify.checked = Boolean(settings.browserNotifications);
    dom.settingsModal.hidden = false;
  }

  function handleSaveSettings(e) {
    e.preventDefault();
    const newFocus = Math.max(1, Math.min(180, parseInt(dom.setFocusMin.value, 10) || 25));
    const newShort = Math.max(1, Math.min(60, parseInt(dom.setShortBreakMin.value, 10) || 5));
    const newLong = Math.max(1, Math.min(90, parseInt(dom.setLongBreakMin.value, 10) || 15));
    const newCycles = Math.max(1, Math.min(12, parseInt(dom.setSessionsBeforeLong.value, 10) || 4));
    const newGoal = Math.max(0.5, Math.min(16, parseFloat(dom.setDailyGoalHours.value) || 6));

    settings = {
      focusMinutes: newFocus,
      shortBreakMinutes: newShort,
      longBreakMinutes: newLong,
      sessionsBeforeLongBreak: newCycles,
      dailyGoalHours: newGoal,
      autoStartBreaks: dom.setAutoStartBreaks.checked,
      autoStartFocus: dom.setAutoStartFocus.checked,
      soundEnabled: dom.setSoundEnabled.checked,
      browserNotifications: dom.setBrowserNotify.checked
    };

    if (settings.browserNotifications && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    if (timer.status === "idle") {
      const updatedDuration = getModeDurationSeconds(timer.mode);
      timer.totalDurationSec = updatedDuration;
      timer.remainingSec = updatedDuration;
    }

    dom.settingsModal.hidden = true;
    persistAll();
    renderAll();
    showToast("Timer and productivity settings saved.");
  }

  function exportDailyCSV() {
    const todayKey = getTodayKey();
    const today = getTodayStats();
    const rows = [
      ["Date", "Task Title", "Category", "Priority", "Status", "Estimated Minutes", "Actual Minutes", "Remaining Minutes", "Completed Pomodoros"]
    ];

    tasks.forEach((t) => {
      const estM = Math.round((t.estimatedSeconds || 0) / 60);
      const actM = Math.round((t.actualSeconds || 0) / 60);
      const remM = Math.max(0, estM - actM);
      rows.push([
        todayKey,
        `"${String(t.title).replace(/"/g, '""')}"`,
        `"${String(t.category || "").replace(/"/g, '""')}"`,
        t.priority,
        t.completed ? "Completed" : "Pending",
        estM,
        actM,
        remM,
        t.completedPomodoros || 0
      ]);
    });

    rows.push([]);
    rows.push(["Summary Date", todayKey]);
    rows.push(["Total Focus Minutes Today", Math.round(today.focusSeconds / 60)]);
    rows.push(["Completed Pomodoro Sessions Today", today.completedSessions]);

    const csvContent = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `FocusFlow_Report_${todayKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function resetTodayStatistics() {
    const key = getTodayKey();
    statsHistory[key] = {
      focusSeconds: 0,
      completedSessions: 0,
      completedTaskIds: []
    };
    timer.cycleFocusCount = 0;
    persistAll();
    renderAll();
    showToast("Today's daily statistics have been reset.");
  }

  /* ========================================================================
     8. EVENT LISTENERS & INITIALIZATION
     ======================================================================== */
  dom.themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  dom.toggleTaskFormBtn.addEventListener("click", () => {
    const isCollapsed = dom.taskForm.classList.toggle("collapsed");
    if (!isCollapsed && !dom.editingTaskId.value) {
      dom.taskTitle.focus();
    }
  });

  dom.cancelEditBtn.addEventListener("click", openTaskFormForCreate);
  dom.taskForm.addEventListener("submit", handleTaskFormSubmit);

  dom.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      filterMode = btn.dataset.filter;
      dom.filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      renderTasks();
    });
  });

  dom.taskSortSelect.addEventListener("change", () => {
    sortMode = dom.taskSortSelect.value;
    renderTasks();
  });

  dom.taskListContainer.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;
    const action = actionBtn.dataset.action;
    const id = actionBtn.dataset.id;

    if (action === "toggle-complete") toggleTaskCompletion(id);
    else if (action === "select-focus") selectTaskForFocus(id);
    else if (action === "edit") openTaskFormForEdit(id);
    else if (action === "delete") requestDeleteTask(id);
  });

  dom.startResumeBtn.addEventListener("click", startOrResumeTimer);
  dom.pauseBtn.addEventListener("click", pauseTimer);
  dom.resetBtn.addEventListener("click", resetTimer);
  dom.skipBtn.addEventListener("click", () => completeCurrentSession(true));

  dom.modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.mode === timer.mode) return;
      switchTimerMode(tab.dataset.mode, false);
    });
  });

  dom.openSettingsBtn.addEventListener("click", openSettingsModal);
  dom.closeSettingsBtn.addEventListener("click", () => {
    dom.settingsModal.hidden = true;
  });
  dom.settingsForm.addEventListener("submit", handleSaveSettings);
  dom.restoreDefaultSettingsBtn.addEventListener("click", () => {
    dom.setFocusMin.value = "25";
    dom.setShortBreakMin.value = "5";
    dom.setLongBreakMin.value = "15";
    dom.setSessionsBeforeLong.value = "4";
    dom.setDailyGoalHours.value = "6";
    dom.setAutoStartBreaks.checked = false;
    dom.setAutoStartFocus.checked = false;
    dom.setSoundEnabled.checked = true;
    dom.setBrowserNotify.checked = false;
  });

  dom.cancelDeleteBtn.addEventListener("click", () => {
    pendingDeleteTaskId = null;
    dom.deleteModal.hidden = true;
  });
  dom.confirmDeleteBtn.addEventListener("click", confirmDeleteTask);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      dom.settingsModal.hidden = true;
      dom.deleteModal.hidden = true;
      pendingDeleteTaskId = null;
    }
  });

  [dom.settingsModal, dom.deleteModal].forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        backdrop.hidden = true;
        pendingDeleteTaskId = null;
      }
    });
  });

  dom.exportCsvBtn.addEventListener("click", exportDailyCSV);
  dom.resetDailyStatsBtn.addEventListener("click", resetTodayStatistics);

  window.addEventListener("resize", updateLiveHeaderClock);

  window.addEventListener("beforeunload", () => {
    if (timer.status === "running" && timer.mode === "focus") {
      flushRunningFocusTime(Date.now());
    }
    persistAll();
  });

  applyTheme(loadJSON(STORAGE_KEYS.THEME, "light"));
  recoverTimerOnLoad();
  updateLiveHeaderClock();
  renderAll();

  setInterval(updateLiveHeaderClock, 1000);
  setInterval(tickTimer, 250);
})();