#!/usr/bin/env bash
# Runs inside Linux or WSL. Called by scripts/program.ts; not meant to be called by hand.
# The RPC address comes in through PLANCK_RPC. It goes into a private config file, because command
# lines are visible to other processes and the address may contain a key. Only solana-verify has no
# such file, so there the address is on the command line for a moment.
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:/usr/local/bin:/usr/bin:/bin"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/planck-target}"   # Linux disk: /mnt/d is slow
cd "$(dirname "$0")/.."
mkdir -p target/deploy target/idl
KEY=target/deploy/hohlraum-keypair.json

expand() { case "$1" in "~"*) echo "$HOME${1#\~}" ;; *) echo "$1" ;; esac; }

config() {
  umask 077
  CONF=$(mktemp)
  trap 'rm -f "$CONF"' EXIT
  printf -- '---\njson_rpc_url: "%s"\nwebsocket_url: ""\nkeypair_path: "%s"\naddress_labels: {}\ncommitment: confirmed\n' "$PLANCK_RPC" "${1:-}" > "$CONF"
}

case "$1" in
  build)
    cargo-build-sbf --manifest-path programs/hohlraum/Cargo.toml
    cp "$CARGO_TARGET_DIR/deploy/hohlraum.so" target/deploy/hohlraum.so
    anchor idl build -p hohlraum -o target/idl/hohlraum.json -t target/idl/hohlraum.ts
    cp target/idl/hohlraum.json target/idl/hohlraum.ts programs/hohlraum/idl/ ;;
  test)
    [ -f target/deploy/hohlraum.so ] || { echo "No target/deploy/hohlraum.so. Run the build first."; exit 1; }
    cargo-build-sbf --manifest-path programs/hohlraum/tests/noop-hook/Cargo.toml
    export NOOP_HOOK_SO="$CARGO_TARGET_DIR/deploy/noop_hook.so"
    shift
    cargo test -p hohlraum --tests -- "$@" ;;
  program-id) solana-keygen pubkey "$KEY" ;;
  pubkey) solana-keygen pubkey "$(expand "$2")" ;;
  has) command -v "$2" >/dev/null && echo yes || echo no ;;
  rpc)
    printf 'url = "%s"
' "$PLANCK_RPC" | curl -sS --max-time 30 -K - -H 'content-type: application/json' --data-binary "$2" ;;
  deploy)
    config "$(expand "$2")"
    # The buffer's key is kept in a file until the deploy is through, so a deploy that stopped goes on where it was.
    BUF=target/deploy/hohlraum-buffer.json
    [ -f "$BUF" ] || solana-keygen new --silent --no-bip39-passphrase -o "$BUF" >/dev/null
    solana -C "$CONF" program deploy --use-rpc --max-sign-attempts 200 target/deploy/hohlraum.so --program-id "$KEY" --buffer "$BUF" && rm -f "$BUF" ;;   # slow RPC plans need many rounds
  reclaim)
    config "$(expand "$2")"
    solana -C "$CONF" program close --buffers ;;
  finalize)
    config "$(expand "$3")"
    solana -C "$CONF" program set-upgrade-authority "$2" --final ;;
  local-hash) solana-verify get-executable-hash target/deploy/hohlraum.so ;;
  program-hash) solana-verify -u "$PLANCK_RPC" get-program-hash "$2" ;;
  *) echo "unknown command $1"; exit 1 ;;
esac
