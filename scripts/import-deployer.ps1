# Puts the deployer's private key into a Solana CLI keypair file inside WSL, outside this repository.
#   pwsh -NoProfile -File scripts/import-deployer.ps1
#   pwsh -NoProfile -File scripts/import-deployer.ps1 -Name planck-deployer-2.json    (another file name, for a second wallet)
#   pwsh -NoProfile -File scripts/import-deployer.ps1 -SelfTest    (uses a throwaway key and removes it)
# The key is typed or pasted at a hidden prompt. It is never printed, never on a command line, never in the project.
# Accepts what wallets export: base58 (Phantom, Solflare, Backpack) or a [1,2,...] list of 64 numbers.
param([switch]$SelfTest, [ValidatePattern('^[A-Za-z0-9._-]+\.json$')][string]$Name = 'planck-deployer.json')
$ErrorActionPreference = 'Stop'
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$distro = if ($env:WSL_DISTRO) { $env:WSL_DISTRO } else { 'Ubuntu-24.04' }
$alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
$bin = '/root/.local/share/solana/install/active_release/bin'

function Invoke-Wsl([string]$script) { wsl.exe -d $distro -u root --exec bash -c $script }

function ConvertTo-KeyBytes([string]$text) {
  $t = $text.Trim()
  if ($t.StartsWith('[')) { $b = [byte[]]($t.Trim('[', ']') -split ',' | ForEach-Object { [byte]$_.Trim() }) }
  else {
    $n = [Numerics.BigInteger]::Zero
    foreach ($c in $t.ToCharArray()) { $i = $alphabet.IndexOf($c); if ($i -lt 0) { throw 'This is not a Solana private key: it has a character that base58 does not use.' }; $n = $n * 58 + $i }
    $raw = $n.ToByteArray($true, $true)
    $zeros = 0; while ($zeros -lt $t.Length -and $t[$zeros] -eq '1') { $zeros++ }
    $b = [byte[]](([byte[]]::new($zeros)) + $raw)
  }
  if ($b.Length -ne 64) { throw "This key has $($b.Length) bytes. A Solana private key has 64. Was an address pasted by mistake?" }
  return , $b
}

# $path is a plain Linux path. The file is never overwritten.
function Save-Key([byte[]]$bytes, [string]$path) {
  $json = '[' + ($bytes -join ',') + ']'
  $json | wsl.exe -d $distro -u root --exec bash -c "umask 077; mkdir -p `$(dirname $path) && set -C && tr -d '\r\n' > $path"
  if ($LASTEXITCODE -ne 0) { throw "$path exists already or could not be written. Nothing was changed." }
  $address = (Invoke-Wsl "$bin/solana-keygen pubkey $path" | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $address -notmatch '^[1-9A-HJ-NP-Za-km-z]{32,44}$') { Invoke-Wsl "rm -f $path"; throw 'The key was not accepted. The file was removed again.' }
  return $address
}

if ($SelfTest) {
  $dir = (Invoke-Wsl 'mktemp -d' | Out-String).Trim()
  try {
    Invoke-Wsl "$bin/solana-keygen new --no-bip39-passphrase -s -o $dir/a.json > /dev/null"
    $want = (Invoke-Wsl "$bin/solana-keygen pubkey $dir/a.json" | Out-String).Trim()
    $list = (Invoke-Wsl "cat $dir/a.json" | Out-String).Trim()
    $bytes = ConvertTo-KeyBytes $list
    $n = [Numerics.BigInteger]::new($bytes, $true, $true); $b58 = ''
    while ($n -gt 0) { $b58 = $alphabet[[int]($n % 58)] + $b58; $n = [Numerics.BigInteger]::Divide($n, 58) }
    foreach ($x in $bytes) { if ($x -ne 0) { break }; $b58 = '1' + $b58 }
    $r = @(
      ((Save-Key (ConvertTo-KeyBytes $b58) "$dir/b.json") -eq $want),
      ((Save-Key (ConvertTo-KeyBytes $list) "$dir/c.json") -eq $want),
      $(try { $null = ConvertTo-KeyBytes $want; $false } catch { $true }),
      $(try { $null = Save-Key $bytes "$dir/b.json"; $false } catch { $true }),
      $(try { $bad = [byte[]]$bytes.Clone(); $bad[40] = $bad[40] -bxor 1; $null = Save-Key $bad "$dir/d.json"; $false } catch { $true }),
      ((Invoke-Wsl "stat -c %a $dir/b.json" | Out-String).Trim() -eq '600')
    )
    Write-Host "base58 $($r[0])  list $($r[1])  refuses an address $($r[2])  refuses to overwrite $($r[3])  refuses a damaged key $($r[4])  private file $($r[5])"
    if ($r -contains $false) { exit 1 }
  } finally { Invoke-Wsl "rm -rf $dir" }
  exit 0
}

$path = "/root/.config/solana/$Name"
try {
  Invoke-Wsl "test ! -e $path"
  if ($LASTEXITCODE -ne 0) { throw "$path exists already. Nothing was changed." }
  Write-Host '请粘贴部署钱包的私钥，然后按回车。输入时只显示星号。'
  $address = Save-Key (ConvertTo-KeyBytes (Read-Host -MaskInput '私钥')) $path
  Write-Host "已保存。部署钱包地址：$address"
  Write-Host '请核对：这个地址要和你钱包里显示的一样。'
} catch { Write-Host "没有保存：$($_.Exception.Message)"; exit 1 }
