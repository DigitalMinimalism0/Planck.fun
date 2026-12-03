#!/usr/bin/env bash
# Runs a local validator (inside WSL) with pump.fun copied from mainnet and the Hohlraum program loaded.
# Usage: local-chain.sh <repo> <clone list> <hohlraum program id>      RPC for copying: SOLANA_RPC_URL
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
REPO="$1"; LIST="$2"; PROGRAM_ID="$3"
ARGS=()
while read -r kind key; do
  case "$kind" in
    program) ARGS+=(--clone-upgradeable-program "$key") ;;
    account) ARGS+=(--maybe-clone "$key") ;;
  esac
done < <(tr -d '\r' < "$LIST")
cd /root
exec solana-test-validator --reset --quiet --ledger /root/planck-ledger --url "$SOLANA_RPC_URL" "${ARGS[@]}" \
  --bpf-program "$PROGRAM_ID" "$REPO/target/deploy/hohlraum.so"
