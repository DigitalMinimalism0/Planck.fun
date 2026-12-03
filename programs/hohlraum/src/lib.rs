//! Hohlraum: vaults that only a WOTS one-time signature can open.
//!
//! The vault address is derived from `vault_id`, the hash of a WOTS public key. The owner signs
//! (recipient, mint, amount, next vault) once. Everything the vault holds beyond `amount` can only
//! go to the next vault, which the same signature names. There is no admin, no pause and no fee.

#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::{self, get_associated_token_address_with_program_id, AssociatedToken},
    token_2022::spl_token_2022::onchain::invoke_transfer_checked,
    token_interface::{spl_token_2022::state::AccountState, Mint, TokenAccount, TokenInterface},
};

pub mod wots;

declare_id!("Gw6x745AsjGqVZNej29oifea7tQ8AnNMj8gY1g2BxdXr");

#[constant]
pub const VAULT_SEED: &[u8] = b"hohlraum";
#[constant]
pub const BUFFER_SEED: &[u8] = b"buffer";
/// Seconds between the completion of a buffer and the moment its payment may be skipped.
#[constant]
pub const SKIP_DELAY: i64 = 7 * 24 * 3600;

#[program]
pub mod hohlraum {
    use super::*;

    /// Creates the vault account. Anyone may call it. SOL already on the address stays there.
    pub fn open(ctx: Context<Open>, vault_id: [u8; 32]) -> Result<()> {
        ctx.accounts.vault.set_inner(Vault {
            vault_id,
            state: VaultState::Active,
            next: [0; 32],
            bump: ctx.bumps.vault,
        });
        Ok(())
    }

    /// Starts a buffer that will hold the signature and its parameters.
    pub fn init_buffer(
        ctx: Context<InitBuffer>,
        recipient: Pubkey,
        mint: Pubkey,
        amount: u64,
        next: [u8; 32],
    ) -> Result<()> {
        let vault = &ctx.accounts.vault;
        require!(vault.state == VaultState::Active, HohlraumError::NotActive);
        require!(next != vault.vault_id, HohlraumError::NextIsSelf);
        require_keys_neq!(recipient, vault.key(), HohlraumError::BadRecipient);
        // The buffer is closed at the end of a withdrawal, so SOL sent to it would go to its payer.
        require_keys_neq!(recipient, ctx.accounts.buffer.key(), HohlraumError::BadRecipient);

        let mut b = ctx.accounts.buffer.load_init()?;
        b.vault = vault.key();
        b.payer = ctx.accounts.payer.key();
        b.recipient = recipient;
        b.mint = mint;
        b.next = next;
        b.amount = amount;
        b.bump = ctx.bumps.buffer;
        Ok(())
    }

    /// Appends part of the signature. Bytes on chain never change: they are the public record that
    /// this vault has signed. Writing the same bytes again is allowed, so retries are safe.
    pub fn write_chunk(ctx: Context<WriteChunk>, offset: u16, bytes: Vec<u8>) -> Result<()> {
        let mut b = ctx.accounts.buffer.load_mut()?;
        let start = offset as usize;
        let end = start + bytes.len();
        let written = b.written as usize;
        require!(start <= written, HohlraumError::Gap);
        require!(end <= wots::PAYLOAD_LEN, HohlraumError::TooLong);
        let same = end.min(written) - start;
        require!(b.sig[start..start + same] == bytes[..same], HohlraumError::Mismatch);
        if end > written {
            b.sig[written..end].copy_from_slice(&bytes[same..]);
            b.written = end as u16;
            if end == wots::PAYLOAD_LEN {
                // Happens once. Zero means "not complete", so the clock must be past it.
                let now = Clock::get()?.unix_timestamp;
                require!(now > 0, HohlraumError::BadClock);
                b.completed_at = now;
            }
        }
        Ok(())
    }

