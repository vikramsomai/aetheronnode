// Wallet address validation shared by the client modal and the profile API route.
// Real (non-sandbox) wallets must match the canonical on-chain address format for
// their chain so we never persist a malformed payout destination.

export type WalletChain = "ethereum" | "solana";

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
// Solana base58: 32-44 chars, no 0/O/I/l.
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidWalletAddress(chain: string, address: string): boolean {
  if (!address || typeof address !== "string") return false;
  const addr = address.trim();
  if (chain === "ethereum") return EVM_ADDRESS.test(addr);
  if (chain === "solana") return SOLANA_ADDRESS.test(addr);
  return false;
}

export function walletValidationMessage(chain: string): string {
  if (chain === "ethereum") {
    return "Invalid EVM address. Expected 0x followed by 40 hex characters.";
  }
  if (chain === "solana") {
    return "Invalid Solana address. Expected a 32-44 character base58 string.";
  }
  return "Unsupported wallet chain.";
}