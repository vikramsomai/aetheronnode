// Content script to bridge website auth to extension
window.addEventListener("message", (event) => {
  // Only accept messages from ourselves
  if (event.source !== window) return;

  if (event.data && event.data.type === "LAMABON_AUTH_SYNC") {
    console.log("Extension Syncing Auth State...", event.data.payload);
    chrome.runtime.sendMessage({
      type: "SYNC_AUTH",
      payload: event.data.payload
    });
  }
});

// Periodically check if we need to request sync
setInterval(() => {
  window.postMessage({ type: "LAMABON_REQUEST_SYNC" }, "*");
}, 5000);
