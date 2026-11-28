# scripts/publish-repo.ps1
#
# Publishes each package in packages/ as its own GitHub repository under an
# organization (kiln-js/core, kiln-js/server, ...). For every package it:
#   1. generates packages/<name>/README.md and commits it in the monorepo
#   2. splits the package's history into a branch (git subtree split)
#   3. creates the GitHub repository if it does not exist
#   4. writes a standalone package.json, tsconfig, .gitignore, and publish workflow
#   5. pushes the result to the repository's main branch
#   6. creates a GitHub release (and tag) for the package version (-SkipRelease to opt out)
#   7. optionally publishes the package to npm (-PublishNpm)
#
# Each split repository gets a CHANGELOG.md generated from the monorepo
# CHANGELOG.md, so anyone downloading the source can see which version it is.
# The monorepo release for the same version is created too.
#
# To add a new repository: add a line to $packages below, and (optionally)
# a README snippet to $snippets. Packages without a snippet get a generic README.
# Packages whose folder does not exist in packages/ are skipped with a warning.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File scripts\publish-repo.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\publish-repo.ps1 -Only core,md
#   powershell -ExecutionPolicy Bypass -File scripts\publish-repo.ps1 -PublishNpm
#   powershell -ExecutionPolicy Bypass -File scripts\publish-repo.ps1 -CommitMessage 'feat: release {name}'
#
# Requirements: git (with a commit in the monorepo), GitHub CLI (gh) logged in,
# bun, and the organization on GitHub.
#
# WARNING: each push uses --force, so the repositories' main branches are
# replaced on every run. Make changes in the monorepo, not in the split repos.

