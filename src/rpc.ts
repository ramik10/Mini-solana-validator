import { 
    accounts, validBlockhashes, signatureStatuses, 
    currentSlot, currentBlockHeight 
} from "./state";
import { processTransaction } from "./transaction";
import bs58 from "bs58";
import crypto from "crypto";

export function handleRPCMethod(method: string, params: any[]): any {
    switch (method) {
        case "getVersion":
            return { "solana-core": "1.17.0", "feature-set": 1 };
        case "getSlot":
            return currentSlot;
        case "getBlockHeight":
            return currentBlockHeight;
        case "getHealth":
            return "ok";
        case "getLatestBlockhash": {
            const blockhash = bs58.encode(crypto.randomBytes(32));
            validBlockhashes.add(blockhash);
            return {
                context: { slot: currentSlot },
                value: {
                    blockhash,
                    lastValidBlockHeight: currentBlockHeight + 150
                }
            };
        }
        case "getBalance": {
            const pubkey = params[0];
            const acc = accounts.get(pubkey);
            return {
                context: { slot: currentSlot },
                value: acc ? acc.lamports : 0
            };
        }
        case "getAccountInfo": {
            const pubkey = params[0];
            const acc = accounts.get(pubkey);
            if (!acc) {
                return { context: { slot: currentSlot }, value: null };
            }
            return {
                context: { slot: currentSlot },
                value: {
                    data: [acc.data.toString("base64"), "base64"],
                    executable: acc.executable,
                    lamports: acc.lamports,
                    owner: acc.owner,
                    rentEpoch: acc.rentEpoch || 0
                }
            };
        }
        case "getMinimumBalanceForRentExemption": {
            const dataSize = params[0] as number;
            return (dataSize + 128) * 2;
        }
        case "getTokenAccountBalance": {
            const pubkey = params[0];
            const acc = accounts.get(pubkey);
            if (!acc || acc.owner !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" || acc.data.length !== 165) {
                const err = new Error("Invalid token account");
                (err as any).code = -32602;
                throw err;
            }
            const amount = acc.data.readBigUInt64LE(64);
            const mintPubkey = bs58.encode(acc.data.subarray(0, 32));
            const mintAcc = accounts.get(mintPubkey);
            let actualDecimals = 0;
            if (mintAcc && mintAcc.data.length === 82) {
                actualDecimals = mintAcc.data.readUInt8(44);
            }

            return {
                context: { slot: currentSlot },
                value: {
                    amount: amount.toString(),
                    decimals: actualDecimals,
                    uiAmount: Number(amount) / Math.pow(10, actualDecimals)
                }
            };
        }
        case "getTokenAccountsByOwner": {
            const ownerBase58 = params[0];
            const filter = params[1] as { mint?: string, programId?: string };
            const results: any[] = [];
            
            for (const [pubkey, acc] of accounts.entries()) {
                if (acc.owner === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" && acc.data.length === 165) {
                    const accountOwner = bs58.encode(acc.data.subarray(32, 64));
                    if (accountOwner === ownerBase58) {
                        let matches = true;
                        if (filter.mint) {
                            const mint = bs58.encode(acc.data.subarray(0, 32));
                            if (mint !== filter.mint) matches = false;
                        }
                        if (filter.programId && filter.programId !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") {
                            matches = false;
                        }

                        if (matches) {
                            results.push({
                                pubkey,
                                account: {
                                    data: [acc.data.toString("base64"), "base64"],
                                    executable: acc.executable,
                                    lamports: acc.lamports,
                                    owner: acc.owner,
                                    rentEpoch: acc.rentEpoch || 0
                                }
                            });
                        }
                    }
                }
            }
            return {
                context: { slot: currentSlot },
                value: results
            };
        }
        case "requestAirdrop": {
            const pubkey = params[0];
            const lamports = params[1] as number;
            
            let acc = accounts.get(pubkey);
            if (!acc) {
                acc = {
                    pubkey,
                    lamports: 0,
                    owner: "11111111111111111111111111111111",
                    data: Buffer.alloc(0),
                    executable: false
                };
                accounts.set(pubkey, acc);
            }
            acc.lamports += lamports;
            const sig = bs58.encode(crypto.randomBytes(64));
            signatureStatuses.set(sig, {
                slot: currentSlot,
                confirmations: null,
                err: null,
                confirmationStatus: "confirmed"
            });
            return sig;
        }
        case "sendTransaction": {
            if (!params[0]) {
                const err = new Error("Missing transaction data");
                (err as any).code = -32602;
                throw err;
            }
            const encodedTx = params[0];
            const txBuffer = Buffer.from(encodedTx, "base64");
            try {
                return processTransaction(txBuffer);
            } catch (err: any) {
                const error = new Error(`${err.message}`);
                (error as any).code = -32003;
                throw error;
            }
        }
        case "getSignatureStatuses": {
            const signatures = params[0] as string[];
            const statuses = signatures.map(sig => signatureStatuses.get(sig) || null);
            return {
                context: { slot: currentSlot },
                value: statuses
            };
        }
        default:
            const error = new Error("Method not found");
            (error as any).code = -32601;
            throw error;
    }
}
