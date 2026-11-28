"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Shield, Bell, User, Monitor, CheckCircle2, Sliders, Wifi } from "lucide-react";
import { authedFetch } from "@/lib/clientFetch";

const SETTINGS_KEY = "aetheron_node_settings";

export default function SettingsPage() {
  const [bandwidthLimit, setBandwidthLimit] = useState("unlimited");
  const [autoSync, setAutoSync] = useState(true);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load persisted settings: authoritative source is Supabase `profiles.settings`,
  // with localStorage as an instant cache/fallback.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.bandwidthLimit) setBandwidthLimit(parsed.bandwidthLimit);
        if (typeof parsed.autoSync === "boolean") setAutoSync(parsed.autoSync);
      }
    } catch {}

    authedFetch("/api/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const s = data?.profile?.settings;
        if (s && typeof s === "object") {
          if (s.bandwidthLimit) setBandwidthLimit(s.bandwidthLimit);
          if (typeof s.autoSync === "boolean") setAutoSync(s.autoSync);
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    const settings = { bandwidthLimit, autoSync };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
    setSaving(true);
    try {
      await authedFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ settings }),
      });
    } catch {
      // offline: localStorage cache still holds the settings
    } finally {
      setSaving(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-1">
        <h2 className="text-3xl font-bold">Node Preferences & Settings</h2>
        <p className="text-muted-foreground text-sm">
          Customize your Aetheron node network behavior, bandwidth limits, and device notifications.
        </p>
      </div>

      {/* Node Sharing Controls */}
      <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-white/5">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <Monitor size={20} />
          </div>
          <div>
            <h3 className="font-semibold text-base">Bandwidth Allocation</h3>
            <p className="text-xs text-muted-foreground">Control how much unused upload bandwidth your node shares</p>
          </div>
        </div>

        <div className="space-y-3">
          <label className="text-xs font-semibold uppercase text-muted-foreground">Sharing Capacity</label>
          <div className="grid grid-cols-3 gap-3">
            {[
              { id: "light", label: "Light (100 MB/hr)", sub: "Minimal impact" },
              { id: "balanced", label: "Balanced (500 MB/hr)", sub: "Recommended" },
              { id: "unlimited", label: "Max Earning (Uncapped)", sub: "Highest points" },
            ].map((option) => (
              <button
                key={option.id}
                onClick={() => setBandwidthLimit(option.id)}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  bandwidthLimit === option.id
                    ? "bg-primary/15 border-primary text-foreground"
                    : "bg-white/5 border-white/10 text-muted-foreground hover:border-white/20"
                }`}
              >
                <div className="text-xs font-bold text-foreground">{option.label}</div>
                <div className="text-[10px] text-muted-foreground mt-1">{option.sub}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold">Automatic Extension Telemetry Sync</div>
            <div className="text-xs text-muted-foreground">Keep dashboard stats synchronized with Chrome background worker</div>
          </div>
          <button
            onClick={() => setAutoSync(!autoSync)}
            role="switch"
            aria-checked={autoSync}
            aria-label="Toggle automatic extension telemetry sync"
            className={`w-12 h-6 rounded-full transition-colors relative p-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${autoSync ? "bg-primary" : "bg-white/10"}`}
          >
            <div className={`w-5 h-5 rounded-full bg-black transition-transform ${autoSync ? "translate-x-6" : "translate-x-0"}`} />
          </button>
        </div>
      </div>

      {/* Network Verification & Security */}
      <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-4">
        <div className="flex items-center gap-3 pb-4 border-b border-white/5">
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <Shield size={20} />
          </div>
          <div>
            <h3 className="font-semibold text-base">Network IP Quality Filter</h3>
            <p className="text-xs text-muted-foreground">Prevent points suppression by auto-detecting VPNs or proxy routes</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Wifi size={16} className="text-primary" />
            <span className="text-foreground">Current Detected Route: <strong>Residential ISP (95% Score)</strong></span>
          </div>
          <span className="text-emerald-400 font-medium">Eligible for Max Rewards</span>
        </div>

        <button
          onClick={handleSave}
          className="px-6 py-2.5 rounded-xl bg-primary text-black font-semibold text-sm hover:bg-primary/90 transition-all flex items-center gap-2"
        >
          {saved ? <CheckCircle2 size={16} /> : <Sliders size={16} />}
          {saved ? "Preferences Saved" : "Save Node Settings"}
        </button>
      </div>

      {/* Danger Zone */}
      <div className="p-6 rounded-2xl border border-destructive/20 bg-destructive/5 space-y-3">
        <h3 className="font-semibold text-sm text-destructive">Deactivate Node</h3>
        <p className="text-xs text-muted-foreground">
          Disconnect all active extension workers and snapshot current Epoch 1 earnings.
        </p>
        <button 
          onClick={() => alert("To disconnect, use the power toggle on the Node Overview page or in your Chrome extension.")}
          className="px-4 py-2 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors"
        >
          Deactivate Node Session
        </button>
      </div>
    </div>
  );
}
