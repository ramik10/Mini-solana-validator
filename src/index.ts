import express from "express";
import { handleRPCMethod } from "./rpc";

const app = express();
app.use(express.json());

// TODO: Implement your mini Solana validator here

app.post("/", (req, res) => {
    const { jsonrpc, id, method, params } = req.body;
    
    if (jsonrpc !== "2.0" || !method || !id) {
        return res.json({ jsonrpc: "2.0", id: id || null, error: { code: -32600, message: "Invalid request" } });
    }

    try {
        const result = handleRPCMethod(method, params || []);
        res.json({ jsonrpc: "2.0", id, result });
    } catch (err: any) {
        const code = err.code || -32602;
        res.json({ jsonrpc: "2.0", id, error: { code, message: err.message } });
    }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Mini Solana Validator running on port ${PORT}`);
});
