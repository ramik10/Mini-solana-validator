import { VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import tweetnacl from "tweetnacl";
import { validBlockhashes, signatureStatuses, incrementSlot, currentSlot } from "./state";
import { SYSTEM_PROGRAM_ID, processSystemInstruction } from "./programs/system";
import { TOKEN_PROGRAM_ID, processTokenInstruction } from "./programs/token";
import { ATA_PROGRAM_ID, processATAInstruction } from "./programs/ata";

export function processTransaction(txBuffer: Buffer): string {
    const tx = VersionedTransaction.deserialize(txBuffer);
    const message = tx.message;
    
    if (tx.signatures.length !== message.header.numRequiredSignatures) {
        throw new Error("Missing signatures");
    }

    const staticAccountKeys = message.staticAccountKeys;
    const signers = staticAccountKeys.slice(0, message.header.numRequiredSignatures);

    for (let i = 0; i < tx.signatures.length; i++) {
        const signature = tx.signatures[i];
        if (signature.every(b => b === 0)) {
            throw new Error("Invalid signature (all zeros)");
        }
        
        const signerPubkey = signers[i].toBytes();
        const isValid = tweetnacl.sign.detached.verify(message.serialize(), signature, signerPubkey);
        if (!isValid) {
            throw new Error(`Signature verification failed for signer ${signers[i].toBase58()}`);
        }
    }

    if (!validBlockhashes.has(message.recentBlockhash)) {
        throw new Error("Blockhash not found or already processed");
    }

    const signerBase58s = signers.map(key => key.toBase58());
    const accountKeys = staticAccountKeys.map(key => key.toBase58());

    for (const ix of message.compiledInstructions) {
        const programId = accountKeys[ix.programIdIndex];
        const instructionData = Buffer.from(ix.data);
        const ixAccountPubkeys = ix.accountKeyIndexes.map(idx => accountKeys[idx]);

        if (programId === SYSTEM_PROGRAM_ID) {
            processSystemInstruction(instructionData, programId, ixAccountPubkeys, signerBase58s);
        } else if (programId === TOKEN_PROGRAM_ID) {
            processTokenInstruction(instructionData, programId, ixAccountPubkeys, signerBase58s);
        } else if (programId === ATA_PROGRAM_ID) {
            processATAInstruction(instructionData, programId, ixAccountPubkeys, signerBase58s);
        } else {
            throw new Error(`Unsupported program ID: ${programId}`);
        }
    }

    incrementSlot();

    const signatureBase58 = bs58.encode(tx.signatures[0]);
    signatureStatuses.set(signatureBase58, {
        slot: currentSlot,
        confirmations: null,
        err: null,
        confirmationStatus: "confirmed"
    });

    return signatureBase58;
}