    /// Pays `amount` lamports to the recipient and the rest to the next vault. Any signer may call it.
    pub fn withdraw_sol(ctx: Context<WithdrawSol>) -> Result<()> {
        let a = ctx.accounts;
        let order = authorize(&mut a.vault, &a.buffer, Some(Pubkey::default()))?;
        require_keys_eq!(a.recipient.key(), order.recipient, HohlraumError::BadRecipient);
        require_keys_eq!(a.next_vault.key(), vault_address(&order.next), HohlraumError::BadNext);

        let vault = a.vault.to_account_info();
        require!(order.amount <= spendable(&vault)?, HohlraumError::InsufficientFunds);
        move_lamports(&vault, &a.recipient, order.amount)?;
        sweep_sol(&vault, &a.next_vault)
    }

    /// Pays `amount` of a token to the recipient, the rest of that token and the SOL to the next vault.
    pub fn withdraw_token<'info>(
        ctx: Context<'_, '_, '_, 'info, WithdrawToken<'info>>,
    ) -> Result<()> {
        let a = ctx.accounts;
        let order = authorize(&mut a.vault, &a.buffer, Some(a.mint.key()))?;
        require_keys_eq!(a.recipient.key(), order.recipient, HohlraumError::BadRecipient);
        require_keys_eq!(a.next_vault.key(), vault_address(&order.next), HohlraumError::BadNext);
        // Store the tombstone before the first CPI.
        a.vault.exit(&crate::ID)?;

        let held = a.vault_ata.amount;
        require!(order.amount <= held, HohlraumError::InsufficientFunds);

        let tokens = TokenMover {
            vault: &a.vault,
            mint: &a.mint,
            from: a.vault_ata.to_account_info(),
            executor: a.executor.to_account_info(),
            token_program: a.token_program.to_account_info(),
            ata_program: a.associated_token_program.to_account_info(),
            system_program: a.system_program.to_account_info(),
            extra: ctx.remaining_accounts,
        };
        if order.amount > 0 {
            tokens.create_ata(&a.recipient, &a.recipient_ata)?;
            tokens.transfer(&a.recipient_ata, order.amount)?;
        }
        a.vault_ata.reload()?;
        let rest = a.vault_ata.amount;
        if rest > 0 {
            tokens.create_ata(&a.next_vault, &a.next_ata)?;
            // Some Token-2022 mints freeze every new account. The rest then waits in the tombstone
            // for forward_token, so that the recipient is still paid.
            if !is_frozen(&a.next_ata)? {
                tokens.transfer(&a.next_ata, rest)?;
            }
        }
        sweep_sol(&a.vault.to_account_info(), &a.next_vault)
    }

    /// Gives up on a signed payment that could not be made for SKIP_DELAY seconds, for example
    /// because the token is frozen. Nobody is paid. The vault becomes a tombstone and everything
    /// in it can move on to the signed next vault. Any signer may call it. The delay protects
    /// payments that do work: anyone can execute those first.
    pub fn skip(ctx: Context<Skip>) -> Result<()> {
        let a = ctx.accounts;
        let completed_at = a.buffer.load()?.completed_at;
        require!(completed_at > 0, HohlraumError::Incomplete);
        let ready_at = completed_at.checked_add(SKIP_DELAY).ok_or(HohlraumError::TooEarly)?;
        require!(Clock::get()?.unix_timestamp >= ready_at, HohlraumError::TooEarly);

        let order = authorize(&mut a.vault, &a.buffer, None)?;
        require_keys_eq!(a.next_vault.key(), vault_address(&order.next), HohlraumError::BadNext);
        sweep_sol(&a.vault.to_account_info(), &a.next_vault)
    }

    /// Moves SOL left in a tombstone to its next vault. Any signer may call it.
    pub fn forward_sol(ctx: Context<ForwardSol>) -> Result<()> {
        let a = ctx.accounts;
        let vault = a.vault.to_account_info();
        let left = spendable(&vault)?;
        require!(left > 0, HohlraumError::NothingToForward);
        require!(
            a.next_vault.lamports().saturating_add(left) >= Rent::get()?.minimum_balance(0),
            HohlraumError::BelowRent
        );
        move_lamports(&vault, &a.next_vault, left)
    }

    /// Moves the full balance of a token left in a tombstone to its next vault. Any signer may call it.
    pub fn forward_token<'info>(
        ctx: Context<'_, '_, '_, 'info, ForwardToken<'info>>,
    ) -> Result<()> {
        let a = ctx.accounts;
        let amount = a.vault_ata.amount;
        require!(amount > 0, HohlraumError::NothingToForward);
        let tokens = TokenMover {
            vault: &a.vault,
            mint: &a.mint,
            from: a.vault_ata.to_account_info(),
            executor: a.executor.to_account_info(),
            token_program: a.token_program.to_account_info(),
            ata_program: a.associated_token_program.to_account_info(),
            system_program: a.system_program.to_account_info(),
            extra: ctx.remaining_accounts,
        };
        tokens.create_ata(&a.next_vault, &a.next_ata)?;
        tokens.transfer(&a.next_ata, amount)
    }

    /// Closes a buffer. Allowed while nothing is written, or once the vault is a tombstone.
    pub fn cancel_buffer(ctx: Context<CancelBuffer>) -> Result<()> {
        let written = ctx.accounts.buffer.load()?.written;
        require!(
            written == 0 || ctx.accounts.vault.state == VaultState::Tombstone,
            HohlraumError::BufferInUse
        );
        Ok(())
    }
}

