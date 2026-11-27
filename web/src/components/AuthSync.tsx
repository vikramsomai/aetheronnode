"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";

export default function AuthSync() {
  useEffect(() => {
    const broadcastSession = (session: any) => {
      const user = session?.user;
      if (user) {
        const token = session.access_token || "";
        const payload = {
          token,
          email: user.email,
          uid: user.id,
          referralCode: `AETH-${user.id.slice(0, 6).toUpperCase()}`,
        };

        // Cache in localStorage for immediate synchronous reads by extension content script
        localStorage.setItem("aetheron_auth_user", JSON.stringify(payload));
        localStorage.setItem("grass_auth_user", JSON.stringify(payload));

        // Post message to any extension content scripts listening on this window
        window.postMessage({ type: "AETHERON_AUTH_SYNC", payload }, "*");
        window.postMessage({ type: "GRASS_AUTH_SYNC", payload }, "*");
        window.postMessage({ type: "LAMABON_AUTH_SYNC", payload }, "*");

        // Notify local node telemetry endpoint about current active user
        fetch("/api/node/telemetry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.id,
            userEmail: user.email,
          }),
        }).catch(() => {});
      } else {
        localStorage.removeItem("aetheron_auth_user");
        localStorage.removeItem("grass_auth_user");
      }
    };

    // Check initial Supabase session
    supabase.auth.getSession().then(({ data: { session } }) => {
      broadcastSession(session);
    });

    // Subscribe to Supabase auth state transitions
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      broadcastSession(session);
    });

    // Listen for sync requests from the extension content script
    const handleSyncRequest = (event: MessageEvent) => {
      if (
        event.data &&
        (event.data.type === "AETHERON_REQUEST_SYNC" ||
          event.data.type === "GRASS_REQUEST_SYNC" ||
          event.data.type === "LAMABON_REQUEST_SYNC")
      ) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          broadcastSession(session);
        });
      }
    };

    window.addEventListener("message", handleSyncRequest);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("message", handleSyncRequest);
    };
  }, []);

  return null;
}
