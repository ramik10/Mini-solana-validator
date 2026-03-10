import { accounts } from "../state";
import bs58 from "bs58";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

export function processTokenInstruction(
    instructionData: Buffer,
    programId: string,
    accountPubkeys: string[],
    signers: string[]
) {
    if (programId !== TOKEN_PROGRAM_ID) throw new Error("Invalid program ID for Token Program");
    if (instructionData.length < 1) throw new Error("Instruction data too short");

    const discriminator = instructionData.readUInt8(0);

    if (discriminator === 20) {
        // InitializeMint2
        if (instructionData.length < 67) throw new Error("Invalid InitializeMint2 data");
        const decimals = instructionData.readUInt8(1);
        const mintAuthority = instructionData.subarray(2, 34);
        const hasFreezeAuth = instructionData.readUInt8(34);
        const freezeAuthority = instructionData.subarray(35, 67);

        const mintPubkey = accountPubkeys[0];
        const mintAccount = accounts.get(mintPubkey);
        if (!mintAccount) throw new Error("Mint account does not exist");
        if (mintAccount.owner !== TOKEN_PROGRAM_ID) throw new Error("Mint account not owned by Token Program");
        if (mintAccount.data.length !== 82) throw new Error("Mint account invalid space");
        if (mintAccount.data.readUInt8(45) === 1) throw new Error("Mint already initialized");

        mintAccount.data.writeUInt32LE(1, 0); // mintAuthorityOption
        mintAuthority.copy(mintAccount.data, 4);
        mintAccount.data.writeBigUInt64LE(0n, 36); // supply = 0
        mintAccount.data.writeUInt8(decimals, 44);
        mintAccount.data.writeUInt8(1, 45); // isInitialized
        if (hasFreezeAuth) {
            mintAccount.data.writeUInt32LE(1, 46);
            freezeAuthority.copy(mintAccount.data, 50);
        } else {
            mintAccount.data.writeUInt32LE(0, 46);
        }

    } else if (discriminator === 18) {
        // InitializeAccount3
        if (instructionData.length < 33) throw new Error("Invalid InitializeAccount3 data");
        const owner = instructionData.subarray(1, 33);
        const tokenAccountPubkey = accountPubkeys[0];
        const mintPubkey = accountPubkeys[1];

        const tokenAccount = accounts.get(tokenAccountPubkey);
        if (!tokenAccount) throw new Error("Token account does not exist");
        if (tokenAccount.owner !== TOKEN_PROGRAM_ID) throw new Error("Token account not owned by Token Program");
        if (tokenAccount.data.length !== 165) throw new Error("Token account invalid space");
        if (tokenAccount.data.readUInt8(108) !== 0) throw new Error("Token account already initialized");
        
        const mintBuf = Buffer.from(bs58.decode(mintPubkey));
        mintBuf.copy(tokenAccount.data, 0);
        owner.copy(tokenAccount.data, 32);
        tokenAccount.data.writeBigUInt64LE(0n, 64); // amount = 0
        tokenAccount.data.writeUInt32LE(0, 72); // delegate option
        tokenAccount.data.writeUInt8(1, 108); // state = 1 (initialized)
        tokenAccount.data.writeUInt32LE(0, 109); // isNative option
        tokenAccount.data.writeBigUInt64LE(0n, 121); // delegatedAmount = 0
        tokenAccount.data.writeUInt32LE(0, 129); // closeAuthority option

    } else if (discriminator === 7) {
        // MintTo
        if (instructionData.length < 9) throw new Error("Invalid MintTo data");
        const amount = instructionData.readBigUInt64LE(1);
        const mintPubkey = accountPubkeys[0];
        const destPubkey = accountPubkeys[1];
        const authorityPubkey = accountPubkeys[2];

        if (!signers.includes(authorityPubkey)) throw new Error("Authority must be a signer");

        const mintAccount = accounts.get(mintPubkey);
        if (!mintAccount || mintAccount.data.readUInt8(45) !== 1) throw new Error("Invalid mint");
        
        const mintAuthOption = mintAccount.data.readUInt32LE(0);
        if (mintAuthOption === 0) throw new Error("Mint has no authority");
        const mintAuth = bs58.encode(mintAccount.data.subarray(4, 36));
        if (mintAuth !== authorityPubkey) throw new Error("Invalid mint authority");

        const destAccount = accounts.get(destPubkey);
        if (!destAccount || destAccount.data.readUInt8(108) !== 1) throw new Error("Invalid destination token account");
        
        const currentAmount = destAccount.data.readBigUInt64LE(64);
        destAccount.data.writeBigUInt64LE(currentAmount + amount, 64);

        const currentSupply = mintAccount.data.readBigUInt64LE(36);
        mintAccount.data.writeBigUInt64LE(currentSupply + amount, 36);

    } else if (discriminator === 3) {
        // Transfer
        if (instructionData.length < 9) throw new Error("Invalid Transfer data");
        const amount = instructionData.readBigUInt64LE(1);
        const sourcePubkey = accountPubkeys[0];
        const destPubkey = accountPubkeys[1];
        const ownerPubkey = accountPubkeys[2];

        if (!signers.includes(ownerPubkey)) throw new Error("Owner must be a signer");

        const sourceAccount = accounts.get(sourcePubkey);
        if (!sourceAccount || sourceAccount.data.readUInt8(108) !== 1) throw new Error("Invalid source account");
        const accountOwner = bs58.encode(sourceAccount.data.subarray(32, 64));
        if (accountOwner !== ownerPubkey) throw new Error("Invalid owner");

        const destAccount = accounts.get(destPubkey);
        if (!destAccount || destAccount.data.readUInt8(108) !== 1) throw new Error("Invalid destination account");

        const sourceAmount = sourceAccount.data.readBigUInt64LE(64);
        if (sourceAmount < amount) throw new Error("Insufficient funds for token transfer");

        const destAmount = destAccount.data.readBigUInt64LE(64);

        sourceAccount.data.writeBigUInt64LE(sourceAmount - amount, 64);
        destAccount.data.writeBigUInt64LE(destAmount + amount, 64);

    } else if (discriminator === 12) {
        // TransferChecked
        if (instructionData.length < 10) throw new Error("Invalid TransferChecked data");
        const amount = instructionData.readBigUInt64LE(1);
        const decimals = instructionData.readUInt8(9);

        const sourcePubkey = accountPubkeys[0];
        const mintPubkey = accountPubkeys[1];
        const destPubkey = accountPubkeys[2];
        const ownerPubkey = accountPubkeys[3];

        if (!signers.includes(ownerPubkey)) throw new Error("Owner must be a signer");

        const mintAccount = accounts.get(mintPubkey);
        if (!mintAccount || mintAccount.data.readUInt8(45) !== 1) throw new Error("Invalid mint");
        if (mintAccount.data.readUInt8(44) !== decimals) throw new Error("Invalid decimals");

        const sourceAccount = accounts.get(sourcePubkey);
        if (!sourceAccount || sourceAccount.data.readUInt8(108) !== 1) throw new Error("Invalid source account");
        const accountOwner = bs58.encode(sourceAccount.data.subarray(32, 64));
        if (accountOwner !== ownerPubkey) throw new Error("Invalid owner");

        const destAccount = accounts.get(destPubkey);
        if (!destAccount || destAccount.data.readUInt8(108) !== 1) throw new Error("Invalid destination account");

        const sourceAmount = sourceAccount.data.readBigUInt64LE(64);
        if (sourceAmount < amount) throw new Error("Insufficient funds for token transfer");

        const destAmount = destAccount.data.readBigUInt64LE(64);

        sourceAccount.data.writeBigUInt64LE(sourceAmount - amount, 64);
        destAccount.data.writeBigUInt64LE(destAmount + amount, 64);
    } else if (discriminator === 8) {
        // Burn
        if (instructionData.length < 9) throw new Error("Invalid Burn data");
        const amount = instructionData.readBigUInt64LE(1);

        const tokenAccountPubkey = accountPubkeys[0];
        const mintPubkey = accountPubkeys[1];
        const ownerPubkey = accountPubkeys[2];

        if (!signers.includes(ownerPubkey)) throw new Error("Owner must be a signer");

        const tokenAccount = accounts.get(tokenAccountPubkey);
        if (!tokenAccount || tokenAccount.data.readUInt8(108) !== 1) throw new Error("Invalid token account");
        const accountOwner = bs58.encode(tokenAccount.data.subarray(32, 64));
        if (accountOwner !== ownerPubkey) throw new Error("Invalid owner");

        const mintAccount = accounts.get(mintPubkey);
        if (!mintAccount || mintAccount.data.readUInt8(45) !== 1) throw new Error("Invalid mint");

        const currentAmount = tokenAccount.data.readBigUInt64LE(64);
        if (currentAmount < amount) throw new Error("Insufficient funds to burn");

        tokenAccount.data.writeBigUInt64LE(currentAmount - amount, 64);

        const currentSupply = mintAccount.data.readBigUInt64LE(36);
        mintAccount.data.writeBigUInt64LE(currentSupply - amount, 36);

    } else if (discriminator === 9) {
        // CloseAccount
        const tokenAccountPubkey = accountPubkeys[0];
        const destPubkey = accountPubkeys[1];
        const ownerPubkey = accountPubkeys[2];

        if (!signers.includes(ownerPubkey)) throw new Error("Owner must be a signer");

        const tokenAccount = accounts.get(tokenAccountPubkey);
        if (!tokenAccount || tokenAccount.data.readUInt8(108) !== 1) throw new Error("Invalid token account");
        const accountOwner = bs58.encode(tokenAccount.data.subarray(32, 64));
        if (accountOwner !== ownerPubkey) throw new Error("Invalid owner");

        const currentAmount = tokenAccount.data.readBigUInt64LE(64);
        if (currentAmount > 0n) throw new Error("Account has non-zero balance");

        let destAccount = accounts.get(destPubkey);
        if (!destAccount) {
            destAccount = {
                pubkey: destPubkey,
                lamports: 0,
                owner: "11111111111111111111111111111111",
                data: Buffer.alloc(0),
                executable: false
            };
            accounts.set(destPubkey, destAccount);
        }

        destAccount.lamports += tokenAccount.lamports;
        accounts.delete(tokenAccountPubkey);
    } else {
        throw new Error(`Unsupported token instruction discriminator: ${discriminator}`);
    }
}
