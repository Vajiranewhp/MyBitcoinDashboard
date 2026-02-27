import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WalletConnectProvider } from '@btc-vision/walletconnect'
import WalletButton from './WalletButton'
import './txHistory'   // registers window.__fetchTxHistory for vanilla JS

// Mount the wallet button React tree into the nav slot.
// The rest of the dashboard stays as vanilla JS in index.html.
const root = document.getElementById('wallet-root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      <WalletConnectProvider theme="dark">
        <WalletButton />
      </WalletConnectProvider>
    </StrictMode>,
  )
}
