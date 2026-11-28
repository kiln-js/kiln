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
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Version 0.3.0-beta.1 -Npm -Otp 123456
#
# Note: if -Repos is used, each split repository also has a workflow that
# publishes to npm when a v* tag appears. Do not combine -Npm and -Repos unless
# you want that workflow to run too (it will fail harmlessly on versions that
# are already on npm).

param(
  [Parameter(Mandatory)][string]$Version,
  [string]$Scope = "@kiln-js",
  [string]$Org = "kiln-js",
  [string]$Otp,
  [switch]$Npm,
  [switch]$Repos,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false
Set-Location $root

$tag = "v$Version"
$isPrerelease = $Version.Contains("-")

# Folder names in packages/. Dependencies first. Keep in sync with publish-repo.ps1 and publish-npmjs.ps1.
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

# Release bodies come from CHANGELOG.md, so the notes match what the source
# download ships. --generate-notes cannot see the split repositories' history
# after a force push.
$changelogPath = Join-Path $root "CHANGELOG.md"
$changelogText = if (Test-Path $changelogPath) { [System.IO.File]::ReadAllText($changelogPath) } else { "" }

function Get-ReleaseNotes([string]$version, [string]$name) {
  $escaped = [regex]::Escape($version)
  $pattern = "(?ms)^##\s*\[?$escaped\]?(?=\s|$)[^\r\n]*\r?\n.*?(?=^##\s|\z)"
  $match = [regex]::Match($changelogText, $pattern)
  $section = if ($match.Success) {
    $match.Value.Trim()
  } else {
    "See CHANGELOG.md for the changes in $version."
  }

  return @(
    "## $name $version",
    "",
    "Part of the Kiln $version release. Full notes are in [CHANGELOG.md](CHANGELOG.md).",
    "",
    $section
  ) -join "`n"
}

function Write-ReleaseNotesFile([string]$version, [string]$name) {
  $file = Join-Path $env:TEMP "kiln-$($name.Replace('/', '-'))-$version-notes.md"
  [System.IO.File]::WriteAllText($file, ((Get-ReleaseNotes $version $name) + "`n"), $utf8)
  return $file
}

# ---- Checks -----------------------------------------------------------------

Step "Checking the release"
if ($Version -notmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z][0-9A-Za-z.-]*)?$') {
  throw "Version must look like 0.2.0 or 0.2.0-beta.1, got '$Version'"
}

# Only release packages that exist in this checkout.
$packages = @()
foreach ($p in $allPackages) {
  if (Test-Path (Join-Path $root "packages\$p\package.json")) {
    $packages += $p
  } else {
    Write-Warning "packages/$p not found, skipping"
  }
}
if ($packages.Count -eq 0) { throw "No packages found in packages/" }

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne "main") { throw "Release from main. You are on '$branch'." }

$dirty = git status --porcelain
if ($dirty) { throw "Commit or stash these changes first:`n$dirty" }

if (Quiet "git rev-parse -q --verify refs/tags/$tag") { throw "Tag $tag already exists. Choose a new version." }
if (-not (Quiet "gh auth status")) { throw "Not logged in to GitHub. Run: gh auth login" }
if ($Npm -and -not (Quiet "npm whoami")) { throw "Not logged in to npm. Run: npm login" }
Note "branch main, clean tree, tag $tag is free, $($packages.Count) packages"

if ($DryRun) {
  Write-Host "`nDry run. Would release $tag with:" -ForegroundColor Yellow
  Write-Host "  bump $($packages.Count) packages and the CLI template"
  Write-Host "  build and verify exports"
  Write-Host "  commit, tag $tag, push $branch and the tag"
  if ($Npm) { Write-Host "  publish to npm under $Scope" }
  if ($Repos) { Write-Host "  push split repositories under github.com/$Org" }
  Write-Host "  create GitHub releases for the monorepo and each package$(if ($isPrerelease) { ' (marked as prerelease)' })"
  exit 0
}

# ---- Version bump -----------------------------------------------------------

Step "Bumping to $Version"
# Replace only the first "version" field. (Regex.Replace's 4th argument is
# RegexOptions, not a count, so use an instance with a count instead.)
$versionRegex = [regex]'"version"\s*:\s*"[^"]+"'
foreach ($p in $packages) {
  $file = Join-Path $root "packages\$p\package.json"
  $text = [System.IO.File]::ReadAllText($file)
  if (-not $versionRegex.IsMatch($text)) { throw "No version field in $file" }
  $updated = $versionRegex.Replace($text, "`"version`": `"$Version`"", 1)
  [System.IO.File]::WriteAllText($file, $updated, $utf8)
}

$template = Join-Path $root "packages\cli\src\templates.ts"
if (Test-Path $template) {
  $templateText = [System.IO.File]::ReadAllText($template)
  if ($templateText -notmatch 'KILN_VERSION = "[^"]+"') { throw "KILN_VERSION not found in $template" }
  $templateText = $templateText -replace 'KILN_VERSION = "[^"]+"', "KILN_VERSION = `"$Version`""
  [System.IO.File]::WriteAllText($template, $templateText, $utf8)
  Note "updated $($packages.Count) package.json files and KILN_VERSION"
} else {
  Write-Warning "packages\cli\src\templates.ts not found; KILN_VERSION not updated"
}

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
  $npmArgs = @("-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "scripts\publish-npmjs.ps1"), "-Scope", $Scope)
  if ($Otp) { $npmArgs += @("-Otp", $Otp) }
  Run "powershell" $npmArgs
}

# ---- Split repositories -----------------------------------------------------

if ($Repos) {
  Step "Pushing split repositories"
  Run "powershell" @("-ExecutionPolicy", "Bypass", "-File", (Join-Path $root "scripts\publish-repo.ps1"), "-Org", $Org, "-Scope", $Scope)

  # publish-repo.ps1 commits regenerated READMEs in the monorepo. Push them too.
  if ((git rev-list "origin/$branch..HEAD" --count).Trim() -ne "0") {
    Run "git" @("push", "origin", $branch)
    Note "pushed README commits"
  }
}

# ---- GitHub releases --------------------------------------------------------

Step "Creating GitHub releases"
$prereleaseFlag = @()
if ($isPrerelease) { $prereleaseFlag = @("--prerelease") }

if (Quiet "gh release view $tag --repo $Org/kiln") {
  Note "$Org/kiln already has $tag"
} else {
  $notesFile = Write-ReleaseNotesFile $Version "Kiln"
  try {
    Run "gh" (@("release", "create", $tag, "--repo", "$Org/kiln", "--title", "Kiln $tag", "--notes-file", $notesFile) + $prereleaseFlag)
  } finally {
    Remove-Item $notesFile -Force -ErrorAction SilentlyContinue
  }
  Note "$Org/kiln $tag"
}

if ($Repos) {
  foreach ($p in $packages) {
    $repo = "$Org/$p"
    if (Quiet "gh release view $tag --repo $repo") {
      Note "$repo already has $tag"
      continue
    }
    $notesFile = Write-ReleaseNotesFile $Version $p
    try {
      Run "gh" (@("release", "create", $tag, "--repo", $repo, "--target", "main", "--title", "$p $tag", "--notes-file", $notesFile) + $prereleaseFlag)
    } finally {
      Remove-Item $notesFile -Force -ErrorAction SilentlyContinue
    }
    Note "$repo $tag"
  }
}

Step "Released $tag"