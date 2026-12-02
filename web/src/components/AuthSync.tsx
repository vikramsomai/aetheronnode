"use client";

import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

export default function AuthSync() {
  const lastUidRef = useRef<string | null>(null);
  const lastTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const broadcastSession = (session: any) => {
      const user = session?.user;
      if (user) {
        const token = session.access_token || "";
        // Re-broadcast whenever the access token itself changes (not just on the
        // first sync for this uid). Supabase rotates the refresh token on every
        // TOKEN_REFRESHED event; without this check the extension kept the
        // original (now-consumed) refresh token forever and could eventually
        // fail to refresh its own session, making the popup look "reset".
        if (lastUidRef.current === user.id && lastTokenRef.current === token) {
          return;
        }
        lastUidRef.current = user.id;
        lastTokenRef.current = token;
        const refreshToken = session.refresh_token || "";
        const payload = {
          token,
          refreshToken,
          expiresAt: session.expires_at ?? 0,
          email: user.email,
          uid: user.id,
          referralCode: `AETH-${user.id.slice(0, 6).toUpperCase()}`,
        };

        // Cache in localStorage for immediate synchronous reads by extension content script
        localStorage.setItem("aetheron_auth_user", JSON.stringify(payload));
        localStorage.setItem("grass_auth_user", JSON.stringify(payload));

        // Post message to extension content script (apiBase tells the worker where
        // to send telemetry heartbeats).
        window.postMessage(
          {
            type: "AETHERON_AUTH_SYNC",
            payload,
            apiBase: "https://app.aetheronnode.com",
          },
          "*"
        );
      } else {
        lastUidRef.current = null;
        lastTokenRef.current = null;
        localStorage.removeItem("aetheron_auth_user");
        localStorage.removeItem("grass_auth_user");
        // NOTE: The Chrome extension runs as an independent residential node.
        // Logging out of the web dashboard does NOT log out or stop the extension.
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
          if (session?.user) {
            lastUidRef.current = null;
            broadcastSession(session);
          }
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
