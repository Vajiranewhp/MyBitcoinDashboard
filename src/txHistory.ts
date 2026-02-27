/**
 * txHistory.ts
 *
 * Fetches transaction history for a Bitcoin / OP_NET address.
 *
 * Strategy (per Bob / opnet-bob MCP guidance):
 *   - JSONRpcProvider.getLatestPendingTransactions()  → pending mempool txs
 *   - Blockstream REST API                            → confirmed tx history
 *     (opnet has no address-indexed confirmed-tx endpoint; block-scanning is
 *      too slow for a dashboard — Blockstream is the correct approach here)
 *
 * Per Bob: always use networks.testnet for OPNet testnet provider construction.
 *
 * NEVER uses: ethers, web3, bitcoinjs-lib
 */

import { JSONRpcProvider } from 'opnet'
import { networks } from '@btc-vision/bitcoin'

/* ── Public data shape exposed to vanilla JS ──────────────── */
export interface TxRow {
  hash:        string
  type:        'Sent' | 'Received' | 'OPNet'
  amountBtc:   number | null   // null = amount not determinable (pending OPNet tx)
  timestamp:   number | null   // Unix ms, null = mempool (unconfirmed)
  confirmed:   boolean
  blockHeight?: number
}

/* ── Extend Window so vanilla JS can call window.__fetchTxHistory ── */
declare global {
  interface Window {
    __fetchTxHistory: (address: string) => Promise<TxRow[]>
  }
}

const TESTNET_RPC      = 'https://testnet.opnet.org'
const BS_TESTNET_BASE  = 'https://blockstream.info/testnet/api'
const BS_MAINNET_BASE  = 'https://blockstream.info/api'

/* ── Helper: detect testnet from address prefix ────────────── */
function isTestnetAddr(address: string): boolean {
  return /^(tb1|opt|bcrt1)/i.test(address) || /^[mn2]/.test(address)
}

/* ── Source 1: Blockstream — confirmed + unconfirmed history ── */
async function fetchBlockstreamTxs(address: string): Promise<TxRow[]> {
  const base = isTestnetAddr(address) ? BS_TESTNET_BASE : BS_MAINNET_BASE
  const res  = await fetch(`${base}/address/${address}/txs`)
  if (!res.ok) return []

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const txs: any[] = await res.json()

  return txs.slice(0, 15).map((tx): TxRow => {
    // Sum all satoshis flowing FROM this address via inputs
    const sentSats: number = tx.vin.reduce((sum: number, inp: any) => {
      if (inp.prevout?.scriptpubkey_address === address) {
        return sum + (inp.prevout.value as number ?? 0)
      }
      return sum
    }, 0)

    // Sum all satoshis arriving TO this address via outputs
    const receivedSats: number = tx.vout.reduce((sum: number, out: any) => {
      if (out.scriptpubkey_address === address) {
        return sum + (out.value as number ?? 0)
      }
      return sum
    }, 0)

    const isSender   = sentSats > 0
    // Net amount: for sends subtract change coming back; for receives just the received amount
    const amountSats = isSender ? sentSats - receivedSats : receivedSats

    return {
      hash:        tx.txid as string,
      type:        isSender ? 'Sent' : 'Received',
      amountBtc:   amountSats / 1e8,
      timestamp:   tx.status?.block_time ? (tx.status.block_time as number) * 1000 : null,
      confirmed:   tx.status?.confirmed as boolean ?? false,
      blockHeight: tx.status?.block_height as number | undefined,
    }
  })
}

/* ── Source 2: OPNet JSONRpcProvider — pending mempool txs ─── */
// Per Bob: getLatestPendingTransactions({ address, limit }) is the correct method
// for fetching unconfirmed/pending transactions for an address via OPNet's provider.
async function fetchOpnetPending(address: string): Promise<TxRow[]> {
  try {
    // Per Bob: use networks.testnet for OPNet testnet — same as existing WalletButton.tsx
    const provider = new JSONRpcProvider(TESTNET_RPC, networks.testnet)

    // Bob confirmed: getLatestPendingTransactions({ address, limit }) exists on JSONRpcProvider
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pending: any[] = await (provider as any).getLatestPendingTransactions({
      address,
      limit: 10,
    })

    if (!Array.isArray(pending)) return []

    return pending.map((tx: any): TxRow => ({
      hash:      (tx.hash ?? tx.txHash ?? '') as string,
      type:      'OPNet',
      amountBtc: null,   // pending; value not trivially extractable from mempool entry
      timestamp: null,   // no block time yet
      confirmed: false,
    }))
  } catch {
    // Method may not be available on all provider versions — fail silently
    return []
  }
}

/* ── Public: merge both sources, deduplicate by hash ──────── */
export async function fetchTxHistory(address: string): Promise<TxRow[]> {
  const [bsResult, opResult] = await Promise.allSettled([
    fetchBlockstreamTxs(address),
    fetchOpnetPending(address),
  ])

  const bsRows = bsResult.status === 'fulfilled' ? bsResult.value : []
  const opRows = opResult.status === 'fulfilled'  ? opResult.value  : []

  // Blockstream data takes priority (it carries amounts + timestamps).
  // OPNet pending rows are added only if not already present (deduplicate by hash).
  const seen   = new Set<string>()
  const merged: TxRow[] = []

  for (const row of bsRows) {
    if (row.hash && !seen.has(row.hash)) {
      seen.add(row.hash)
      merged.push(row)
    }
  }
  for (const row of opRows) {
    if (row.hash && !seen.has(row.hash)) {
      seen.add(row.hash)
      merged.push(row)
    }
  }

  return merged.slice(0, 10)
}

/* ── Expose to vanilla JS in index.html ───────────────────── */
window.__fetchTxHistory = fetchTxHistory