param(
  [string]$Org = "kiln-js",
  [string]$Scope = "@kiln-js",
  [string[]]$Only,
  [string]$CommitMessage = "chore: publish {name}",
  [switch]$PublishNpm,
  [switch]$SkipRelease
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding $false
$fence = '```'
Set-Location $root

function Step([string]$msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Note([string]$msg) { Write-Host "    $msg" -ForegroundColor DarkGray }

function Invoke-Native([string]$exe, [string[]]$Arguments) {
  & $exe @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$exe $($Arguments -join ' ') failed with exit code $LASTEXITCODE"
  }
}

# Runs a command through cmd so stderr output never stops the script.
function Test-Native([string]$command) {
  cmd /c "$command >nul 2>&1"
  return ($LASTEXITCODE -eq 0)
}

# Builds a fenced code block from a language and a list of lines.
function Fenced([string]$lang, [string[]]$lines) {
  return (@("$fence$lang") + $lines + @($fence)) -join "`n"
}

# The monorepo changelog is the source of truth for every split repository.
$changelogPath = Join-Path $root "CHANGELOG.md"
$changelogText = if (Test-Path $changelogPath) { [System.IO.File]::ReadAllText($changelogPath) } else { "" }

# Builds a CHANGELOG.md for a split repository. It repeats the full framework
# changelog and says which package version this checkout contains, so a source
# download is self-describing even for packages with no package-specific notes.
function New-Changelog($json) {
  $body = $changelogText.Trim()
  if (-not $body) {
    $body = "No changelog entries have been recorded yet."
  } else {
    $body = $body -replace '(?s)^\s*#\s*Changelog\s*\r?\n', ''
    $body = $body.Trim()
  }

  $intro = @(
    "# Changelog",
    "",
    "This repository is part of the [Kiln](https://github.com/$Org/kiln) monorepo and",
    "is released in lockstep with it. This checkout is **$($json.name) $($json.version)**.",
    "",
    "The full framework changelog follows.",
    "",
    "---",
    ""
  ) -join "`n"

  return $intro + "`n" + $body + "`n"
}

# Pulls one version's section out of the changelog for a GitHub release body.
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

# ---------------------------------------------------------------------------
# Preflight: the monorepo must be a git repository with at least one commit.
# ---------------------------------------------------------------------------

Step "Checking the monorepo"
if (-not (Test-Path (Join-Path $root ".git"))) {
  throw "The monorepo is not a git repository. Run 'git init -b main' and commit first."
}
if (-not (Test-Native "git rev-parse --verify --quiet HEAD")) {
  throw "The monorepo has no commits yet. Run 'git add .' and 'git commit' first."
}
Note "git repository with commits found at $root"

# ---------------------------------------------------------------------------
# Packages: folder in packages/ -> repository name in the organization.
# Add new packages here.
# ---------------------------------------------------------------------------

$packages = @(
  [pscustomobject]@{ Folder = "core";           Repo = "core" },
  [pscustomobject]@{ Folder = "vite-plugin";    Repo = "vite-plugin" },
  [pscustomobject]@{ Folder = "server";         Repo = "server" },
  [pscustomobject]@{ Folder = "testing";        Repo = "testing" },
  [pscustomobject]@{ Folder = "db";             Repo = "db" },
  [pscustomobject]@{ Folder = "image";          Repo = "image" },
  [pscustomobject]@{ Folder = "client";         Repo = "client" },
  [pscustomobject]@{ Folder = "md";             Repo = "md" },
  [pscustomobject]@{ Folder = "adapter-vercel"; Repo = "adapter-vercel" },
  [pscustomobject]@{ Folder = "adapter-bun";    Repo = "adapter-bun" },
  [pscustomobject]@{ Folder = "adapter-node";   Repo = "adapter-node" },
  [pscustomobject]@{ Folder = "cli";            Repo = "cli" },
  [pscustomobject]@{ Folder = "auth";           Repo = "auth" },
  [pscustomobject]@{ Folder = "cache";          Repo = "cache" }
)

# Skip packages that have no package.json in this checkout.
$available = @()
foreach ($p in $packages) {
  $pj = Join-Path $root "packages\$($p.Folder)\package.json"
  if (Test-Path $pj) {
    $available += $p
  } else {
    Write-Warning "packages/$($p.Folder) not found, skipping"
  }
}
$packages = $available

$meta = @{}
$versions = @{}
foreach ($p in $packages) {
  $json = [System.IO.File]::ReadAllText((Join-Path $root "packages\$($p.Folder)\package.json")) | ConvertFrom-Json
  $meta[$p.Folder] = $json
  $versions[$json.name] = $json.version
}

$selected = @($packages | Where-Object { -not $Only -or $Only -contains $_.Folder })
if ($selected.Count -eq 0) { throw "No packages matched -Only $($Only -join ', ')" }

# ---------------------------------------------------------------------------
# README template
# ---------------------------------------------------------------------------

$readmeTemplate = @'
# {{NAME}}

[![npm](https://img.shields.io/npm/v/{{BADGE}})](https://www.npmjs.com/package/{{NAME}})
[![license](https://img.shields.io/npm/l/{{BADGE}})](LICENSE)

{{DESC}}

Part of [Kiln](https://github.com/{{ORG}}/kiln), a file-based server-side rendering framework for React and Vite.

## Install

{{INSTALL}}

## Usage

{{USAGE}}

{{NOTES}}

## Documentation

See the [Kiln repository](https://github.com/{{ORG}}/kiln) for the full API reference and guides.

## Development

This repository is generated from the Kiln monorepo. Make changes there, then run `scripts/publish-repo.ps1` to publish them here. Report issues in this repository, and send pull requests to the monorepo.

## License

{{LICENSE}}
'@

# ---------------------------------------------------------------------------
# Per-package snippets, built from plain string arrays.
# ---------------------------------------------------------------------------

$snippets = @{
  "core" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { matchRoute, defineEnv } from "@kiln-js/core";',
      '',
      'const env = defineEnv({',
      '  PORT: { type: "number", default: 3000 },',
      '  API_KEY: "string",',
      '});',
      '',
      'const match = matchRoute(routes, "/blog/hello");',
      '// match?.params -> { slug: "hello" }'
    ))
    Notes   = (@(
      '## Build-time scanner',
      '',
      '`@kiln-js/core/scan` exports `scanRoutes` and `scanApi`. They use Node file-system APIs, so call them only at build time or in tooling, never in browser code.'
    ) -join "`n")
  }

  "vite-plugin" = @{
    Install = (Fenced "bash" @("bun add -d {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { defineConfig } from "vite";',
      'import { kiln } from "@kiln-js/vite-plugin";',
      '',
      'export default defineConfig({',
      '  plugins: [...kiln({ pagesDir: "app/pages", apiDir: "app/api" })],',
      '});'
    ))
    Notes   = (@(
      '## What it provides',
      '',
      'The route table (`virtual:kiln-routes`), the `<kiln:title>` rewrite, the entry prelude, and the server-only import guard.',
      'The Kiln CLI calls `kiln()` for you, so add it yourself only when you run Vite without the CLI.'
    ) -join "`n")
  }

  "server" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { createAppHandler, type KilnAssets } from "@kiln-js/server";',
      '',
      'export function createHandler(assets: KilnAssets) {',
      '  return createAppHandler({',
      '    assets,',
      '    defaultTitle: "My app",',
      '    notFound: "<h1>Page not found</h1>",',
      '  });',
      '}'
    ))
    Notes   = (@(
      '## Runtime',
      '',
      'Handlers use standard `Request` and `Response` objects, so the same code runs on Bun, Node, and edge runtimes.',
      'The route table is provided by `@kiln-js/vite-plugin`.'
    ) -join "`n")
  }

  "client" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = ((@(
      (Fenced "tsx" @(
        'import { createClient } from "@kiln-js/client";',
        '',
        'createClient().then((client) => client.start());'
      )),
      '',
      (Fenced "tsx" @(
        'import { Link } from "@kiln-js/client";',
        '',
        'export default function Layout({ children }: { children: React.ReactNode }) {',
        '  return (',
        '    <>',
        '      <nav><Link href="/">Home</Link> <Link href="/about">About</Link></nav>',
        '      {children}',
        '    </>',
        '  );',
        '}'
      ))
    )) -join "`n")
    Notes   = (@(
      '## Navigation',
      '',
      '`Link` navigates without a full reload. Modifier clicks (Ctrl, Cmd, Shift, middle button) keep the default browser behavior.'
    ) -join "`n")
  }

  "md" = @{
    Install = (Fenced "bash" @("bun add -d {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { defineConfig } from "vite";',
      'import { md } from "@kiln-js/md";',
      '',
      'export default defineConfig({',
      '  plugins: [md({ dir: "app/pages", components: "app/markdown.tsx" })],',
      '});'
    ))
    Notes   = (@(
      '## Styling',
      '',
      'Every Markdown tag is rendered by a component in the module you pass as `components`.',
      'Tags you do not override render as plain HTML. Markdown files in `app/pages` become routes.'
    ) -join "`n")
  }

  "adapter-vercel" = @{
    Install = (Fenced "bash" @("bun add -d {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { adaptVercel } from "@kiln-js/adapter-vercel";',
      '',
      'await adaptVercel({',
      '  root: process.cwd(),',
      '  clientOut: "dist/client",',
      '  serverOut: "dist/server",',
      '  clientRel: "app/client.tsx",',
      '});'
    ))
    Notes   = (@(
      '## Requirements',
      '',
      'Bun at build time, and the Edge runtime only. Edge functions cannot use Node built-ins such as `node:fs`.'
    ) -join "`n")
  }

  "cli" = @{
    Install = (Fenced "bash" @("bun add -g {{NAME}}"))
    Usage   = (Fenced "bash" @(
      'kiln create my-app',
      'cd my-app',
      'bun run dev'
    ))
    Notes   = (@(
      '## Commands',
      '',
      '| Command | Purpose |',
      '|---|---|',
      '| `kiln create [name]` | Scaffold a project |',
      '| `kiln dev` | Dev server with SSR and hot reload |',
      '| `kiln build [--target vercel]` | Production build |',
      '| `kiln start` | Serve the production build |',
      '| `kiln routes` | Print the route table |',
      '| `kiln generate` | Create a page, API route, or layout |',
      '',
      'Requires [Bun](https://bun.sh) 1.1 or later.'
    ) -join "`n")
  }

  "auth" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { createAuth, memoryAdapter } from "@kiln-js/auth";',
      '',
      'export const auth = createAuth({',
      '  adapter: memoryAdapter(),',
      '  session: { maxAgeDays: 30 },',
      '  hooks: {',
      '    onSignIn: (user) => console.log("signed in", user.email),',
      '  },',
      '});'
    ))
    Notes   = (@(
      '## Features',
      '',
      'Cookie sessions, password sign-in (`hashPassword`, `verifyPassword`), OAuth providers (`github`, `google`), and lifecycle hooks.',
      'Use `memoryAdapter` for development and `sqliteAdapter` for storage, or implement the `AuthAdapter` contract for any other database.'
    ) -join "`n")
  }

  "cache" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { cachedLoader, revalidateTag } from "@kiln-js/cache";',
      '',
      'export const loader = cachedLoader(',
      '  async ({ params }) => fetchPost(params.slug),',
      '  { ttl: 60, tags: ["posts"] }',
      ');',
      '',
      '// After a write, invalidate everything tagged "posts".',
      'await revalidateTag("posts");'
    ))
    Notes   = (@(
      '## Adapters',
      '',
      '`MemoryCacheAdapter` is the default. Use `ExternalCacheAdapter` to back the cache with a key-value store, or `TieredCacheAdapter` to layer both.',
      'Pass an adapter to `configureDataCache` to replace the global cache.',
      'Concurrent requests for the same key are deduplicated, and `staleWhileRevalidate` is supported.'
    ) -join "`n")
  }

  "db" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { v } from "@kiln-js/core";',
      'import { createDatabaseClient, defineModel, MemoryDatabaseAdapter } from "@kiln-js/db";',
      '',
      'const User = defineModel("users", {',
      '  email: v.string(),',
      '  name: v.string(),',
      '});',
      '',
      'export const db = createDatabaseClient(new MemoryDatabaseAdapter(), {',
      '  slowQueryThresholdMs: 200,',
      '});'
    ))
    Notes   = (@(
      '## Adapters',
      '',
      '`MemoryDatabaseAdapter` is meant for tests and prototypes. Use `createSqlAdapter` with a `SqlExecutor` to connect PostgreSQL, SQLite, or MySQL.',
      'The client records query telemetry, flags slow queries, and exposes health checks.'
    ) -join "`n")
  }

  "image" = @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "tsx" @(
      'import { Image } from "@kiln-js/image";',
      '',
      'export default function Hero() {',
      '  return (',
      '    <Image src="/hero.jpg" alt="Hero" width={1200} height={600} priority />',
      '  );',
      '}'
    ))
    Notes   = (@(
      '## Optimization',
      '',
      '`Image` builds a responsive `srcSet`, reserves layout space to prevent layout shift, and supports blur placeholders.',
      'Serve transformations with `createImageHandler`. Requires React 18 or later.'
    ) -join "`n")
  }

  "adapter-bun" = @{
    Install = (Fenced "bash" @("bun add -d {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { adaptBun } from "@kiln-js/adapter-bun";',
      '',
      'await adaptBun({',
      '  root: process.cwd(),',
      '  clientOut: "dist/client",',
      '  serverOut: "dist/server",',
      '  clientRel: "app/client.tsx",',
      '  port: 3000,',
      '});'
    ))
    Notes   = (@(
      '## Running the server',
      '',
      'Start the generated server with `bun dist/bun/server.mjs`, or import `start(port?)` to run it programmatically.',
      'Port precedence is `process.env.PORT`, `server.port` in `.kiln/kiln.config.cjs`, then the `port` option (default `3000`).'
    ) -join "`n")
  }

  "adapter-node" = @{
    Install = (Fenced "bash" @("bun add -d {{NAME}}"))
    Usage   = (Fenced "ts" @(
      'import { adaptNode } from "@kiln-js/adapter-node";',
      '',
      'await adaptNode({',
      '  root: process.cwd(),',
      '  clientOut: "dist/client",',
      '  serverOut: "dist/server",',
      '  clientRel: "app/client.tsx",',
      '  port: 3000,',
      '});'
    ))
    Notes   = (@(
      '## Running the server',
      '',
      'Start the generated server with `node dist/node/server.mjs`, or import `start(port?)` to run it programmatically.',
      'Static assets are served from `clientOut` with `ETag`/`304` handling, immutable caching for hashed `assets/` files, and level-1 `gzip` compression for compressible payloads over 1 KB.',
      'Port precedence is `process.env.PORT`, `server.port` in `.kiln/kiln.config.cjs`, then the `port` option (default `3000`).'
    ) -join "`n")
  }
}

