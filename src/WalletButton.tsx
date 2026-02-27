import { useEffect } from 'react'
import { useWalletConnect } from '@btc-vision/walletconnect'
import { JSONRpcProvider, BitcoinUtils } from 'opnet'
import { networks } from '@btc-vision/bitcoin'

// Named type for the BTC transfer function exposed to vanilla JS
type BtcTransferFn = (toAddress: string, satoshis: number) => Promise<string>

// Named type for the balance checker exposed to vanilla JS
// Returns formatted BTC string, e.g. "0.00150000"
type GetBalanceFn = (address: string) => Promise<string>

// Named interface for the legacy signer bridge (tipping)
interface WalletSignerBridge {
  readonly sendBitcoin: (to: string, sats: number) => Promise<string>
}

// Expose wallet state and helpers to the vanilla-JS functions in index.html
declare global {
  interface Window {
    __walletAddress: string | null
    __walletIsConnected: boolean
    __walletSigner: WalletSignerBridge | null
    __btcTransfer: BtcTransferFn | null
    __getBalance: GetBalanceFn | null
  }
}

const TESTNET_RPC = 'https://testnet.opnet.org'
const MAINNET_RPC = 'https://mainnet.opnet.org'

export default function WalletButton() {
  const {
    openConnectModal,
    disconnect,
    walletAddress,
    walletInstance,
    connecting,
    signer,
  } = useWalletConnect()

  // ── Balance checker — set once on mount, no wallet connection required ──
  // Uses JSONRpcProvider from opnet (per Bob's guidance) to call provider.getBalance().
  // Detects testnet vs mainnet from address prefix so tb1/opt addresses work correctly.
  useEffect(() => {
    window.__getBalance = async (address: string): Promise<string> => {
      const lower = address.toLowerCase()

      // Detect network from address prefix
      const isTestnet =
        lower.startsWith('tb1')   ||  // testnet bech32 P2WPKH / P2WSH / P2TR
        lower.startsWith('opt')   ||  // OPNet testnet bech32 (bech32 prefix: opt)
        lower.startsWith('bcrt1') ||  // regtest
        /^[mn2]/.test(lower)          // legacy testnet P2PKH / P2SH

      const network = isTestnet ? networks.testnet : networks.bitcoin
      const rpcUrl  = isTestnet ? TESTNET_RPC : MAINNET_RPC

      // JSONRpcProvider from opnet — OPNet SDK, not ethers, not web3
      const rpc = new JSONRpcProvider(rpcUrl, network)
      const balanceSats = await rpc.getBalance(address)

      // BitcoinUtils.formatUnits divides satoshis by 10^8 → BTC string
      const btcStr = BitcoinUtils.formatUnits(balanceSats, 8)
      // Ensure consistent 8-decimal display (e.g. "0.00000000" not "0")
      return parseFloat(btcStr).toFixed(8)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Wallet state sync — re-runs when wallet connects / disconnects ──
  useEffect(() => {
    window.__walletAddress    = walletAddress ?? null
    window.__walletIsConnected = walletAddress != null

    // Legacy signer bridge — keeps existing tipAuthor() working
    window.__walletSigner = signer
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? { sendBitcoin: (to: string, sats: number) => (signer as any).sendBitcoin(to, sats) }
      : null

    // BTC transfer via OPWallet — no private keys on frontend
    if (walletAddress && walletInstance) {
      const instance = walletInstance
      window.__btcTransfer = async (toAddress: string, satoshis: number): Promise<string> => {
        const txid = await instance.sendBitcoin(toAddress, satoshis, { feeRate: 10 })
        return txid
      }
    } else {
      window.__btcTransfer = null
    }
  }, [walletAddress, walletInstance, signer])

  if (connecting) {
    return (
      <button className="opw-btn-connect" disabled>
        Connecting…
      </button>
    )
  }

  if (walletAddress) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{
          fontSize: '0.78rem',
          color: '#00e676',
          fontWeight: 700,
          fontFamily: "'Courier New', monospace",
          whiteSpace: 'nowrap',
        }}>
          {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
        </span>
        <button className="opw-btn-disconnect" onClick={disconnect}>
          Disconnect
        </button>
      </div>
    )
  }

  return (
    <button className="opw-btn-connect" onClick={openConnectModal}>
      Connect OP_WALLET
    </button>
  )
}
