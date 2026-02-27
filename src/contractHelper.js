/**
 * contractHelper.js
 * ─────────────────────────────────────────────────────────────────────
 * Thin bridge between the vanilla-JS index.html and the opnet SDK.
 * Imported dynamically by submitArticle() and _chainLoadArticles().
 *
 * Usage (from index.html):
 *   const { getContract } = await import('/src/contractHelper.js');
 *   const contract = getContract(address, provider);
 *   const sim      = await contract.postArticle(calldataBytes);
 *   const tx       = await contract.sendTransaction(sim, { signer: null, mldsaSigner: null });
 */

import { getContract as _getContract } from 'opnet';

/**
 * Returns an opnet contract instance for BlockMindsContract.
 *
 * @param {string}           address  - Deployed contract address (opt1… or 0x…)
 * @param {JSONRpcProvider}  provider - opnet provider instance
 */
export function getContract(address, provider) {
    return _getContract(address, provider);
}