# Fallback for packages without a snippet above.
function Get-Snippet([string]$folder) {
  if ($snippets.ContainsKey($folder)) { return $snippets[$folder] }
  return @{
    Install = (Fenced "bash" @("bun add {{NAME}}"))
    Usage   = (Fenced "ts" @('import * as pkg from "{{NAME}}";'))
    Notes   = ""
  }
}

function New-Readme([string]$folder, $json) {
  $snip = Get-Snippet $folder
  $name = $json.name
  $desc = if ($json.description) { $json.description } else { "Part of the Kiln framework." }
  $license = if ($json.license) { $json.license } else { "MIT" }

  $text = $readmeTemplate
  $text = $text.Replace("{{NAME}}", $name)
  $text = $text.Replace("{{BADGE}}", [System.Uri]::EscapeDataString($name))
  $text = $text.Replace("{{DESC}}", $desc)
  $text = $text.Replace("{{ORG}}", $Org)
  $text = $text.Replace("{{INSTALL}}", $snip.Install.Replace("{{NAME}}", $name))
  $text = $text.Replace("{{USAGE}}", $snip.Usage.Replace("{{NAME}}", $name))
  $text = $text.Replace("{{NOTES}}", $snip.Notes)
  $text = $text.Replace("{{LICENSE}}", $license)
  return $text + "`n"
}

