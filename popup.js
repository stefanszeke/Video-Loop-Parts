(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const ENABLED_VIDEOS_KEY = "ytLoopPartsEnabledVideosV1";

  const status = document.getElementById("status");
  const videoToggle = document.getElementById("videoToggle");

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

    try {
      const response = await api.tabs.sendMessage(tab.id, {
        type: "YTLP_SET_VIDEO_ENABLED",
        enabled,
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

    await saveVideoEnabled(videoId, enabled);
    return { hasVideo: true, enabled };
  }

  async function isVideoEnabled(videoId) {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    const enabledVideos = data[ENABLED_VIDEOS_KEY] || {};
    return Boolean(enabledVideos[videoId]);
  }

  async function saveVideoEnabled(videoId, enabled) {
    const data = await api.storage.local.get(ENABLED_VIDEOS_KEY);
    const enabledVideos = data[ENABLED_VIDEOS_KEY] || {};

    if (enabled) {
      enabledVideos[videoId] = true;
    } else {
      delete enabledVideos[videoId];
    }

    await api.storage.local.set({ [ENABLED_VIDEOS_KEY]: enabledVideos });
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
})();
