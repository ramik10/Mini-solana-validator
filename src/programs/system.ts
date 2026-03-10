import { accounts, AccountInfo } from "../state";
import bs58 from "bs58";

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";

export function processSystemInstruction(
    instructionData: Buffer,
    programId: string,
    accountPubkeys: string[],
    signers: string[]
) {
    if (programId !== SYSTEM_PROGRAM_ID) throw new Error("Invalid program ID for System Program");
    
    if (instructionData.length >= 4) {
        const discriminator = instructionData.readUInt32LE(0);

        if (discriminator === 0) {
            if (instructionData.length < 52) throw new Error("Invalid CreateAccount data");
            const lamports = instructionData.readBigUInt64LE(4);
            const space = instructionData.readBigUInt64LE(12);
            const owner = bs58.encode(instructionData.subarray(20, 52));

            const fromPubkey = accountPubkeys[0];
            const newAccountPubkey = accountPubkeys[1];

            if (!signers.includes(fromPubkey)) throw new Error("fromPubkey must be a signer");
            if (!signers.includes(newAccountPubkey)) throw new Error("newAccountPubkey must be a signer");

            let fromAccount = accounts.get(fromPubkey);
            if (!fromAccount || fromAccount.lamports < lamports) throw new Error("Insufficient funds for CreateAccount");

            let newAccount = accounts.get(newAccountPubkey);
            if (newAccount && (newAccount.lamports > 0 || newAccount.data.length > 0)) {
                throw new Error("Account already exists");
            }

            fromAccount.lamports -= Number(lamports);
            accounts.set(newAccountPubkey, {
                pubkey: newAccountPubkey,
                lamports: Number(lamports),
                owner: owner,
                data: Buffer.alloc(Number(space)),
                executable: false
            });
            return;
        } else if (discriminator === 2) {
            // Transfer
            if (instructionData.length < 12) throw new Error("Invalid Transfer data");
            const lamports = instructionData.readBigUInt64LE(4);

            const fromPubkey = accountPubkeys[0];
            const toPubkey = accountPubkeys[1];

            if (!signers.includes(fromPubkey)) throw new Error("fromPubkey must be a signer");

            let fromAccount = accounts.get(fromPubkey);
            if (!fromAccount || fromAccount.lamports < lamports) throw new Error("Insufficient funds for Transfer");

            fromAccount.lamports -= Number(lamports);

            let toAccount = accounts.get(toPubkey);
            if (!toAccount) {
                toAccount = {
                    pubkey: toPubkey,
                    lamports: 0,
                    owner: SYSTEM_PROGRAM_ID,
                    data: Buffer.alloc(0),
                    executable: false
                };
                accounts.set(toPubkey, toAccount);
            }
            toAccount.lamports += Number(lamports);
            return;
        }
    }
    
    throw new Error(`Unsupported system instruction`);
}
