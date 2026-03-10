import { PublicKey } from "@solana/web3.js";
import { accounts } from "../state";
import { TOKEN_PROGRAM_ID } from "./token";
import bs58 from "bs58";

export const ATA_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

export function getRentExemptMinimum(dataSize: number) {
    return (dataSize + 128) * 2;
}

export function processATAInstruction(
    instructionData: Buffer,
    programId: string,
    accountPubkeys: string[],
    signers: string[]
) {
    if (programId !== ATA_PROGRAM_ID) throw new Error("Invalid program ID for ATA Program");
    
    // Create ATA (discriminator `0` or empty)
    if (instructionData.length > 0 && instructionData.readUInt8(0) !== 0) {
        throw new Error("Unsupported ATA instruction");
    }

    if (accountPubkeys.length < 6) throw new Error("ATA Create requires 6 accounts");

    const payerPubkey = accountPubkeys[0];
    const ataPubkey = accountPubkeys[1];
    const ownerPubkey = accountPubkeys[2];
    const mintPubkey = accountPubkeys[3];

    if (!signers.includes(payerPubkey)) throw new Error("Payer must be a signer");

    const ownerPK = new PublicKey(ownerPubkey);
    const mintPK = new PublicKey(mintPubkey);
    const tokenProgramPK = new PublicKey(TOKEN_PROGRAM_ID);
    const ataProgramPK = new PublicKey(ATA_PROGRAM_ID);

    const [derivedATA] = PublicKey.findProgramAddressSync(
        [ownerPK.toBuffer(), tokenProgramPK.toBuffer(), mintPK.toBuffer()],
        ataProgramPK
    );

    if (derivedATA.toBase58() !== ataPubkey) {
        throw new Error("Invalid ATA address");
    }

    if (accounts.has(ataPubkey) && accounts.get(ataPubkey)!.data.length > 0) {
        throw new Error("ATA already exists");
    }

    const payerAccount = accounts.get(payerPubkey);
    const rentExempt = getRentExemptMinimum(165);
    if (!payerAccount || payerAccount.lamports < rentExempt) {
        throw new Error("Insufficient funds for ATA creation");
    }

    payerAccount.lamports -= rentExempt;

    const data = Buffer.alloc(165);
    const mintBuf = Buffer.from(bs58.decode(mintPubkey));
    const ownerBuf = Buffer.from(bs58.decode(ownerPubkey));
    mintBuf.copy(data, 0);
    ownerBuf.copy(data, 32);
    data.writeBigUInt64LE(0n, 64); // amount = 0
    data.writeUInt32LE(0, 72); // delegate option
    data.writeUInt8(1, 108); // state = 1 (initialized)
    data.writeUInt32LE(0, 109); // isNative option
    data.writeBigUInt64LE(0n, 121); // delegatedAmount = 0
    data.writeUInt32LE(0, 129); // closeAuthority option

    accounts.set(ataPubkey, {
        pubkey: ataPubkey,
        lamports: rentExempt,
        owner: TOKEN_PROGRAM_ID,
        data,
        executable: false
    });
}
