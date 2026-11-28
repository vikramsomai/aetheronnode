"use client";

import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

export default function AuthSync() {
  const lastUidRef = useRef<string | null>(null);

  useEffect(() => {
    const broadcastSession = (session: any) => {
      const user = session?.user;
      if (user) {
        if (lastUidRef.current === user.id) {
          return;
        }
        lastUidRef.current = user.id;

        const token = session.access_token || "";
        const refreshToken = session.refresh_token || "";
        const payload = {
          token,
          refreshToken,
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
        const wasSignedIn = lastUidRef.current !== null;
        lastUidRef.current = null;
        localStorage.removeItem("aetheron_auth_user");
        localStorage.removeItem("grass_auth_user");
        // Tell the extension to clear the stored session and stop the node.
        if (wasSignedIn) {
          window.postMessage({ type: "AETHERON_AUTH_LOGOUT" }, "*");
        }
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