# Workflow copied into each split repository. It publishes to npm on a v* tag.
$publishWorkflow = @'
name: Publish to npm

on:
  push:
    tags: ["v*"]

permissions:
  contents: read
  id-token: write

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5

      - uses: actions/setup-node@v4
        with:
          node-version: 20
          registry-url: https://registry.npmjs.org

      - run: bun install

      - run: npm publish --provenance --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
'@

# ---------------------------------------------------------------------------
# Preflight: tools and GitHub access
# ---------------------------------------------------------------------------

Step "Preflight"
foreach ($tool in "git", "gh", "bun") {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool is not installed or not on PATH"
  }
}
if (-not (Test-Native "gh auth status")) { throw "Not logged in to GitHub. Run: gh auth login" }
if (-not (Test-Native "gh api orgs/$Org")) {
  throw "Organization '$Org' not found or not accessible. Create it at https://github.com/account/organizations/new"
}
Invoke-Native gh @("auth", "setup-git")
Note "gh authenticated, organization '$Org' found"

# ---------------------------------------------------------------------------
# Publish each package
# ---------------------------------------------------------------------------

$report = @()

foreach ($p in $selected) {
  $folder = $p.Folder
  $repo = $p.Repo
  $json = $meta[$folder]
  $prefix = "packages/$folder"
  $readmeRel = "$prefix/README.md"
  $changelogRel = "$prefix/CHANGELOG.md"
  $slug = "$Org/$repo"

  Step "$($json.name)  ->  github.com/$slug"

  # 1. Write the README and CHANGELOG, and commit them in the monorepo, so the
  # split repository includes both.
  $readmeAbs = Join-Path $root "packages\$folder\README.md"
  $changelogAbs = Join-Path $root "packages\$folder\CHANGELOG.md"
  [System.IO.File]::WriteAllText($readmeAbs, (New-Readme $folder $json), $utf8)
  [System.IO.File]::WriteAllText($changelogAbs, (New-Changelog $json), $utf8)

  $dirty = @(git status --porcelain -- $prefix) | Where-Object { $_ -notmatch "(README|CHANGELOG)\.md$" }
  if ($dirty) { throw "Commit your changes in $prefix first:`n$($dirty -join "`n")" }

  Invoke-Native git @("add", "--", $readmeRel, $changelogRel)
  if (git diff --cached --name-only -- $readmeRel $changelogRel) {
    $commitMsg = $CommitMessage.Replace("{name}", [string]$json.name).Replace("{package}", $folder)
    Invoke-Native git @("commit", "-m", $commitMsg, "--", $readmeRel, $changelogRel)
    Note "committed README.md and CHANGELOG.md"
  } else {
    Note "README.md and CHANGELOG.md unchanged"
  }

  # 2. Split the package's history into its own branch.
  Step "Splitting $prefix history"
  if (Test-Native "git rev-parse --verify --quiet split/$folder") {
    Invoke-Native git @("branch", "-D", "split/$folder")
  }
  Invoke-Native git @("subtree", "split", "--prefix", $prefix, "-b", "split/$folder")
  Note "branch split/$folder created"

  # 3. Create the repository if it does not exist.
  Step "Repository $slug"
  $desc = if ($json.description) { $json.description } else { "Part of the Kiln framework: $($json.name)" }

  $exists = cmd /c "gh repo view $slug >nul 2>&1"
  if ($LASTEXITCODE -eq 0) {
    Note "exists"
  } else {
    $out = & gh repo create $slug --public --description $desc 2>&1
    if ($LASTEXITCODE -ne 0) {
      throw "gh repo create $slug failed:`n$($out -join "`n")"
    }
    Note "created"
  }

  # 4. Build a standalone copy of the package in a temporary worktree.
  $tmp = Join-Path $env:TEMP "kiln-publish-$folder"
  if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
  git worktree prune
  Invoke-Native git @("worktree", "add", "--force", $tmp, "split/$folder")

  try {
    Copy-Item (Join-Path $root "tsconfig.base.json") (Join-Path $tmp "tsconfig.base.json") -Force
    $license = Join-Path $root "LICENSE"
    if (Test-Path $license) {
      Copy-Item $license (Join-Path $tmp "LICENSE") -Force
    } else {
      Write-Warning "No LICENSE at the monorepo root; the standalone repository will have none."
    }

    # tsconfig.json extends the monorepo base, which the standalone repo does not contain.
    $tsPath = Join-Path $tmp "tsconfig.json"
    $ts = [System.IO.File]::ReadAllText($tsPath).Replace('"../../tsconfig.base.json"', '"./tsconfig.base.json"')
    [System.IO.File]::WriteAllText($tsPath, $ts, $utf8)

    # package.json: point repository and homepage at the new repo, and turn
    # internal "*" ranges into real published versions.
    $pkgPath = Join-Path $tmp "package.json"
    $pkg = [System.IO.File]::ReadAllText($pkgPath) | ConvertFrom-Json
    $pkg | Add-Member -NotePropertyName repository -NotePropertyValue ([pscustomobject]@{ type = "git"; url = "git+https://github.com/$slug.git" }) -Force
    $pkg | Add-Member -NotePropertyName homepage -NotePropertyValue "https://github.com/$slug#readme" -Force
    $pkg | Add-Member -NotePropertyName bugs -NotePropertyValue ([pscustomobject]@{ url = "https://github.com/$slug/issues" }) -Force

    foreach ($section in "dependencies", "peerDependencies", "devDependencies") {
      $deps = $pkg.$section
      if (-not $deps) { continue }
      foreach ($prop in @($deps.PSObject.Properties)) {
        if ($prop.Value -ne "*" -or -not $prop.Name.StartsWith("$Scope/")) { continue }
        if (-not $versions.ContainsKey($prop.Name)) {
          throw "$($json.name): no local version known for $($prop.Name)"
        }
        $prop.Value = "^$($versions[$prop.Name])"
      }
    }
    [System.IO.File]::WriteAllText($pkgPath, (($pkg | ConvertTo-Json -Depth 20) + "`n"), $utf8)

    [System.IO.File]::WriteAllText((Join-Path $tmp ".gitignore"), "node_modules/`ndist/`n*.tgz`n.kiln/`n.vercel/`n.env.local`n", $utf8)

    $wf = Join-Path $tmp ".github\workflows"
    New-Item -ItemType Directory -Force -Path $wf | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $wf "publish.yml"), $publishWorkflow, $utf8)

    Invoke-Native git @("-C", $tmp, "add", "-A")
    if (git -C $tmp status --porcelain) {
      $commitMsg = $CommitMessage.Replace("{name}", [string]$json.name).Replace("{package}", $folder)
      Invoke-Native git @("-C", $tmp, "commit", "-m", $commitMsg)
    }

    # 5. Push to the repository's main branch.
    Step "Pushing to $slug"
    Invoke-Native git @("-C", $tmp, "push", "--force", "https://github.com/$slug.git", "HEAD:refs/heads/main")

    Invoke-Native gh @("repo", "edit", $slug, "--description", $desc, "--homepage", "https://github.com/$Org/kiln")
    foreach ($topic in "kiln", "react", "vite", "ssr") {
      Invoke-Native gh @("repo", "edit", $slug, "--add-topic", $topic)
    }
    Note "description, homepage, and topics set"

    # 6. Create the GitHub release. gh creates the tag when it is missing, so
    # the source archive is pinned to this exact commit. Creating the tag through
    # the API (instead of pushing it with git) does not trigger the publish
    # workflow, which is meant for deliberate v* tag pushes.
    if (-not $SkipRelease) {
      $releaseTag = "v$($json.version)"
      if (Test-Native "gh release view $releaseTag --repo $slug") {
        Note "release $releaseTag already exists"
      } else {
        $notesFile = Join-Path $tmp "RELEASE_NOTES.md"
        [System.IO.File]::WriteAllText($notesFile, ((Get-ReleaseNotes $json.version $json.name) + "`n"), $utf8)
        $releaseArgs = @(
          "release", "create", $releaseTag,
          "--repo", $slug,
          "--title", "$($json.name) $releaseTag",
          "--notes-file", $notesFile
        )
        if (-not (Test-Native "git ls-remote --exit-code --tags https://github.com/$slug.git refs/tags/$releaseTag")) {
          $releaseArgs += @("--target", "main")
        }
        Invoke-Native gh $releaseArgs
        Note "created release $releaseTag"
      }
    }

    # 7. Optional: publish to npm from the standalone copy.
    if ($PublishNpm) {
      Step "npm: $($json.name)@$($json.version)"
      if (Test-Native "npm view $($json.name)@$($json.version) version") {
        Note "already on npm, skipped"
      } else {
        Push-Location $tmp
        try {
          Invoke-Native bun @("install")
          Invoke-Native npm @("publish", "--access", "public")
        } finally {
          Pop-Location
        }
        Note "published"
      }
    }

    $report += "https://github.com/$slug"
  }
  finally {
    Set-Location $root
    if (Test-Path $tmp) { Remove-Item -Recurse -Force $tmp }
    git worktree prune
  }
}