// ------------------------------------------------------------------ shared logic

/// The signed parameters, copied out of the buffer.
struct Order {
    recipient: Pubkey,
    next: [u8; 32],
    amount: u64,
}

/// The only gate. Checks the signature against the buffer and turns the vault into a tombstone.
/// `mint` is what the caller is about to pay out; it must be the mint that was signed.
/// Only `skip`, which pays nothing out, passes None.
fn authorize(
    vault: &mut Account<Vault>,
    buffer: &AccountLoader<Buffer>,
    mint: Option<Pubkey>,
) -> Result<Order> {
    require!(vault.state == VaultState::Active, HohlraumError::NotActive);
    let b = buffer.load()?;
    require!(b.written as usize == wots::PAYLOAD_LEN, HohlraumError::Incomplete);
    if let Some(mint) = mint {
        require_keys_eq!(b.mint, mint, HohlraumError::WrongMint);
    }

    let digest = wots::withdraw_digest(
        &crate::ID.to_bytes(),
        &vault.key().to_bytes(),
        &b.recipient.to_bytes(),
        &b.mint.to_bytes(),
        b.amount,
        &b.next,
    );
    let recovered = wots::recover_vault_id(&b.sig, &digest);
    require!(recovered == vault.vault_id, HohlraumError::BadSignature);
    require_keys_eq!(vault.key(), vault_address(&recovered), HohlraumError::BadSignature);

    vault.state = VaultState::Tombstone;
    vault.next = b.next;
    Ok(Order { recipient: b.recipient, next: b.next, amount: b.amount })
}

fn vault_address(vault_id: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[VAULT_SEED, vault_id], &crate::ID).0
}

/// Lamports above the vault account's own rent minimum.
fn spendable(vault: &AccountInfo) -> Result<u64> {
    let keep = Rent::get()?.minimum_balance(vault.data_len());
    Ok(vault.lamports().saturating_sub(keep))
}

fn move_lamports(from: &AccountInfo, to: &AccountInfo, amount: u64) -> Result<()> {
    from.sub_lamports(amount)?;
    to.add_lamports(amount)?;
    Ok(())
}

/// Sends the leftover SOL to the next vault, unless that would leave it below the rent minimum.
fn sweep_sol(vault: &AccountInfo, next: &AccountInfo) -> Result<()> {
    let left = spendable(vault)?;
    let after = next.lamports().saturating_add(left);
    if left == 0 || after < Rent::get()?.minimum_balance(0) {
        return Ok(());
    }
    move_lamports(vault, next, left)
}

fn is_frozen(token_account: &AccountInfo) -> Result<bool> {
    let data = token_account.try_borrow_data()?;
    let account = TokenAccount::try_deserialize(&mut &data[..])?;
    Ok(account.state == AccountState::Frozen)
}

/// Moves tokens out of a vault's associated token account, with the vault as authority.
struct TokenMover<'a, 'info> {
    vault: &'a Account<'info, Vault>,
    mint: &'a InterfaceAccount<'info, Mint>,
    from: AccountInfo<'info>,
    executor: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    ata_program: AccountInfo<'info>,
    system_program: AccountInfo<'info>,
    /// Extra accounts of a transfer hook, if the mint has one.
    extra: &'a [AccountInfo<'info>],
}

