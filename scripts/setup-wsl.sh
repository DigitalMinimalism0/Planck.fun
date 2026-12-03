#!/usr/bin/env bash
# Installs the program toolchain inside WSL (Ubuntu 24.04). Safe to run again.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq build-essential pkg-config libssl-dev libudev-dev curl git bzip2 ca-certificates clang cmake rsync >/dev/null
command -v "$HOME/.cargo/bin/rustup" >/dev/null || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
command -v solana >/dev/null || sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
command -v avm >/dev/null || cargo install --git https://github.com/coral-xyz/anchor avm --tag v0.32.1 --locked
[ -x "$HOME/.avm/bin/anchor-0.32.1" ] || avm install 0.32.1 || cargo install --git https://github.com/coral-xyz/anchor anchor-cli --tag v0.32.1 --locked
avm use 0.32.1 || true
command -v solana-verify >/dev/null || cargo install solana-verify --locked
rustc -V; solana --version; cargo-build-sbf --version; anchor --version || true
