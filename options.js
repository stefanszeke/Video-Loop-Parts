(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const ENABLED_VIDEOS_KEY = "ytLoopPartsEnabledVideosV1";

  const summary = document.getElementById("summary");
  const filterInput = document.getElementById("filterInput");
  const videoRows = document.getElementById("videoRows");
  const deleteAll = document.getElementById("deleteAll");

  let enabledVideos = {};
  let entries = [];

  init();

  async function init() {
    await loadEnabledVideos();
    render();

    filterInput.addEventListener("input", render);
    deleteAll.addEventListener("click", deleteAllEnabledVideos);

    if (api.storage?.onChanged) {
      api.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local" || !changes[ENABLED_VIDEOS_KEY]) return;
        enabledVideos = changes[ENABLED_VIDEOS_KEY].newValue || {};
        entries = normalizeEnabledVideos(enabledVideos);
        render();
      });
    }
  }

  async function loadEnabledVideos() {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    enabledVideos = data[ENABLED_VIDEOS_KEY] || {};
    entries = normalizeEnabledVideos(enabledVideos);
  }

  function normalizeEnabledVideos(raw) {
    return Object.entries(raw)
      .filter(([, value]) => Boolean(value))
      .map(([videoId, value]) => {
        const meta = typeof value === "object" && value ? value : {};
        return {
          videoId,
          title: meta.title || videoId,
          url: meta.url || getCanonicalVideoUrl(videoId),
          enabledAt: meta.enabledAt || "",
        };
      })
      .sort((a, b) => String(b.enabledAt).localeCompare(String(a.enabledAt)));
  }

  function render() {
    const filter = filterInput.value.trim().toLowerCase();
    const visibleEntries = entries.filter((entry) => {
      const haystack = `${entry.videoId} ${entry.title} ${entry.url}`.toLowerCase();
      return haystack.includes(filter);
    });

    summary.textContent = entries.length === 1
      ? "1 enabled video"
      : `${entries.length} enabled videos`;

    deleteAll.disabled = entries.length === 0;
    videoRows.replaceChildren();

    if (entries.length === 0) {
      renderEmpty("No enabled videos yet.");
      return;
    }

    if (visibleEntries.length === 0) {
      renderEmpty("No videos match the filter.");
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const entry of visibleEntries) {
      const row = document.createElement("tr");

      const videoCell = document.createElement("td");
      const title = document.createElement("div");
      title.className = "video-title";
      title.textContent = entry.title;

      const meta = document.createElement("div");
      meta.className = "video-meta";
      meta.textContent = `ID: ${entry.videoId}`;

      videoCell.append(title, meta);

      const enabledCell = document.createElement("td");
      enabledCell.textContent = formatDate(entry.enabledAt);

      const actionsCell = document.createElement("td");
      const actions = document.createElement("div");
      actions.className = "actions";

      const openLink = document.createElement("a");
      openLink.href = entry.url;
      openLink.target = "_blank";
      openLink.rel = "noreferrer";
      openLink.textContent = "Open";

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "danger";
      deleteButton.textContent = "Delete";
      deleteButton.addEventListener("click", () => deleteEnabledVideo(entry.videoId));

      actions.append(openLink, deleteButton);
      actionsCell.append(actions);

      row.append(videoCell, enabledCell, actionsCell);
      fragment.append(row);
    }

    videoRows.append(fragment);
  }

  function renderEmpty(message) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.className = "empty";
    cell.textContent = message;
    row.append(cell);
    videoRows.append(row);
  }

  async function deleteEnabledVideo(videoId) {
    delete enabledVideos[videoId];
    await api.storage.local.set({ [ENABLED_VIDEOS_KEY]: enabledVideos });
    entries = normalizeEnabledVideos(enabledVideos);
    render();
  }

  async function deleteAllEnabledVideos() {
    if (!entries.length) return;

    const confirmed = confirm(
      "Disable the panel for all enabled videos? Saved loops will not be deleted.",
    );

    if (!confirmed) return;

    enabledVideos = {};
    await api.storage.local.set({ [ENABLED_VIDEOS_KEY]: enabledVideos });
    entries = [];
    render();
  }

  function getCanonicalVideoUrl(videoId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  }

  function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString();
  }
})();
