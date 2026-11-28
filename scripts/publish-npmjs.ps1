# scripts/publish.ps1
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\publish.ps1 -DryRun
#   powershell -ExecutionPolicy Bypass -File scripts\publish.ps1 -Otp 123456
param(
  [string]$Scope = "@kiln-js",
  [string]$Otp,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false

# Dependencies first, so each package's dependencies exist on npm before it.
$packages = @("core", "vite-plugin", "server", "testing", "db", "images", "client", "adapter-vercel", "cli", "md", "auth")
$dirs = @{}
$meta = @{}

foreach ($p in $packages) {
  $dir = Join-Path $root "packages\$p"
  $raw = [System.IO.File]::ReadAllText((Join-Path $dir "package.json"))
  $json = $raw | ConvertFrom-Json
  $dirs[$p] = $dir
  $meta[$p] = [pscustomobject]@{ Name = $json.name; Version = $json.version }
}

# Map package name -> version, used to pin workspace ranges ("*") to real versions.
$versions = @{}
foreach ($p in $packages) { $versions[$meta[$p].Name] = $meta[$p].Version }

Write-Host "Building all packages" -ForegroundColor Cyan
Push-Location $root
try { bun run build; if ($LASTEXITCODE -ne 0) { throw "Build failed" } }
finally { Pop-Location }

foreach ($p in $packages) {
  $name = $meta[$p].Name
  $version = $meta[$p].Version
  $pkgPath = Join-Path $dirs[$p] "package.json"
  $original = [System.IO.File]::ReadAllText($pkgPath)

  # Skip versions already on npm, so reruns after a partial failure are safe.
    $existing = cmd /c "npm view $name@$version version 2>nul"
  if ($LASTEXITCODE -eq 0 -and $existing) {
    Write-Host "Skipping $name@$version (already published)" -ForegroundColor Yellow
    continue
  }

  try {
    # Pin "*" workspace links to exact ^versions for the published manifest.
    $pkg = $original | ConvertFrom-Json
    foreach ($section in @("dependencies", "peerDependencies")) {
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
    [System.IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 20), $utf8)

    $npmArgs = @("publish", "--access", "public")
    if ($Otp) { $npmArgs += "--otp=$Otp" }
    if ($DryRun) { $npmArgs += "--dry-run" }

    Write-Host "Publishing $name@$version" -ForegroundColor Cyan
    Push-Location $dirs[$p]
    try {
      npm @npmArgs
      if ($LASTEXITCODE -ne 0) { throw "npm publish failed for $name" }
    }
    finally { Pop-Location }
  }
  finally {
    # Always restore the workspace package.json, even if publish fails.
    [System.IO.File]::WriteAllText($pkgPath, $original, $utf8)
  }
}

if ($DryRun) {
  Write-Host "Dry run complete. Nothing was published." -ForegroundColor Green
} else {
  Write-Host "All packages published." -ForegroundColor Green
}