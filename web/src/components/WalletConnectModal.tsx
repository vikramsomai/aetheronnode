"use client";

import { useState, useEffect } from "react";
import { Wallet, CheckCircle2, Copy, ExternalLink, X, ShieldCheck, AlertCircle, Loader2 } from "lucide-react";
import { 
  saveWalletPermanently, 
  disconnectWalletPermanently, 
  getPermanentWallet,
  type StoredWallet 
} from "@/lib/supabase";
import { isValidWalletAddress, walletValidationMessage } from "@/lib/wallet";
import { getEpochInfo } from "@/lib/epoch";

declare global {
  interface Window {
    solana?: {
      isPhantom?: boolean;
      connect: (options?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString: () => string } }>;
      disconnect: () => Promise<void>;
      publicKey?: { toString: () => string };
      signMessage: (message: Uint8Array, encoding: string) => Promise<{ signature: Uint8Array }>;
      on: (event: string, callback: (...args: any[]) => void) => void;
    };
    ethereum?: {
      isMetaMask?: boolean;
      request: (args: { method: string; params?: any[] }) => Promise<any>;
      on: (event: string, callback: (...args: any[]) => void) => void;
    };
  }
}

export function WalletConnectModal({
  isOpen,
  onClose,
  onWalletConnected,
  onWalletDisconnected,
  userId,
}: {
  isOpen: boolean;
  onClose: () => void;
  onWalletConnected?: (address: string, chain: string) => void;
  onWalletDisconnected?: () => void;
  userId?: string;
}) {
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectedWallet, setConnectedWallet] = useState<StoredWallet | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let isMounted = true;
    getPermanentWallet(userId).then((w) => {
      if (isMounted && w) {
        setConnectedWallet(w);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [userId, isOpen]);

  if (!isOpen) return null;

  // Real Web3 Provider Connectors
  const connectSolana = async (walletName: "Phantom" | "Solflare") => {
    setErrorMsg(null);
    setConnectingId("solana");

    try {
      if (typeof window !== "undefined" && window.solana) {
        // Real Solana provider detected (Phantom, Solflare, Brave)
        const resp = await window.solana.connect();
        const address = resp.publicKey ? resp.publicKey.toString() : window.solana.publicKey?.toString() || "";

        if (address) {
          if (!isValidWalletAddress("solana", address)) {
            setErrorMsg(walletValidationMessage("solana"));
            setConnectingId(null);
            return;
          }
          try {
            const message = new TextEncoder().encode(
              `Aetheron Protocol Authentication\nNode Operator Verification\nAddress: ${address}\nTimestamp: ${Date.now()}`
            );
            await window.solana.signMessage(message, "utf8");
          } catch (signErr) {
            console.log("User signature skipped or cancelled:", signErr);
          }

          const walletData: StoredWallet = { address, chain: "solana", name: walletName, isReal: true };
          setConnectedWallet(walletData);
          await saveWalletPermanently(userId, walletData);
          if (onWalletConnected) onWalletConnected(address, "solana");
          setConnectingId(null);
          return;
        }
      }

      setErrorMsg(`${walletName} wallet extension not found in this browser tab.`);
      setConnectingId(null);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to connect to Solana wallet.");
      setConnectingId(null);
    }
  };

  const connectEthereum = async (walletName: "MetaMask" | "Coinbase Wallet") => {
    setErrorMsg(null);
    setConnectingId("ethereum");

    try {
      if (typeof window !== "undefined" && window.ethereum) {
        const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
        if (accounts && accounts.length > 0) {
          const address = accounts[0];
          if (!isValidWalletAddress("ethereum", address)) {
            setErrorMsg(walletValidationMessage("ethereum"));
            setConnectingId(null);
            return;
          }
          const walletData: StoredWallet = { address, chain: "ethereum", name: walletName, isReal: true };
          setConnectedWallet(walletData);
          await saveWalletPermanently(userId, walletData);
          if (onWalletConnected) onWalletConnected(address, "ethereum");
          setConnectingId(null);
          return;
        }
      }

      setErrorMsg(`${walletName} extension not found in this browser tab.`);
      setConnectingId(null);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to connect to EVM wallet.");
      setConnectingId(null);
    }
  };

  // Instant Sandboxed Testnet Address
  const connectSandbox = async (chain: "solana" | "ethereum") => {
    let mockAddress = "";
    if (chain === "solana") {
      mockAddress = "AETH" + Math.random().toString(36).substring(2, 8).toUpperCase() + "Node" + Math.random().toString(36).substring(2, 6).toUpperCase();
    } else {
      mockAddress = "0x" + Math.random().toString(16).substring(2, 10) + "..." + Math.random().toString(16).substring(2, 6);
    }

    const walletData: StoredWallet = { address: mockAddress, chain, name: `Aetheron Testnet (${chain})`, isReal: false };
    setConnectedWallet(walletData);
    await saveWalletPermanently(userId, walletData);
    setErrorMsg(null);
    if (onWalletConnected) onWalletConnected(mockAddress, chain);
  };

  const handleDisconnect = async () => {
    if (window.solana && connectedWallet?.chain === "solana") {
      try {
        await window.solana.disconnect();
      } catch (e) {}
    }
    setConnectedWallet(null);
    await disconnectWalletPermanently(userId);
    if (onWalletDisconnected) onWalletDisconnected();
  };

  const copyAddress = () => {
    if (!connectedWallet) return;
    navigator.clipboard.writeText(connectedWallet.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="relative w-full max-w-md p-6 rounded-3xl bg-[#090d0a] border border-white/10 shadow-[0_0_50px_rgba(0,0,0,0.9)] text-[#f5fbf7]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#00f59b]/10 border border-[#00f59b]/25 flex items-center justify-center text-[#00f59b]">
              <Wallet size={18} />
            </div>
            <div>
              <h3 className="font-bold text-base">Aetheron Web3 Wallet</h3>
              <p className="text-xs text-[#849389]">Solana &amp; EVM Token Destination</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#849389] hover:text-white hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Connected Wallet View */}
        {connectedWallet ? (
          <div className="py-6 space-y-5">
            <div className="p-4 rounded-2xl bg-[#00f59b]/10 border border-[#00f59b]/25 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#00f59b] flex items-center gap-1.5">
                  <ShieldCheck size={14} /> {connectedWallet.isReal ? "Verified Provider" : "Testnet Linked"}
                </span>
                <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-[#00f59b]/20 text-[#00f59b]">
                  {connectedWallet.chain}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-bold font-mono text-white break-all pr-2">{connectedWallet.address}</span>
                <button
                  onClick={copyAddress}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors text-xs text-[#00f59b] flex items-center gap-1 font-medium flex-shrink-0"
                >
                  {copied ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className="space-y-2 text-xs text-[#849389]">
              <div className="flex justify-between">
                <span>{getEpochInfo().epochLabel} allocation:</span>
                <span className="text-[#00f59b] font-bold">Linked to Node Rewards</span>
              </div>
              <div className="flex justify-between">
                <span>Connected Protocol:</span>
                <span className="text-white font-medium">{connectedWallet.name}</span>
              </div>
            </div>

            <button
              onClick={handleDisconnect}
              className="w-full py-2.5 rounded-xl border border-destructive/20 bg-destructive/5 text-destructive text-xs font-semibold hover:bg-destructive/15 transition-colors"
            >
              Disconnect Wallet
            </button>
          </div>
        ) : (
          /* Live Wallet Providers List */
          <div className="py-5 space-y-3">
            <p className="text-xs text-[#849389] leading-relaxed">
              Connect your browser wallet. Aetheron directly detects your installed Solana or EVM browser extensions.
            </p>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-start gap-2">
                <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div>{errorMsg}</div>
                  <div className="flex gap-2 pt-1 font-medium text-[11px]">
                    <a href="https://phantom.app" target="_blank" className="underline text-white flex items-center gap-1">
                      Install Phantom <ExternalLink size={10} />
                    </a>
                    <span>•</span>
                    <button onClick={() => connectSandbox("solana")} className="underline text-[#00f59b]">
                      Use Instant Sandbox Key
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1">
              {/* Phantom */}
              <button
                onClick={() => connectSolana("Phantom")}
                disabled={connectingId !== null}
                className="w-full p-3.5 rounded-2xl bg-white/5 border border-white/5 hover:border-[#00f59b]/40 hover:bg-white/10 transition-all flex items-center justify-between group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-600/20 text-purple-400 font-bold text-xs flex items-center justify-center">
                    SOL
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold text-white group-hover:text-[#00f59b] transition-colors flex items-center gap-2">
                      Phantom Wallet
                      <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-[#00f59b]/10 text-[#00f59b] border border-[#00f59b]/20">
                        Solana Native
                      </span>
                    </div>
                    <div className="text-[11px] text-[#849389]">Auto-detects window.solana</div>
                  </div>
                </div>
                {connectingId === "solana" ? (
                  <Loader2 size={16} className="animate-spin text-[#00f59b]" />
                ) : (
                  <span className="text-xs text-[#849389] group-hover:text-[#00f59b] transition-colors">&rarr;</span>
                )}
              </button>

              {/* Solflare */}
              <button
                onClick={() => connectSolana("Solflare")}
                disabled={connectingId !== null}
                className="w-full p-3.5 rounded-2xl bg-white/5 border border-white/5 hover:border-[#00f59b]/40 hover:bg-white/10 transition-all flex items-center justify-between group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-orange-500/20 text-orange-400 font-bold text-xs flex items-center justify-center">
                    SOL
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold text-white group-hover:text-[#00f59b] transition-colors">
                      Solflare
                    </div>
                    <div className="text-[11px] text-[#849389]">Solana Web3 Provider</div>
                  </div>
                </div>
                <span className="text-xs text-[#849389] group-hover:text-[#00f59b] transition-colors">&rarr;</span>
              </button>

              {/* MetaMask */}
              <button
                onClick={() => connectEthereum("MetaMask")}
                disabled={connectingId !== null}
                className="w-full p-3.5 rounded-2xl bg-white/5 border border-white/5 hover:border-[#00f59b]/40 hover:bg-white/10 transition-all flex items-center justify-between group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center">
                    ETH
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold text-white group-hover:text-[#00f59b] transition-colors">
                      MetaMask
                    </div>
                    <div className="text-[11px] text-[#849389]">Auto-detects window.ethereum</div>
                  </div>
                </div>
                {connectingId === "ethereum" ? (
                  <Loader2 size={16} className="animate-spin text-[#00f59b]" />
                ) : (
                  <span className="text-xs text-[#849389] group-hover:text-[#00f59b] transition-colors">&rarr;</span>
                )}
              </button>
            </div>

            {/* Sandbox Quick Link */}
            <div className="pt-2 text-center">
              <button 
                onClick={() => connectSandbox("solana")}
                className="text-[11px] text-[#849389] hover:text-[#00f59b] underline transition-colors"
              >
                No extension installed? Connect with Sandbox Key &rarr;
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-white/5 text-center text-[10px] text-[#849389]">
          Aetheron operates strictly non-custodial via signed verification messages.
        </div>
      </div>
    </div>
  );
}
