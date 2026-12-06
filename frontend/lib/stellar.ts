import * as StellarSdk from "@stellar/stellar-sdk";
import {
  isConnected,
  requestAccess,
  getAddress,
  signTransaction,
} from "@stellar/freighter-api";

export const TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const PUBNET_RPC = "https://mainnet.sorobanrpc.com";
export const TESTNET_PASSPHRASE =
  StellarSdk.Networks.TESTNET as unknown as string;
export const PUBNET_PASSPHRASE =
  StellarSdk.Networks.PUBLIC as unknown as string;

export function getConfig() {
  const network =
    (process.env.NEXT_PUBLIC_STELLAR_NETWORK as string) || "testnet";
  const isPubnet = network === "pubnet";
  return {
    rpcUrl: isPubnet ? PUBNET_RPC : TESTNET_RPC,
    passphrase: isPubnet ? PUBNET_PASSPHRASE : TESTNET_PASSPHRASE,
    contractId: (process.env.NEXT_PUBLIC_VAULT_CONTRACT_ID as string) || "",
  };
}

export function server(): StellarSdk.rpc.Server {
  return new StellarSdk.rpc.Server(getConfig().rpcUrl, { allowHttp: false });
}

/** Connect Freighter and return the user's G... address. */
export async function connectWallet(): Promise<string> {
  const connected = await isConnected();
  if (!connected.isConnected) {
    throw new Error("Freighter wallet not detected. Install it to continue.");
  }
  const access = await requestAccess();
  if (access.error) throw new Error(access.error);
  const addr = await getAddress();
  if (addr.error) throw new Error(addr.error);
  return addr.address;
}

/** Load the source account for tx building. */
export async function loadAccount(
  publicKey: string
): Promise<StellarSdk.Account> {
  return server().getAccount(publicKey);
}

/**
 * Build, simulate, assemble, sign (Freighter), and submit a Soroban
 * contract invocation. Returns the send-transaction response hash.
 */
export async function invokeContract(params: {
  sourcePublicKey: string;
  contractId: string;
  method: string;
  args: StellarSdk.xdr.ScVal[];
}): Promise<{ hash: string; returnValue?: StellarSdk.xdr.ScVal }> {
  const { rpcUrl: _rpcUrl, passphrase } = getConfig();
  const srv = server();
  const account = await srv.getAccount(params.sourcePublicKey);
  const contract = new StellarSdk.Contract(params.contractId);

  const op = contract.call(params.method, ...params.args);
  let tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(op)
    .setTimeout(300)
    .build();

  // Simulate to fill footprint + auth.
  const sim = await srv.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${JSON.stringify(sim.error)}`);
  }
  const assembled = StellarSdk.rpc.assembleTransaction(
    tx,
    sim as StellarSdk.rpc.Api.SimulateTransactionSuccessResponse
  ).build();

  // Sign via Freighter.
  const signed = await signTransaction(assembled.toXDR(), {
    networkPassphrase: passphrase,
  });
  if (signed.error) throw new Error(signed.error);
  const signedTx = StellarSdk.TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    passphrase
  ) as StellarSdk.Transaction;

  // Submit + poll.
  const send = await srv.sendTransaction(signedTx);
  if (send.status !== "PENDING") {
    throw new Error(`Submit failed: ${JSON.stringify(send)}`);
  }
  const deadline = Date.now() + 60_000;
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await srv.getTransaction(send.hash);
    if (status.status === "SUCCESS") {
      const meta = status as StellarSdk.rpc.Api.GetSuccessfulTransactionResponse;
      return { hash: send.hash, returnValue: meta.returnValue };
    }
    if (status.status === "FAILED") {
      throw new Error(`Transaction failed: ${send.hash}`);
    }
    if (Date.now() > deadline) throw new Error("Transaction timed out");
  }
}

/**
 * Map a contract error (VaultError variant or Soroban error code) to a
 * one-sentence, human-readable message for display in the UI.
 * Raw errors are kept in the console for debugging.
 */
export const VAULT_ERROR_MESSAGES: Record<number, string> = {
  1: "This vault has already been initialized.",
  2: "The vault has not been initialized yet.",
  3: "You are not authorized to perform this action.",
  4: "The amount must be greater than zero.",
  5: "Invalid time parameters: check start, cliff, and end times.",
  6: "Stream not found.",
  7: "This stream has been cancelled.",
  8: "There is nothing to withdraw right now.",
  9: "This stream cannot be cancelled.",
};

export const VAULT_ERROR_NAMES: Record<string, string> = {
  AlreadyInitialized: "This vault has already been initialized.",
  NotInitialized: "The vault has not been initialized yet.",
  Unauthorized: "You are not authorized to perform this action.",
  InvalidAmount: "The amount must be greater than zero.",
  InvalidTime: "Invalid time parameters: check start, cliff, and end times.",
  StreamNotFound: "Stream not found.",
  StreamCancelled: "This stream has been cancelled.",
  NothingToWithdraw: "There is nothing to withdraw right now.",
  NotCancellable: "This stream cannot be cancelled.",
};

/**
 * Translate a raw contract/simulation/wallet error into a human-readable
 * message.  Keeps the raw error in the console for debugging.
 */
export function mapContractError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  console.error("[StreamVault] raw error:", err);

  // Try to extract a VaultError variant name from the message.
  for (const [name, msg] of Object.entries(VAULT_ERROR_NAMES)) {
    if (raw.includes(name)) return msg;
  }

  // Try to extract a numeric error code (e.g. Error(Contract, #4)).
  const codeMatch = raw.match(/#(\d+)/);
  if (codeMatch) {
    const code = Number(codeMatch[1]);
    if (VAULT_ERROR_MESSAGES[code]) return VAULT_ERROR_MESSAGES[code];
  }

  // Simulation / submission wrappers.
  if (raw.includes("Simulation failed")) {
    // Try to find a VaultError name inside the JSON blob.
    for (const [name, msg] of Object.entries(VAULT_ERROR_NAMES)) {
      if (raw.includes(name)) return msg;
    }
    return "The transaction could not be simulated. Please check your inputs.";
  }
  if (raw.includes("Submit failed")) {
    return "The transaction could not be submitted. Please try again.";
  }
  if (raw.includes("Transaction failed")) {
    return "The transaction failed on-chain. Please try again.";
  }
  if (raw.includes("Transaction timed out")) {
    return "The transaction timed out. Please try again.";
  }

  // Fallback.
  if (raw.trim() === "") {
    return "An unexpected error occurred. Please try again.";
  }
  return "An unexpected error occurred. Please try again.";
}

// -- ScVal helpers -----------------------------------------------------

export const sc = {
  address: (v: string) =>
    new StellarSdk.Address(v).toScVal() as StellarSdk.xdr.ScVal,
  i128: (v: bigint | number | string) =>
    StellarSdk.nativeToScVal(BigInt(v), { type: "i128" }),
  u64: (v: bigint | number) =>
    StellarSdk.nativeToScVal(BigInt(v), { type: "u64" }),
  bool: (v: boolean) => StellarSdk.nativeToScVal(v, { type: "bool" }),
};
