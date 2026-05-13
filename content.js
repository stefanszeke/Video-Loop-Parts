(() => {
  const api = globalThis.browser ?? globalThis.chrome;

  const STORAGE_KEY = "ytLoopPartsLoopsV1";
  const SPEED_KEY = "ytLoopPartsGlobalSpeedV1";
  const ENABLED_VIDEOS_KEY = "ytLoopPartsEnabledVideosV1";
  const PANEL_POSITION_KEY = "ytLoopPartsPanelPositionV1";
  const PANEL_ID = "ytlp-panel";
  const MAX_LOOP_RESTART_LEAD_SECONDS = 0.06;

  let currentVideoId = null;
  let loops = [];
  let enabledVideos = {};
  let activeLoopId = null;
  let editingLoopId = null;
  let currentVideo = null;
  let dragState = null;

  let els = {};
  let lastUrl = location.href;
  let lastLoopJumpAt = 0;

  init();

  function init() {
    ensurePanel();
    setupPopupMessages();
    setupStorageChangeListener();
    loadPanelPosition();

    loadEnabledVideoSettings().finally(() => {
      startUrlWatcher();
      startVideoWatcher();
      startLoopWatcher();
      refreshForCurrentPage();
    });
  }

  function ensurePanel() {
    if (document.getElementById(PANEL_ID)) return;

    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.classList.add("ytlp-hidden");

    panel.innerHTML = `
      <div class="ytlp-header">
        <div class="ytlp-brand">
          <div class="ytlp-title">Video Loop Parts</div>
          <div class="ytlp-subtitle" id="ytlp-video-status">No video detected</div>
        </div>
        <button class="ytlp-icon-button" id="ytlp-toggle" title="Collapse / expand">−</button>
      </div>

      <div class="ytlp-body" id="ytlp-body">
        <div class="ytlp-editor">
          <div class="ytlp-top-strip">
            <div class="ytlp-now">
              <span>Now</span>
              <strong id="ytlp-current-time">0:00</strong>
              <span class="ytlp-muted">/</span>
              <span id="ytlp-duration">0:00</span>
            </div>

            <div class="ytlp-speed-wrap">
              <span>Speed</span>
              <select id="ytlp-speed" class="ytlp-input">
                <option value="0.25">0.25x</option>
                <option value="0.5">0.5x</option>
                <option value="0.75">0.75x</option>
                <option value="1" selected>1x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>
            </div>
          </div>

          <input id="ytlp-name" class="ytlp-input ytlp-name-input" placeholder="Loop name, e.g. riff, phrase, chorus..." />

          <div class="ytlp-time-grid">
            <div class="ytlp-time-field">
              <div class="ytlp-field-head">
                <label class="ytlp-label">Start</label>
                <button id="ytlp-set-start" class="ytlp-mini-button">Use now</button>
              </div>
              <input id="ytlp-start" class="ytlp-input" placeholder="1:23.456" />
            </div>

            <div class="ytlp-time-field">
              <div class="ytlp-field-head">
                <label class="ytlp-label">End</label>
                <button id="ytlp-set-end" class="ytlp-mini-button">Use now</button>
              </div>
              <input id="ytlp-end" class="ytlp-input" placeholder="1:27.456" />
            </div>
          </div>

          <div class="ytlp-slider-block">
            <div class="ytlp-slider-row">
              <span>Start</span>
              <input id="ytlp-start-slider" type="range" min="0" max="100" value="0" step="0.01" />
            </div>
            <div class="ytlp-slider-row">
              <span>End</span>
              <input id="ytlp-end-slider" type="range" min="0" max="100" value="10" step="0.01" />
            </div>
          </div>

          <div class="ytlp-actions">
            <button id="ytlp-save" class="ytlp-primary">Save loop</button>
            <button id="ytlp-clear" title="Clear fields">Clear</button>
            <button id="ytlp-stop">Stop</button>
          </div>

          <div class="ytlp-hint">
            <b>A</b> start · <b>B</b> end · <b>S</b> save · <b>Esc</b> stop/cancel
          </div>
        </div>

        <div class="ytlp-loops-area">
          <div class="ytlp-section-title">Saved loops</div>
          <div id="ytlp-loops"></div>
        </div>
      </div>
    `;

    document.documentElement.appendChild(panel);

    els = {
      panel,
      header: panel.querySelector(".ytlp-header"),
      body: panel.querySelector("#ytlp-body"),
      toggle: panel.querySelector("#ytlp-toggle"),
      status: panel.querySelector("#ytlp-video-status"),
      currentTime: panel.querySelector("#ytlp-current-time"),
      duration: panel.querySelector("#ytlp-duration"),
      setStart: panel.querySelector("#ytlp-set-start"),
      setEnd: panel.querySelector("#ytlp-set-end"),
      name: panel.querySelector("#ytlp-name"),
      start: panel.querySelector("#ytlp-start"),
      end: panel.querySelector("#ytlp-end"),
      startSlider: panel.querySelector("#ytlp-start-slider"),
      endSlider: panel.querySelector("#ytlp-end-slider"),
      speed: panel.querySelector("#ytlp-speed"),
      save: panel.querySelector("#ytlp-save"),
      clear: panel.querySelector("#ytlp-clear"),
      stop: panel.querySelector("#ytlp-stop"),
      loops: panel.querySelector("#ytlp-loops"),
    };

    els.toggle.addEventListener("click", togglePanel);
    els.setStart.addEventListener("click", setStartFromVideo);
    els.setEnd.addEventListener("click", setEndFromVideo);
    els.save.addEventListener("click", saveLoopFromEditor);
    els.clear.addEventListener("click", clearEditor);
    els.stop.addEventListener("click", stopLoop);

    setupPanelDragging();
    window.addEventListener("resize", clampPanelToViewport);

    els.startSlider.addEventListener("input", () => {
      els.start.value = formatTime(Number(els.startSlider.value));
    });

    els.endSlider.addEventListener("input", () => {
      els.end.value = formatTime(Number(els.endSlider.value));
    });

    els.speed.addEventListener("change", () => {
      applySelectedSpeed();
      saveGlobalSpeed();
    });

    loadGlobalSpeed();

    els.loops.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;

      const id = button.dataset.id;
      const action = button.dataset.action;

      if (action === "play") playLoop(id);
      if (action === "jump") jumpToLoopStart(id);
      if (action === "copy") duplicateLoop(id);
      if (action === "edit") editLoop(id);
      if (action === "delete") deleteLoop(id);
    });

    document.addEventListener("keydown", (event) => {
      if (!isPanelVisible()) return;

      const target = event.target;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      if (isTyping) return;

      if (event.key.toLowerCase() === "a") {
        event.preventDefault();
        setStartFromVideo();
      }

      if (event.key.toLowerCase() === "b") {
        event.preventDefault();
        setEndFromVideo();
      }

      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveLoopFromEditor();
      }

      if (event.key === "Escape") {
        if (editingLoopId) {
          clearEditor();
        } else {
          stopLoop();
        }
      }
    });
  }

  function togglePanel() {
    const collapsed = els.panel.classList.toggle("ytlp-collapsed");
    els.toggle.textContent = collapsed ? "+" : "−";
  }

  function setupPopupMessages() {
    if (!api.runtime?.onMessage) return;

    api.runtime.onMessage.addListener((message) => {
      if (!message || typeof message !== "object") return undefined;

      if (message.type === "YTLP_GET_STATE") {
        return Promise.resolve(getPopupState());
      }

      if (message.type === "YTLP_SET_VIDEO_ENABLED") {
        const enabled = Boolean(message.enabled);
        return setCurrentVideoEnabled(enabled, message.videoMeta).then(getPopupState);
      }

      if (message.type === "YTLP_RESET_PANEL_POSITION") {
        return resetPanelPosition().then(getPopupState);
      }

      // Backward compatibility for older popup builds.
      if (message.type === "YTLP_SET_PANEL_VISIBLE") {
        const enabled = Boolean(message.visible);
        return setCurrentVideoEnabled(enabled).then(getPopupState);
      }

      return undefined;
    });
  }


  function setupStorageChangeListener() {
    if (!api.storage?.onChanged) return;

    api.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;

      if (changes[ENABLED_VIDEOS_KEY]) {
        enabledVideos = changes[ENABLED_VIDEOS_KEY].newValue || {};
        applyCurrentVideoVisibility();
      }
    });
  }

  function getPopupState() {
    const videoEnabled = isVideoEnabled(currentVideoId);

    return {
      ok: true,
      panelVisible: isPanelVisible(),
      videoEnabled,
      videoId: currentVideoId,
      title: getCurrentVideoTitle(),
      url: location.href,
    };
  }

  function isPanelVisible() {
    return !els.panel.classList.contains("ytlp-hidden");
  }

  function setPanelVisible(visible) {
    els.panel.classList.toggle("ytlp-hidden", !visible);

    if (visible) {
      requestAnimationFrame(clampPanelToViewport);
    }
  }

  async function loadEnabledVideoSettings() {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    enabledVideos = data[ENABLED_VIDEOS_KEY] || {};
  }

  function isVideoEnabled(videoId) {
    return Boolean(videoId && enabledVideos[videoId]);
  }

  async function setCurrentVideoEnabled(enabled, videoMeta = {}) {
    if (!currentVideoId) return;

    if (enabled) {
      enabledVideos[currentVideoId] = {
        enabledAt: getExistingEnabledAt(currentVideoId) || new Date().toISOString(),
        title: videoMeta.title || getCurrentVideoTitle(),
        url: videoMeta.url || getCanonicalVideoUrl(currentVideoId),
      };
    } else {
      delete enabledVideos[currentVideoId];
      stopLoop();
    }

    await api.storage.local.set({ [ENABLED_VIDEOS_KEY]: enabledVideos });
    applyCurrentVideoVisibility();
  }

  function getExistingEnabledAt(videoId) {
    const value = enabledVideos[videoId];
    return typeof value === "object" && value ? value.enabledAt : null;
  }

  function getCurrentVideoTitle() {
    const rawTitle = document.querySelector("h1.ytd-watch-metadata")?.textContent ||
      document.querySelector("h1.title")?.textContent ||
      document.title ||
      currentVideoId ||
      "YouTube video";

    return String(rawTitle).replace(/ - YouTube$/, "").trim();
  }

  function getCanonicalVideoUrl(videoId) {
    if (!videoId) return location.href;
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  }

  function applyCurrentVideoVisibility() {
    setPanelVisible(isVideoEnabled(currentVideoId));
  }

  async function resetPanelPosition() {
    await api.storage.local.remove(PANEL_POSITION_KEY);
    els.panel.style.removeProperty("left");
    els.panel.style.removeProperty("top");
    els.panel.style.removeProperty("right");
    els.panel.style.removeProperty("bottom");
    showStatus("Panel position reset");
  }

  async function loadPanelPosition() {
    const data = await api.storage.local.get(PANEL_POSITION_KEY);
    const position = data[PANEL_POSITION_KEY];

    if (!isValidPanelPosition(position)) return;

    els.panel.style.left = `${position.left}px`;
    els.panel.style.top = `${position.top}px`;
    els.panel.style.right = "auto";
    els.panel.style.bottom = "auto";
  }

  async function savePanelPosition(left, top) {
    await api.storage.local.set({
      [PANEL_POSITION_KEY]: {
        left: Math.round(left),
        top: Math.round(top),
      },
    });
  }

  function isValidPanelPosition(position) {
    return (
      position &&
      Number.isFinite(position.left) &&
      Number.isFinite(position.top)
    );
  }

  function setupPanelDragging() {
    els.header.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;

      const interactiveElement = event.target.closest(
        "button, input, select, textarea, a",
      );

      if (interactiveElement) return;

      const rect = els.panel.getBoundingClientRect();

      dragState = {
        pointerId: event.pointerId,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
      };

      els.panel.classList.add("ytlp-dragging");
      els.panel.style.left = `${rect.left}px`;
      els.panel.style.top = `${rect.top}px`;
      els.panel.style.right = "auto";
      els.panel.style.bottom = "auto";
      els.header.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    els.header.addEventListener("pointermove", (event) => {
      if (!dragState || dragState.pointerId !== event.pointerId) return;

      movePanelTo(
        event.clientX - dragState.offsetX,
        event.clientY - dragState.offsetY,
      );
    });

    els.header.addEventListener("pointerup", finishPanelDrag);
    els.header.addEventListener("pointercancel", finishPanelDrag);
  }

  function finishPanelDrag(event) {
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    dragState = null;
    els.panel.classList.remove("ytlp-dragging");

    const rect = els.panel.getBoundingClientRect();
    savePanelPosition(rect.left, rect.top);
  }

  function movePanelTo(left, top) {
    const margin = 8;
    const rect = els.panel.getBoundingClientRect();
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
    const nextLeft = clamp(left, margin, maxLeft);
    const nextTop = clamp(top, margin, maxTop);

    els.panel.style.left = `${nextLeft}px`;
    els.panel.style.top = `${nextTop}px`;
    els.panel.style.right = "auto";
    els.panel.style.bottom = "auto";
  }

  function clampPanelToViewport() {
    if (!isPanelVisible()) return;

    const rect = els.panel.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    movePanelTo(rect.left, rect.top);
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function startUrlWatcher() {
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        refreshForCurrentPage();
      }
    }, 500);
  }

  function startVideoWatcher() {
    setInterval(() => {
      const video = getVideoElement();

      if (video && video !== currentVideo) {
        currentVideo = video;
        updateDurationControls();
      }

      if (currentVideo) {
        updateTimeLabels();
      }
    }, 250);
  }

  function startLoopWatcher() {
    const tick = () => {
      if (currentVideo && activeLoopId) {
        const loop = loops.find((item) => item.id === activeLoopId);

        if (loop) {
          const loopLength = Math.max(0, loop.end - loop.start);
          const restartLead = Math.min(
            MAX_LOOP_RESTART_LEAD_SECONDS,
            loopLength * 0.15,
          );
          const restartAt = loop.end - restartLead;
          const now = performance.now();

          if (
            loopLength > 0 &&
            currentVideo.currentTime >= restartAt &&
            now - lastLoopJumpAt > 80
          ) {
            lastLoopJumpAt = now;
            currentVideo.currentTime = loop.start;
          }
        }
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  }

  async function refreshForCurrentPage() {
    const videoId = getCurrentVideoId();
    currentVideoId = videoId;
    activeLoopId = null;
    editingLoopId = null;

    currentVideo = getVideoElement();
    applyCurrentVideoVisibility();

    if (!currentVideoId) {
      els.status.textContent = "Open a supported video";
      loops = [];
      renderLoops();
      return;
    }

    els.status.textContent = `Video: ${currentVideoId}`;
    loops = await loadLoopsForVideo(currentVideoId);

    clearEditor({ silent: true });
    updateDurationControls();
    renderLoops();
  }

  function getCurrentVideoId() {
    const url = new URL(location.href);

    if (url.pathname === "/watch") {
      return url.searchParams.get("v");
    }

    if (url.pathname.startsWith("/shorts/")) {
      return url.pathname.split("/shorts/")[1]?.split("/")[0] || null;
    }

    return null;
  }

  function getVideoElement() {
    return (
      document.querySelector("video.html5-main-video") ||
      document.querySelector("video")
    );
  }

  function updateTimeLabels() {
    els.currentTime.textContent = formatTime(currentVideo.currentTime || 0, {
      showFraction: false,
    });
    els.duration.textContent = formatTime(currentVideo.duration || 0, {
      showFraction: false,
    });
  }

  function updateDurationControls() {
    if (!currentVideo || !Number.isFinite(currentVideo.duration)) return;

    const duration = currentVideo.duration || 100;
    els.startSlider.max = duration;
    els.endSlider.max = duration;
  }

  function setStartFromVideo() {
    if (!currentVideo) return;

    const time = currentVideo.currentTime || 0;
    els.start.value = formatTime(time);
    els.startSlider.value = time;
  }

  function setEndFromVideo() {
    if (!currentVideo) return;

    const time = currentVideo.currentTime || 0;
    els.end.value = formatTime(time);
    els.endSlider.value = time;
  }

  async function saveLoopFromEditor() {
    if (!currentVideoId) {
      showStatus("Open a supported video first");
      return;
    }

    const start = parseTime(els.start.value);
    const end = parseTime(els.end.value);
    const name = els.name.value.trim() || "Untitled loop";

    if (Number.isNaN(start) || Number.isNaN(end)) {
      showStatus("Invalid start or end time");
      return;
    }

    if (end <= start) {
      showStatus("End must be after start");
      return;
    }

    const loop = {
      id: editingLoopId || crypto.randomUUID(),
      name,
      start,
      end,
    };

    if (editingLoopId) {
      loops = loops.map((existing) =>
        existing.id === editingLoopId ? loop : existing,
      );
    } else {
      loops = [...loops, loop];
    }

    const wasEditing = Boolean(editingLoopId);

    await saveLoopsForVideo(currentVideoId, loops);

    clearEditor({ silent: true });
    renderLoops();
    showStatus(wasEditing ? "Loop updated" : "Loop saved");
  }

  function playLoop(loopId) {
    if (!currentVideo) return;

    const loop = loops.find((item) => item.id === loopId);
    if (!loop) return;

    activeLoopId = loop.id;
    currentVideo.currentTime = loop.start;
    applySelectedSpeed();
    currentVideo.play();

    renderLoops();
    showStatus(`Playing: ${loop.name}`);
  }

  function jumpToLoopStart(loopId) {
    if (!currentVideo) return;

    const loop = loops.find((item) => item.id === loopId);
    if (!loop) return;

    activeLoopId = null;
    currentVideo.currentTime = loop.start;

    renderLoops();
    showStatus(`Jumped to: ${loop.name}`);
  }

  async function duplicateLoop(loopId) {
    if (!currentVideoId) return;

    const loop = loops.find((item) => item.id === loopId);
    if (!loop) return;

    const copy = {
      ...loop,
      id: crypto.randomUUID(),
      name: getCopyName(loop.name),
    };

    loops = [...loops, copy];
    await saveLoopsForVideo(currentVideoId, loops);
    renderLoops();
    showStatus(`Copied: ${loop.name}`);
  }

  function getCopyName(name) {
    const baseName = String(name || "Untitled loop").trim() || "Untitled loop";
    let candidate = `${baseName} copy`;
    let counter = 2;

    while (loops.some((loop) => loop.name === candidate)) {
      candidate = `${baseName} copy ${counter}`;
      counter += 1;
    }

    return candidate;
  }

  function editLoop(loopId) {
    const loop = loops.find((item) => item.id === loopId);
    if (!loop) return;

    editingLoopId = loop.id;
    els.name.value = loop.name;
    els.start.value = formatTime(loop.start);
    els.end.value = formatTime(loop.end);
    els.startSlider.value = loop.start;
    els.endSlider.value = loop.end;
    els.save.textContent = "Update loop";
    els.clear.textContent = "Cancel edit";
    els.clear.title = "Exit edit mode without saving changes";
    els.panel.classList.add("ytlp-editing");
    showStatus(`Editing: ${loop.name}`);
  }

  async function deleteLoop(loopId) {
    loops = loops.filter((loop) => loop.id !== loopId);

    if (activeLoopId === loopId) {
      activeLoopId = null;
    }

    await saveLoopsForVideo(currentVideoId, loops);
    renderLoops();
    showStatus("Loop deleted");
  }

  function stopLoop() {
    activeLoopId = null;

    if (currentVideo) {
      currentVideo.playbackRate = 1;
    }

    renderLoops();
    showStatus("Loop stopped");
  }

  function clearEditor(options = {}) {
    const wasEditing = Boolean(editingLoopId);
    const silent = options.silent === true;

    editingLoopId = null;
    els.name.value = "";
    els.start.value = "";
    els.end.value = "";
    els.save.textContent = "Save loop";
    els.clear.textContent = "Clear";
    els.clear.title = "Clear fields";
    els.panel.classList.remove("ytlp-editing");

    if (wasEditing && !silent) {
      showStatus("Edit cancelled");
    }
  }

  function renderLoops() {
    els.loops.replaceChildren();

    if (!currentVideoId) {
      renderEmptyLoopsMessage("No supported video detected.");
      return;
    }

    if (!loops.length) {
      renderEmptyLoopsMessage("No loops saved for this video yet.");
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const loop of loops) {
      const item = document.createElement("div");
      item.className = "ytlp-loop";

      if (loop.id === activeLoopId) {
        item.classList.add("ytlp-active");
      }

      const main = document.createElement("div");
      main.className = "ytlp-loop-main";

      const name = document.createElement("div");
      name.className = "ytlp-loop-name";
      name.textContent = loop.name;

      const meta = document.createElement("div");
      meta.className = "ytlp-loop-meta";
      meta.textContent = `${formatTime(loop.start)} → ${formatTime(loop.end)}`;

      main.append(name, meta);

      const actions = document.createElement("div");
      actions.className = "ytlp-loop-actions";

      actions.append(
        createLoopButton("play", loop.id, "▶", "Play loop"),
        createLoopButton("jump", loop.id, "Start", "Jump to start without activating loop"),
        createLoopButton("copy", loop.id, "Copy", "Duplicate loop"),
        createLoopButton("edit", loop.id, "Edit", "Edit loop"),
        createLoopButton("delete", loop.id, "×", "Delete loop"),
      );

      item.append(main, actions);
      fragment.append(item);
    }

    els.loops.append(fragment);
  }

  function renderEmptyLoopsMessage(message) {
    const empty = document.createElement("div");
    empty.className = "ytlp-empty";
    empty.textContent = message;
    els.loops.replaceChildren(empty);
  }

  function createLoopButton(action, id, label, title = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.dataset.id = id;
    button.textContent = label;
    if (title) button.title = title;
    return button;
  }

  function getSelectedSpeed() {
    return Number(els.speed.value) || 1;
  }

  function applySelectedSpeed() {
    if (!currentVideo) return;
    currentVideo.playbackRate = getSelectedSpeed();
  }

  async function loadGlobalSpeed() {
    const data = await api.storage.local.get(SPEED_KEY);
    const savedSpeed = data[SPEED_KEY];

    if (savedSpeed) {
      els.speed.value = String(savedSpeed);
    }

    applySelectedSpeed();
  }

  async function saveGlobalSpeed() {
    await api.storage.local.set({ [SPEED_KEY]: getSelectedSpeed() });
  }

  async function loadLoopsForVideo(videoId) {
    const data = await api.storage.local.get(STORAGE_KEY);
    const allLoops = data[STORAGE_KEY] || {};
    return allLoops[videoId] || [];
  }

  async function saveLoopsForVideo(videoId, videoLoops) {
    const data = await api.storage.local.get(STORAGE_KEY);
    const allLoops = data[STORAGE_KEY] || {};
    allLoops[videoId] = videoLoops;
    await api.storage.local.set({ [STORAGE_KEY]: allLoops });
  }

  function showStatus(message) {
    if (!currentVideoId) {
      els.status.textContent = message;
      return;
    }

    els.status.textContent = message;

    setTimeout(() => {
      if (currentVideoId) {
        els.status.textContent = `Video: ${currentVideoId}`;
      }
    }, 1600);
  }

  function parseTime(value) {
    const clean = String(value || "").trim();

    if (!clean) return NaN;

    if (/^\d+(\.\d+)?$/.test(clean)) {
      return Number(clean);
    }

    const parts = clean.split(":").map(Number);

    if (parts.some(Number.isNaN)) return NaN;

    if (parts.length === 2) {
      const [minutes, seconds] = parts;
      return minutes * 60 + seconds;
    }

    if (parts.length === 3) {
      const [hours, minutes, seconds] = parts;
      return hours * 3600 + minutes * 60 + seconds;
    }

    return NaN;
  }

  function formatTime(totalSeconds, options = {}) {
    const precision = options.precision ?? 3;
    const safeSeconds = Math.max(0, Number(totalSeconds) || 0);
    const wholeSeconds = Math.floor(safeSeconds);

    const hours = Math.floor(wholeSeconds / 3600);
    const minutes = Math.floor((wholeSeconds % 3600) / 60);
    const seconds = wholeSeconds % 60;

    const fraction = safeSeconds - wholeSeconds;
    const hasFraction = fraction > 0.0005;
    const showFraction = options.showFraction ?? hasFraction;

    let secondsText = pad(seconds);

    if (showFraction && precision > 0) {
      const fractionText = fraction
        .toFixed(precision)
        .slice(2)
        .replace(/0+$/, "");

      if (fractionText) {
        secondsText += `.${fractionText}`;
      }
    }

    if (hours > 0) {
      return `${hours}:${pad(minutes)}:${secondsText}`;
    }

    return `${minutes}:${secondsText}`;
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
})();
