(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const ENABLED_VIDEOS_KEY = "ytLoopPartsEnabledVideosV1";
  const PANEL_POSITION_KEY = "ytLoopPartsPanelPositionV1";

  const status = document.getElementById("status");
  const videoToggle = document.getElementById("videoToggle");
  const resetPosition = document.getElementById("resetPosition");
  const openSettings = document.getElementById("openSettings");

  init();

  async function init() {
    await refreshStatus();

    videoToggle.addEventListener("change", async () => {
      const enabled = videoToggle.checked;
      videoToggle.disabled = true;

      const result = await setCurrentVideoEnabled(enabled);

      videoToggle.disabled = !result.hasVideo;
      videoToggle.checked = result.enabled;

      if (!result.hasVideo) {
        status.textContent = "Open a YouTube video page to enable the panel.";
        return;
      }

      status.textContent = result.enabled
        ? "Panel enabled for this video"
        : "Panel disabled for this video";
    });

    resetPosition.addEventListener("click", async () => {
      resetPosition.disabled = true;
      await resetPanelPosition();
      resetPosition.disabled = false;
      status.textContent = "Panel position reset";
    });

    openSettings.addEventListener("click", () => {
      if (api.runtime?.openOptionsPage) {
        api.runtime.openOptionsPage();
        return;
      }

      window.open(api.runtime.getURL("options.html"));
    });
  }

  async function refreshStatus() {
    const tab = await getActiveTab();

    if (!isYouTubeTab(tab)) {
      videoToggle.checked = false;
      videoToggle.disabled = true;
      status.textContent = "Open a YouTube video tab to use the panel.";
      return;
    }

    try {
      const response = await api.tabs.sendMessage(tab.id, {
        type: "YTLP_GET_STATE",
      });

      if (response?.videoId) {
        videoToggle.checked = Boolean(response.videoEnabled);
        videoToggle.disabled = false;
        status.textContent = `Current video: ${response.videoId}`;
        return;
      }
    } catch {
      // Fallback below handles the case where the content script is not ready yet.
    }

    const videoId = getVideoIdFromUrl(tab.url);

    if (!videoId) {
      videoToggle.checked = false;
      videoToggle.disabled = true;
      status.textContent = "Open a YouTube video page to enable the panel.";
      return;
    }

    videoToggle.checked = await isVideoEnabled(videoId);
    videoToggle.disabled = false;
    status.textContent = `Current video: ${videoId}`;
  }

  async function setCurrentVideoEnabled(enabled) {
    const tab = await getActiveTab();
    const videoId = getVideoIdFromUrl(tab?.url);

    if (!isYouTubeTab(tab) || !videoId) {
      return { hasVideo: false, enabled: false };
    }

    const videoMeta = {
      title: cleanYouTubeTitle(tab.title) || videoId,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
    };

    try {
      const response = await api.tabs.sendMessage(tab.id, {
        type: "YTLP_SET_VIDEO_ENABLED",
        enabled,
        videoMeta,
      });

      if (response?.ok) {
        return {
          hasVideo: Boolean(response.videoId),
          enabled: Boolean(response.videoEnabled),
        };
      }
    } catch {
      // Store the setting anyway. It will apply after the tab refreshes or the content script loads.
    }

    await saveVideoEnabled(videoId, enabled, videoMeta);
    return { hasVideo: true, enabled };
  }

  async function resetPanelPosition() {
    const tab = await getActiveTab();
    await api.storage.local.remove(PANEL_POSITION_KEY);

    if (!isYouTubeTab(tab)) return;

    try {
      await api.tabs.sendMessage(tab.id, { type: "YTLP_RESET_PANEL_POSITION" });
    } catch {
      // Removing the saved setting is enough. The default position applies on reload.
    }
  }

  async function isVideoEnabled(videoId) {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    const enabledVideos = data[ENABLED_VIDEOS_KEY] || {};
    return Boolean(enabledVideos[videoId]);
  }

  async function saveVideoEnabled(videoId, enabled, videoMeta = {}) {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    const enabledVideos = data[ENABLED_VIDEOS_KEY] || {};

    if (enabled) {
      enabledVideos[videoId] = {
        enabledAt: getExistingEnabledAt(enabledVideos[videoId]) || new Date().toISOString(),
        title: videoMeta.title || videoId,
        url: videoMeta.url || `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      };
    } else {
      delete enabledVideos[videoId];
    }

    await api.storage.local.set({ [ENABLED_VIDEOS_KEY]: enabledVideos });
  }

  function getExistingEnabledAt(value) {
    return typeof value === "object" && value ? value.enabledAt : null;
  }

  async function getActiveTab() {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return tabs[0];
  }

  function isYouTubeTab(tab) {
    if (!tab?.url) return false;

    try {
      return new URL(tab.url).hostname.includes("youtube.com");
    } catch {
      return false;
    }
  }

  function getVideoIdFromUrl(urlText) {
    if (!urlText) return null;

    try {
      const url = new URL(urlText);

      if (url.pathname === "/watch") {
        return url.searchParams.get("v");
      }

      if (url.pathname.startsWith("/shorts/")) {
        return url.pathname.split("/shorts/")[1]?.split("/")[0] || null;
      }
    } catch {
      return null;
    }

    return null;
  }

  function cleanYouTubeTitle(title) {
    return String(title || "").replace(/ - YouTube$/, "").trim();
  }
})();
