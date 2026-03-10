export interface AccountInfo {
    pubkey: string;
    lamports: number;
    owner: string;
    data: Buffer;
    executable: boolean;
    rentEpoch?: number;
}

export const accounts = new Map<string, AccountInfo>();
export const validBlockhashes = new Set<string>();
export const signatureStatuses = new Map<string, {
    slot: number;
    confirmations: number | null;
    err: any | null;
    confirmationStatus: "processed" | "confirmed" | "finalized";
}>();

export let currentSlot = 0;
export let currentBlockHeight = 0;

export function incrementSlot() {
    currentSlot++;
    currentBlockHeight++;
}
