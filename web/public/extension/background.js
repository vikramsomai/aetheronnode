// Background script to simulate maintaining a connection
let isConnected = false;
let points = 12450;

chrome.runtime.onInstalled.addListener(() => {
  console.log("Lamabon Extension Installed");
  
  // Set up an alarm to simulate heartbeats
  chrome.alarms.create("heartbeat", { periodInMinutes: 1 });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "START_MINING") {
    isConnected = true;
    console.log("Mining started.");
  } else if (request.type === "STOP_MINING") {
    isConnected = false;
    console.log("Mining stopped.");
  } else if (request.type === "SYNC_AUTH") {
    const { token, email } = request.payload;
    if (token && email) {
      chrome.storage.local.set({ userToken: token, userEmail: email }, () => {
        isConnected = true;
        console.log("Auth synced from website:", email);
      });
    } else {
      chrome.storage.local.remove(['userToken', 'userEmail'], () => {
        isConnected = false;
        console.log("Auth cleared via website sync.");
      });
    }
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "heartbeat") {
    simulateHeartbeat();
  }
});

async function simulateHeartbeat() {
  chrome.storage.local.get(['userToken'], (result) => {
    if (!result.userToken || !isConnected) {
      console.log("Skipping heartbeat: User not logged in or mining paused.");
      return;
    }
    
    // In a real scenario, this would ping a server
    console.log("Sending heartbeat to network for active session...");
    points += 1.5;
    
    chrome.storage.local.set({ 
      isConnected: true, 
      points,
      lastHeartbeat: new Date().toISOString()
    });
  });
}