# ---------------------------------------------------------------------------
# The monorepo is a repository too: give it the same release, using the tag
# that release.ps1 already pushed.
# ---------------------------------------------------------------------------

if (-not $SkipRelease) {
  Step "Monorepo release"
  $monorepoVersion = $null
  if ($meta.ContainsKey("core")) {
    $monorepoVersion = $meta["core"].version
  } elseif ($packages.Count -gt 0) {
    $monorepoVersion = $meta[$packages[0].Folder].version
  }

  if (-not $monorepoVersion) {
    Write-Warning "No package version found; skipping the monorepo release."
  } else {
    $monorepoTag = "v$monorepoVersion"
    $monorepoSlug = "$Org/kiln"

    if (Test-Native "gh release view $monorepoTag --repo $monorepoSlug") {
      Note "$monorepoSlug already has release $monorepoTag"
    } elseif (-not (Test-Native "git ls-remote --exit-code --tags origin refs/tags/$monorepoTag")) {
      Write-Warning "Tag $monorepoTag is not on origin; skipping the monorepo release. Run scripts/release.ps1 to tag a release."
    } else {
      $notesFile = Join-Path $env:TEMP "kiln-monorepo-$monorepoTag-notes.md"
      [System.IO.File]::WriteAllText($notesFile, ((Get-ReleaseNotes $monorepoVersion "Kiln") + "`n"), $utf8)
      Invoke-Native gh @(
        "release", "create", $monorepoTag,
        "--repo", $monorepoSlug,
        "--title", "Kiln $monorepoTag",
        "--notes-file", $notesFile
      )
      Remove-Item $notesFile -Force -ErrorAction SilentlyContinue
      Note "created release $monorepoTag"
    }
  }
}

Step "Done"
foreach ($url in $report) { Write-Host "  $url" -ForegroundColor Green }