impl<'info> TokenMover<'_, 'info> {
    /// Creates the owner's associated token account if it is missing. The address is checked here,
    /// and the ATA program also checks that the owner was not changed.
    fn create_ata(&self, owner: &AccountInfo<'info>, ata: &AccountInfo<'info>) -> Result<()> {
        let expected = get_associated_token_address_with_program_id(
            owner.key,
            &self.mint.key(),
            self.token_program.key,
        );
        require_keys_eq!(*ata.key, expected, HohlraumError::BadTokenAccount);
        associated_token::create_idempotent(CpiContext::new(
            self.ata_program.clone(),
            associated_token::Create {
                payer: self.executor.clone(),
                associated_token: ata.clone(),
                authority: owner.clone(),
                mint: self.mint.to_account_info(),
                system_program: self.system_program.clone(),
                token_program: self.token_program.clone(),
            },
        ))
    }

    fn transfer(&self, to: &AccountInfo<'info>, amount: u64) -> Result<()> {
        let seeds: &[&[u8]] = &[VAULT_SEED, &self.vault.vault_id, &[self.vault.bump]];
        invoke_transfer_checked(
            self.token_program.key,
            self.from.clone(),
            self.mint.to_account_info(),
            to.clone(),
            self.vault.to_account_info(),
            self.extra,
            amount,
            self.mint.decimals,
            &[seeds],
        )?;
        Ok(())
    }
}

// ------------------------------------------------------------------ accounts

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum VaultState {
    Active,
    Tombstone,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub vault_id: [u8; 32],
    pub state: VaultState,
    /// The next vault's id. Zero until the vault becomes a tombstone.
    pub next: [u8; 32],
    pub bump: u8,
}

/// `vault` sits at byte 8 of the account, so buffers of a vault can be found with memcmp.
#[account(zero_copy)]
pub struct Buffer {
    pub vault: Pubkey,
    pub payer: Pubkey,
    pub recipient: Pubkey,
    /// Zero for SOL.
    pub mint: Pubkey,
    pub next: [u8; 32],
    pub amount: u64,
    /// Unix time at which the last byte was written. Zero until then, never changed afterwards.
    pub completed_at: i64,
    pub written: u16,
    pub bump: u8,
    pub _pad: [u8; 5],
    pub sig: [u8; 2176],
}

const _: () = assert!(wots::PAYLOAD_LEN == 2176);

#[derive(Accounts)]
#[instruction(vault_id: [u8; 32])]
pub struct Open<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + Vault::INIT_SPACE, seeds = [VAULT_SEED, &vault_id], bump)]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitBuffer<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub vault: Account<'info, Vault>,
    #[account(
        init, payer = payer, space = 8 + std::mem::size_of::<Buffer>(),
        seeds = [BUFFER_SEED, vault.key().as_ref(), payer.key().as_ref()], bump
    )]
    pub buffer: AccountLoader<'info, Buffer>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WriteChunk<'info> {
    pub payer: Signer<'info>,
    #[account(mut, has_one = payer)]
    pub buffer: AccountLoader<'info, Buffer>,
}

