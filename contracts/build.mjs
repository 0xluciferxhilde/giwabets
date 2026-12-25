#!/usr/bin/env node
/**
 * Compiles the contracts into contracts.json (ABI, bytecode, compiler settings), which engine/setup.mjs
 * deploys and the website reads the ABI from. The compiler isn't a dependency of the site:
 *
 *   npm i --no-save solc@0.8.36 && node contracts/build.mjs
 */
import fs from "node:fs";
import { createRequire } from "node:module";
const solc = createRequire(process.env.SOLC_FROM || import.meta.url)("solc");
const here = new URL("./", import.meta.url);
const WANT = [["GBETS", "Coins.sol"], ["GBP", "Coins.sol"], ["GiwaBetsGames", "Games.sol"], ["GiwaBetsPvp", "Pvp.sol"]];
const sources = Object.fromEntries(["Coins.sol", "Games.sol", "Pvp.sol", "Drand.sol"].map((f) => [f, { content: fs.readFileSync(new URL(f, here), "utf8") }]));
const settings = { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", viaIR: false };
const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources, settings: { ...settings, outputSelection: { "*": { "*": ["abi", "metadata", "evm.bytecode.object", "evm.deployedBytecode.object"] } } } })));
for (const e of out.errors || []) console.log(e.formattedMessage);
if ((out.errors || []).some((e) => e.severity === "error")) process.exit(1);
const contracts = {};
for (const [name, file] of WANT) {
  const c = out.contracts[file][name];
  contracts[name] = { file, files: Object.keys(JSON.parse(c.metadata).sources), abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
  console.log(`${name}: ${c.evm.deployedBytecode.object.length / 2} bytes`);
}
fs.writeFileSync(new URL("contracts.json", here), JSON.stringify({ compiler: "v" + solc.version().replace(".Emscripten.clang", ""), settings, contracts }, null, 1) + "\n");
