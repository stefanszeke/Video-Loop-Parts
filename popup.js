(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const PANEL_VISIBILITY_KEY = "ytLoopPartsPanelVisibleV1";

  const status = document.getElementById("status");
  const panelToggle = document.getElementById("panelToggle");

  init();

  async function init() {
    const visible = await loadSavedVisibility();
    panelToggle.checked = visible;

    await refreshStatus();

    panelToggle.addEventListener("change", async () => {
      const nextVisible = panelToggle.checked;
      await api.storage.local.set({ [PANEL_VISIBILITY_KEY]: nextVisible });
      await sendVisibilityToCurrentTab(nextVisible);
      await refreshStatus(nextVisible ? "Panel shown" : "Panel hidden");
    });
  }

  async function loadSavedVisibility() {
    const data = await api.storage.local.get(PANEL_VISIBILITY_KEY);
    return data[PANEL_VISIBILITY_KEY] !== false;
  }

  async function refreshStatus(forcedMessage) {
    if (forcedMessage) {
      status.textContent = forcedMessage;
      return;
    }

    const tab = await getActiveTab();

    if (!tab?.url || !tab.url.includes("youtube.com")) {
      status.textContent = "Open a supported video tab to use the panel.";
      return;
    }

    try {
      const response = await api.tabs.sendMessage(tab.id, { type: "YTLP_GET_STATE" });
      if (response?.videoId) {
        status.textContent = `Current video: ${response.videoId}`;
        panelToggle.checked = response.panelVisible !== false;
      } else {
        status.textContent = "Open a video page to use loops.";
      }
    } catch {
      status.textContent = "Refresh the video tab if the panel does not respond.";
    }
  }

  async function sendVisibilityToCurrentTab(visible) {
    const tab = await getActiveTab();

    if (!tab?.id || !tab?.url?.includes("youtube.com")) {
      return;
    }

    try {
      await api.tabs.sendMessage(tab.id, {
        type: "YTLP_SET_PANEL_VISIBLE",
        visible
      });
    } catch {
      // The saved setting still applies when a supported video tab is opened/refreshed.
    }
  }

  async function getActiveTab() {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return tabs[0];
  }
})();
