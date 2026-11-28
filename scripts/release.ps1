# scripts/release.ps1
# One release for the whole framework:
#   1. checks the tree is clean and the tag is free
#   2. bumps every package and the CLI template version
#   3. builds and verifies exports (scripts/build.mjs)
#   4. commits, tags vX.Y.Z, and pushes the monorepo
#   5. optionally publishes to npm (-Npm)
#   6. optionally pushes each split repository (-Repos)
#   7. creates a GitHub release with generated notes, for the monorepo and each package
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Version 0.2.0 -DryRun
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Version 0.2.0 -Npm -Repos

param(
  [Parameter(Mandatory)][string]$Version,
  [string]$Scope = "@kiln-js",
  [string]$Org = "kiln-js",
  [switch]$Npm,
  [switch]$Repos,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false
Set-Location $root

$tag = "v$Version"
$packages = @("core", "server", "testing", "db", "images", "auth", "client", "md", "vite-plugin", "adapter-vercel", "cli")

function Step([string]$message) { Write-Host "`n==> $message" -ForegroundColor Cyan }
function Note([string]$message) { Write-Host "    $message" -ForegroundColor DarkGray }

function Run([string]$exe, [string[]]$argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { throw "$exe $($argList -join ' ') failed with exit code $LASTEXITCODE" }
}

function Quiet([string]$command) {
  cmd /c "$command >nul 2>&1"
  return ($LASTEXITCODE -eq 0)
}

# ---- Checks -----------------------------------------------------------------

Step "Checking the release"
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 0.2.0, got '$Version'" }

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne "main") { throw "Release from main. You are on '$branch'." }

$dirty = git status --porcelain
if ($dirty) { throw "Commit or stash these changes first:`n$dirty" }

if (Quiet "git rev-parse -q --verify refs/tags/$tag") { throw "Tag $tag already exists. Choose a new version." }
if (-not (Quiet "gh auth status")) { throw "Not logged in to GitHub. Run: gh auth login" }
if ($Npm -and -not (Quiet "npm whoami")) { throw "Not logged in to npm. Run: npm login" }
Note "branch main, clean tree, tag $tag is free"

if ($DryRun) {
  Write-Host "`nDry run. Would release $tag with:" -ForegroundColor Yellow
  Write-Host "  bump $($packages.Count) packages and the CLI template"
  Write-Host "  build and verify exports"
  Write-Host "  commit, tag $tag, push $branch and the tag"
  if ($Npm) { Write-Host "  publish to npm under $Scope" }
  if ($Repos) { Write-Host "  push split repositories under github.com/$Org" }
  Write-Host "  create GitHub releases for the monorepo and each package"
  exit 0
}

# ---- Version bump -----------------------------------------------------------

Step "Bumping to $Version"
foreach ($p in $packages) {
  $file = Join-Path $root "packages\$p\package.json"
  $text = [System.IO.File]::ReadAllText($file)
  $updated = [regex]::Replace($text, '"version":\s*"[^"]+"', "`"version`": `"$Version`"", 1)
  [System.IO.File]::WriteAllText($file, $updated, $utf8)
}

$template = Join-Path $root "packages\cli\src\templates.ts"
$templateText = [System.IO.File]::ReadAllText($template)
$templateText = $templateText -replace 'KILN_VERSION = "[^"]+"', "KILN_VERSION = `"$Version`""
[System.IO.File]::WriteAllText($template, $templateText, $utf8)
Note "updated $($packages.Count) package.json files and KILN_VERSION"

# ---- Build and verify -------------------------------------------------------

Step "Building and verifying exports"
Run "node" @("scripts/build.mjs")

# ---- Commit, tag, push ------------------------------------------------------

Step "Committing and tagging $tag"
Run "git" @("add", "-A")
Run "git" @("commit", "-m", "release: $tag")
Run "git" @("tag", "-a", $tag, "-m", "Kiln $tag")
Run "git" @("push", "origin", $branch)
Run "git" @("push", "origin", $tag)

# ---- npm --------------------------------------------------------------------

if ($Npm) {
  Step "Publishing to npm"
  Run "powershell" @("-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "scripts\publish-npmjs.ps1"), "-Scope", $Scope)
}

# ---- Split repositories -----------------------------------------------------

if ($Repos) {
  Step "Pushing split repositories"
  Run "powershell" @("-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "scripts\publish-repo.ps1"))
}

# ---- GitHub releases --------------------------------------------------------

Step "Creating GitHub releases"
if (Quiet "gh release view $tag --repo $Org/kiln") {
  Note "$Org/kiln already has $tag"
} else {
  Run "gh" @("release", "create", $tag, "--repo", "$Org/kiln", "--title", "Kiln $tag", "--generate-notes")
  Note "$Org/kiln $tag"
}

if ($Repos) {
  foreach ($p in $packages) {
    $repo = "$Org/$p"
    if (Quiet "gh release view $tag --repo $repo") {
      Note "$repo already has $tag"
      continue
    }
    Run "gh" @("release", "create", $tag, "--repo", $repo, "--target", "main", "--title", "$p $tag", "--generate-notes")
    Note "$repo $tag"
  }
}

Step "Released $tag"