# scripts/publish-npmjs.ps1
# Publishes every package under packages/ to npm, dependencies first.
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\publish-npmjs.ps1 -DryRun
#   powershell -ExecutionPolicy Bypass -File scripts\publish-npmjs.ps1 -Otp 123456
#   powershell -ExecutionPolicy Bypass -File scripts\publish-npmjs.ps1 -Only core,cache
#   powershell -ExecutionPolicy Bypass -File scripts\publish-npmjs.ps1 -SkipBuild -SkipCheck
#
# -SkipBuild reuses an existing dist/ folder, and -SkipCheck skips the
# "already published" lookups. Both save time when a one-time password is
# about to expire.
#
# Prerelease versions (for example 0.2.0-hotfix) are published under a matching
# dist-tag ("hotfix", or "next" when the identifier is numeric), never "latest".
# One-time passwords expire after about 30 seconds. If publishing a long list
# fails on OTP, rerun with a fresh code: packages already on npm are skipped.
param(
  [string]$Scope = "@kiln-js",
  [string]$Otp,
  [string[]]$Only,
  [switch]$DryRun,
  [switch]$SkipBuild,
  [switch]$SkipCheck
)

$ErrorActionPreference = "Stop"

$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false

# Folder names in packages/. Dependencies first, so each package's
# dependencies exist on npm before it. Keep in sync with release.ps1.
$allPackages = @(
  "core",
  "vite-plugin",
  "server",
  "testing",
  "db",
  "image",
  "cache",
  "client",
  "adapter-vercel",
  "adapter-bun",
  "adapter-node",
  "cli",
  "md",
  "auth"
)

$packages = @()
$dirs = @{}
$meta = @{}

foreach ($p in $allPackages) {
  $dir = Join-Path $root "packages\$p"
  $manifest = Join-Path $dir "package.json"
  if (-not (Test-Path $manifest)) {
    Write-Warning "packages/$p not found, skipping"
    continue
  }
  $json = [System.IO.File]::ReadAllText($manifest) | ConvertFrom-Json
  if ($json.private -eq $true) {
    Write-Host "Skipping $($json.name) (private)" -ForegroundColor Yellow
    continue
  }
  $packages += $p
  $dirs[$p] = $dir
  $meta[$p] = [pscustomobject]@{ Name = $json.name; Version = $json.version }
}

if ($Only) {
  $unknown = @($Only | Where-Object { $packages -notcontains $_ })
  if ($unknown.Count -gt 0) { throw "Unknown package(s) for -Only: $($unknown -join ', ')" }
}

# Map package name -> version, used to pin workspace ranges ("*") to real versions.
# Built from ALL packages, so -Only still pins dependencies correctly.
$versions = @{}
foreach ($p in $packages) { $versions[$meta[$p].Name] = $meta[$p].Version }

if (-not $DryRun) {
  cmd /c "npm whoami >nul 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Not logged in to npm. Run: npm login" }
}

if (-not $SkipBuild) {
  Write-Host "Building all packages" -ForegroundColor Cyan
  Push-Location $root
  try {
    bun run build
    if ($LASTEXITCODE -ne 0) { throw "b" }
  }
  finally { Pop-Location }
} else {
  Write-Host "Skipping build (-SkipBuild)" -ForegroundColor Yellow
}

$published = 0
foreach ($p in $packages) {
  if ($Only -and $Only -notcontains $p) { continue }

  $name = $meta[$p].Name
  $version = $meta[$p].Version
  $pkgPath = Join-Path $dirs[$p] "package.json"

  if (-not (Test-Path (Join-Path $dirs[$p] "dist"))) {
    throw "$name has no dist/ folder. The build did not produce it."
  }

  # Skip versions already on npm, so reruns after a partial failure are safe.
  # -SkipCheck is for a first publish where nothing is on npm yet: the lookups
  # would otherwise use up most of the OTP window.
  if (-not $SkipCheck) {
    $existing = cmd /c "npm view $name@$version version 2>nul"
    if ($LASTEXITCODE -eq 0 -and $existing) {
      Write-Host "Skipping $name@$version (already published)" -ForegroundColor Yellow
      continue
    }
  }

  $original = [System.IO.File]::ReadAllText($pkgPath)
  try {
    # Pin "*" workspace links to exact ^versions for the published manifest.
    $pkg = $original | ConvertFrom-Json
    foreach ($section in @("dependencies", "peerDependencies", "optionalDependencies")) {
      $deps = $pkg.$section
      if (-not $deps) { continue }
      foreach ($prop in @($deps.PSObject.Properties)) {
        if ($prop.Name.StartsWith("$Scope/") -and $prop.Value -eq "*") {
          $depVersion = $versions[$prop.Name]
          if (-not $depVersion) { throw "No local version for $($prop.Name)" }
          $prop.Value = "^$depVersion"
        }
      }
    }
    [System.IO.File]::WriteAllText($pkgPath, (($pkg | ConvertTo-Json -Depth 20) + "`n"), $utf8)

    $npmArgs = @("publish", "--access", "public")

    # Prereleases must not take the "latest" tag.
    if ($version -match '^\d+\.\d+\.\d+-([0-9A-Za-z-]+)') {
      $distTag = $Matches[1]
      if ($distTag -match '^\d+$') { $distTag = "next" }
      $npmArgs += @("--tag", $distTag)
    }
    if ($Otp) { $npmArgs += "--otp=$Otp" }
    if ($DryRun) { $npmArgs += "--dry-run" }

    Write-Host "Publishing $name@$version" -ForegroundColor Cyan
    Push-Location $dirs[$p]
    try {
      npm @npmArgs
      if ($LASTEXITCODE -ne 0) { throw "npm publish failed for $name" }
    }
    finally { Pop-Location }
    $published++
  }
  finally {
    # Always restore the workspace package.json, even if publish fails.
    [System.IO.File]::WriteAllText($pkgPath, $original, $utf8)
  }
}

if ($DryRun) {
  Write-Host "Dry run complete. Nothing was published." -ForegroundColor Green
} else {
  Write-Host "Done. Published $published package(s)." -ForegroundColor Green
}