#[derive(Accounts)]
pub struct WithdrawSol<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED, &vault.vault_id], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, close = payer, has_one = vault, has_one = payer)]
    pub buffer: AccountLoader<'info, Buffer>,
    /// CHECK: must equal buffer.payer; only receives the buffer rent.
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
    /// CHECK: compared with the signed recipient in the handler.
    #[account(mut)]
    pub recipient: UncheckedAccount<'info>,
    /// CHECK: compared with the PDA of the signed next vault id in the handler.
    #[account(mut)]
    pub next_vault: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WithdrawToken<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED, &vault.vault_id], bump = vault.bump)]
    pub vault: Box<Account<'info, Vault>>,
    #[account(mut, close = payer, has_one = vault, has_one = payer)]
    pub buffer: AccountLoader<'info, Buffer>,
    /// CHECK: must equal buffer.payer; only receives the buffer rent.
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
    /// CHECK: compared with the signed recipient in the handler.
    pub recipient: UncheckedAccount<'info>,
    /// CHECK: compared with the PDA of the signed next vault id in the handler.
    #[account(mut)]
    pub next_vault: UncheckedAccount<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault,
        associated_token::token_program = token_program
    )]
    pub vault_ata: Box<InterfaceAccount<'info, TokenAccount>>,
    /// CHECK: address checked in create_ata before any transfer to it.
    #[account(mut)]
    pub recipient_ata: UncheckedAccount<'info>,
    /// CHECK: address checked in create_ata before any transfer to it.
    #[account(mut)]
    pub next_ata: UncheckedAccount<'info>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Skip<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(mut, seeds = [VAULT_SEED, &vault.vault_id], bump = vault.bump)]
    pub vault: Account<'info, Vault>,
    #[account(mut, close = payer, has_one = vault, has_one = payer)]
    pub buffer: AccountLoader<'info, Buffer>,
    /// CHECK: must equal buffer.payer; only receives the buffer rent.
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
    /// CHECK: compared with the PDA of the signed next vault id in the handler.
    #[account(mut)]
    pub next_vault: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ForwardSol<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(
        mut, seeds = [VAULT_SEED, &vault.vault_id], bump = vault.bump,
        constraint = vault.state == VaultState::Tombstone @ HohlraumError::NotTombstone
    )]
    pub vault: Account<'info, Vault>,
    /// CHECK: the seeds fix this to the PDA of vault.next.
    #[account(mut, seeds = [VAULT_SEED, &vault.next], bump)]
    pub next_vault: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ForwardToken<'info> {
    #[account(mut)]
    pub executor: Signer<'info>,
    #[account(
        seeds = [VAULT_SEED, &vault.vault_id], bump = vault.bump,
        constraint = vault.state == VaultState::Tombstone @ HohlraumError::NotTombstone
    )]
    pub vault: Box<Account<'info, Vault>>,
    /// CHECK: the seeds fix this to the PDA of vault.next.
    #[account(seeds = [VAULT_SEED, &vault.next], bump)]
    pub next_vault: UncheckedAccount<'info>,
    #[account(mint::token_program = token_program)]
    pub mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault,
        associated_token::token_program = token_program
    )]
    pub vault_ata: Box<InterfaceAccount<'info, TokenAccount>>,
    /// CHECK: address checked in create_ata before any transfer to it.
    #[account(mut)]
    pub next_ata: UncheckedAccount<'info>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelBuffer<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    pub vault: Account<'info, Vault>,
    #[account(mut, close = payer, has_one = vault, has_one = payer)]
    pub buffer: AccountLoader<'info, Buffer>,
}

#[error_code]
pub enum HohlraumError {
    #[msg("The vault is not active")]
    NotActive,
    #[msg("The vault is not a tombstone")]
    NotTombstone,
    #[msg("The next vault must be a different vault")]
    NextIsSelf,
    #[msg("This recipient is not allowed or does not match the signed one")]
    BadRecipient,
    #[msg("The chunk would leave a gap")]
    Gap,
    #[msg("The chunk goes past the end of the signature")]
    TooLong,
    #[msg("The signature is not fully written")]
    Incomplete,
    #[msg("The signature does not open this vault")]
    BadSignature,
    #[msg("The mint does not match the signed one")]
    WrongMint,
    #[msg("The next vault account does not match the signed one")]
    BadNext,
    #[msg("The vault holds less than the signed amount")]
    InsufficientFunds,
    #[msg("This is not the associated token account")]
    BadTokenAccount,
    #[msg("There is nothing to forward")]
    NothingToForward,
    #[msg("The target would stay below the rent minimum")]
    BelowRent,
    #[msg("The buffer holds signature bytes and its vault is still active")]
    BufferInUse,
    #[msg("Bytes that are already written cannot be changed")]
    Mismatch,
    #[msg("The payment can be skipped 7 days after the buffer was completed")]
    TooEarly,
    #[msg("The cluster clock is not set")]
    BadClock,
}
