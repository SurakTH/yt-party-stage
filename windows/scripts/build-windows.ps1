param(
    [switch]$SkipZip,
    [switch]$EngineOnly,
    [switch]$BuildInstaller,
    [ValidateSet("", "x64", "arm64")]
    [string]$Arch = "",
    [string]$NodeBin = "",
    [string]$BundledNodeVersion = "24.24.0",
    [string]$NodeCacheDir = ""
)

$ErrorActionPreference = "Stop"

function Get-Sha256Hex {
    param([Parameter(Mandatory = $true)][string]$FilePath)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($FilePath)
    try {
        $hashBytes = $sha.ComputeHash($stream)
        return ([System.BitConverter]::ToString($hashBytes).Replace("-", "").ToLowerInvariant())
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
}

function Resolve-HostArch {
    $raw = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
    switch ($raw) {
        "x64" { return "x64" }
        "arm64" { return "arm64" }
        default { throw "Unsupported Windows host architecture: $raw (expected x64 or arm64)." }
    }
}

function Resolve-WindowsNodeRuntime {
    param(
        [Parameter(Mandatory = $true)][string]$TargetArch,
        [Parameter(Mandatory = $true)][string]$HostArch,
        [Parameter(Mandatory = $true)][string]$NodeVersion,
        [Parameter(Mandatory = $true)][string]$CacheRoot,
        [Parameter(Mandatory = $true)][string]$TempRoot,
        [string]$ExplicitNodeBin = ""
    )

    if (-not [string]::IsNullOrWhiteSpace($ExplicitNodeBin)) {
        if (-not (Test-Path $ExplicitNodeBin)) {
            throw "NodeBin not found: $ExplicitNodeBin"
        }
        $licenseCandidate = Join-Path (Split-Path -Parent $ExplicitNodeBin) "LICENSE"
        return @{
            NodeExe = $ExplicitNodeBin
            LicensePath = if (Test-Path $licenseCandidate) { $licenseCandidate } else { "" }
            Source = "explicit"
        }
    }

    if ($TargetArch -eq $HostArch) {
        $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
        if ($nodeCmd -and (Test-Path $nodeCmd.Source)) {
            $hostNodeArch = (& $nodeCmd.Source -p "process.arch").Trim().ToLowerInvariant()
            if ($LASTEXITCODE -eq 0 -and $hostNodeArch -eq $TargetArch) {
                $licenseCandidate = Join-Path (Split-Path -Parent $nodeCmd.Source) "LICENSE"
                return @{
                    NodeExe = $nodeCmd.Source
                    LicensePath = if (Test-Path $licenseCandidate) { $licenseCandidate } else { "" }
                    Source = "host"
                }
            }
            Write-Host "    Host node.exe architecture ($hostNodeArch) differs from target ($TargetArch) — downloading standalone win-$TargetArch runtime..."
        }
    }

    $nodeArchLabel = "win-$TargetArch"
    $cachedDir = Join-Path $CacheRoot "v$NodeVersion-$nodeArchLabel"
    $cachedExe = Join-Path $cachedDir "node.exe"
    $cachedLicense = Join-Path $cachedDir "LICENSE"

    if ((Test-Path $cachedExe) -and (Test-Path $cachedLicense)) {
        Write-Host "    Using cached standalone Node.js v$NodeVersion ($nodeArchLabel): $cachedExe"
        return @{
            NodeExe = $cachedExe
            LicensePath = $cachedLicense
            Source = "cache"
        }
    }

    Write-Host "    Downloading official standalone Node.js v$NodeVersion ($nodeArchLabel)..."
    $zipName = "node-v$NodeVersion-$nodeArchLabel.zip"
    $baseUrl = "https://nodejs.org/dist/v$NodeVersion"
    $dlDir = Join-Path $TempRoot "node-download-$TargetArch"
    if (Test-Path $dlDir) {
        Remove-Item -Path $dlDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $dlDir -Force | Out-Null
    New-Item -ItemType Directory -Path $cachedDir -Force | Out-Null

    $sumsFile = Join-Path $dlDir "SHASUMS256.txt"
    $zipFile = Join-Path $dlDir $zipName
    Invoke-WebRequest -Uri "$baseUrl/SHASUMS256.txt" -OutFile $sumsFile -UseBasicParsing
    Invoke-WebRequest -Uri "$baseUrl/$zipName" -OutFile $zipFile -UseBasicParsing

    $expectedLine = Get-Content -Path $sumsFile | Where-Object { $_ -match ("\s+" + [regex]::Escape($zipName) + "$") } | Select-Object -First 1
    if ([string]::IsNullOrWhiteSpace($expectedLine)) {
        throw "Could not find SHA-256 entry for $zipName in SHASUMS256.txt"
    }
    $expectedSha = ($expectedLine.Trim() -split "\s+")[0].ToLowerInvariant()
    $actualSha = Get-Sha256Hex -FilePath $zipFile
    if ($expectedSha -ne $actualSha) {
        throw "SHA-256 verification failed for $zipName (expected: $expectedSha, actual: $actualSha)"
    }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [System.IO.Compression.ZipFile]::OpenRead($zipFile)
    try {
        $entryPrefix = "node-v$NodeVersion-$nodeArchLabel/"
        $nodeEntry = $archive.GetEntry("${entryPrefix}node.exe")
        $licenseEntry = $archive.GetEntry("${entryPrefix}LICENSE")
        if ($null -eq $nodeEntry) {
            throw "node.exe not found inside $zipName"
        }
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($nodeEntry, "$cachedExe.tmp", $true)
        Move-Item -Path "$cachedExe.tmp" -Destination $cachedExe -Force
        if ($null -ne $licenseEntry) {
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($licenseEntry, "$cachedLicense.tmp", $true)
            Move-Item -Path "$cachedLicense.tmp" -Destination $cachedLicense -Force
        }
    } finally {
        $archive.Dispose()
    }

    Write-Host "    Verified SHA-256 and cached standalone Node.js v$NodeVersion ($nodeArchLabel)."
    return @{
        NodeExe = $cachedExe
        LicensePath = if (Test-Path $cachedLicense) { $cachedLicense } else { "" }
        Source = "downloaded"
    }
}

# Ensure dotnet is on PATH if freshly installed
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    $dotnetDir = Join-Path $env:ProgramFiles "dotnet"
    if (Test-Path (Join-Path $dotnetDir "dotnet.exe")) {
        $env:Path = "$dotnetDir;$env:Path"
    }
}

$HostArch = Resolve-HostArch
$TargetArch = if ([string]::IsNullOrWhiteSpace($Arch)) { $HostArch } else { $Arch.ToLowerInvariant() }
$DotnetRid = "win-$TargetArch"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WindowsDir = Resolve-Path (Join-Path $ScriptDir "..")
$RootDir = Resolve-Path (Join-Path $WindowsDir "..")
$DistDir = Join-Path $RootDir "dist-windows"
$BuildTmp = Join-Path $WindowsDir "build"
$AppName = "Party Karaoke"
$AppDir = Join-Path $DistDir $AppName
$EngineDir = Join-Path $AppDir "engine"
$EngineBinDir = Join-Path $EngineDir "bin"
$CsprojPath = Join-Path $WindowsDir "src\PartyKaraokeController\PartyKaraokeController.csproj"
$IconPath = Join-Path $WindowsDir "src\PartyKaraokeController\Resources\app.ico"

if ([string]::IsNullOrWhiteSpace($NodeCacheDir)) {
    if (-not [string]::IsNullOrWhiteSpace($env:NODE_CACHE_DIR)) {
        $NodeCacheDir = $env:NODE_CACHE_DIR
    } else {
        $NodeCacheDir = Join-Path $env:LOCALAPPDATA "yt-party-stage\node-cache"
    }
}

Push-Location $RootDir
try {
    $AppVersion = (node -p "require('./package.json').version").Trim()
    $BuildNumber = (git rev-list --count HEAD 2>$null)
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($BuildNumber)) {
        $BuildNumber = "1"
    } else {
        $BuildNumber = $BuildNumber.Trim()
    }
    $FileVersion = "$AppVersion.$BuildNumber"

    Write-Host "===================================================="
    Write-Host "  Building $AppName (Windows $TargetArch) v$AppVersion (build $BuildNumber)"
    Write-Host "  Host: $HostArch | Target: $DotnetRid"
    Write-Host "  Mode: $(if ($EngineOnly) { 'ENGINE_ONLY' } else { 'FULL' })"
    Write-Host "===================================================="

    if ($EngineOnly -and -not (Test-Path $AppDir)) {
        throw "$AppDir does not exist yet. Run 'npm run build:win:app' first."
    }

    Write-Host "[1/6] Building web client (client/dist)..."
    npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "npm run build failed with exit code $LASTEXITCODE"
    }

    if (-not $EngineOnly) {
        if (-not (Test-Path $IconPath)) {
            Write-Host "[2/6] Generating app.ico..."
            & (Join-Path $ScriptDir "generate-icon.ps1") -OutputPath $IconPath
        } else {
            Write-Host "[2/6] Using existing app.ico..."
        }

        Write-Host "[3/6] Publishing self-contained WPF controller ($DotnetRid)..."
        if (Test-Path $AppDir) {
            Remove-Item -Path $AppDir -Recurse -Force
        }
        New-Item -ItemType Directory -Path $AppDir -Force | Out-Null

        dotnet publish $CsprojPath `
            -c Release `
            -r $DotnetRid `
            --self-contained true `
            -p:PublishSingleFile=false `
            -p:Version=$AppVersion `
            -p:FileVersion=$FileVersion `
            -o $AppDir
        if ($LASTEXITCODE -ne 0) {
            throw "dotnet publish failed with exit code $LASTEXITCODE"
        }

        Write-Host "[4/6] Bundling Windows $TargetArch Node.js runtime..."
        $resolvedNode = Resolve-WindowsNodeRuntime `
            -TargetArch $TargetArch `
            -HostArch $HostArch `
            -NodeVersion $BundledNodeVersion `
            -CacheRoot $NodeCacheDir `
            -TempRoot $BuildTmp `
            -ExplicitNodeBin $NodeBin

        New-Item -ItemType Directory -Path $EngineBinDir -Force | Out-Null
        $bundledNodeExe = Join-Path $EngineBinDir "node.exe"
        Copy-Item -Path $resolvedNode.NodeExe -Destination $bundledNodeExe -Force
        if (-not [string]::IsNullOrWhiteSpace($resolvedNode.LicensePath) -and (Test-Path $resolvedNode.LicensePath)) {
            Copy-Item -Path $resolvedNode.LicensePath -Destination (Join-Path $EngineBinDir "NODE-LICENSE") -Force
        } else {
            Write-Warning "Node.js LICENSE file not found next to $($resolvedNode.NodeExe) — skipping NODE-LICENSE."
        }

        if ($TargetArch -eq $HostArch) {
            $bundledNodeVer = (& $bundledNodeExe -v).Trim()
            Write-Host "    Bundled Windows $TargetArch Node.js: $bundledNodeVer (source: $($resolvedNode.Source))"
        } else {
            Write-Host "    Bundled Windows $TargetArch Node.js: v$BundledNodeVersion (cross-build on $HostArch; source: $($resolvedNode.Source))"
        }
    } else {
        Write-Host "[2/6] Skipping icon generation (ENGINE_ONLY)"
        Write-Host "[3/6] Skipping WPF publish (ENGINE_ONLY)"
        Write-Host "[4/6] Keeping bundled node.exe (ENGINE_ONLY)"
    }

    Write-Host "[5/6] Staging engine payload (server + client/dist + prod node_modules)..."
    foreach ($sub in @("server", "client", "node_modules")) {
        $target = Join-Path $EngineDir $sub
        if (Test-Path $target) {
            Remove-Item -Path $target -Recurse -Force
        }
    }
    New-Item -ItemType Directory -Path (Join-Path $EngineDir "client") -Force | Out-Null

    Copy-Item -Path (Join-Path $RootDir "server") -Destination (Join-Path $EngineDir "server") -Recurse -Force
    Copy-Item -Path (Join-Path $RootDir "client\dist") -Destination (Join-Path $EngineDir "client\dist") -Recurse -Force
    Copy-Item -Path (Join-Path $RootDir "package.json") -Destination (Join-Path $EngineDir "package.json") -Force
    Copy-Item -Path (Join-Path $RootDir "package-lock.json") -Destination (Join-Path $EngineDir "package-lock.json") -Force

    npm --prefix $EngineDir ci --omit=dev --no-audit --no-fund --ignore-scripts
    if ($LASTEXITCODE -ne 0) {
        throw "npm ci for staged engine failed with exit code $LASTEXITCODE"
    }

    $engineJson = @{
        schemaVersion = 1
        appVersion = $AppVersion
        entry = "server/index.js"
        statusPath = "/api/controller/status"
        fallbackStatusPath = "/api/state"
        tvPath = "/tv"
        remotePath = "/"
    } | ConvertTo-Json -Depth 4

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText((Join-Path $EngineDir "engine.json"), "$engineJson`n", $utf8NoBom)

    Copy-Item -Path (Join-Path $RootDir "LICENSE") -Destination (Join-Path $AppDir "LICENSE") -Force
    Copy-Item -Path (Join-Path $RootDir "THIRD_PARTY_NOTICES.md") -Destination (Join-Path $AppDir "THIRD_PARTY_NOTICES.md") -Force

    if (-not $EngineOnly -and -not $SkipZip) {
        Write-Host "[6/6] Packaging portable ZIP & SHA256SUMS ($TargetArch)..."
        $ZipName = "Party-Karaoke-$AppVersion-windows-$TargetArch.zip"
        $ZipPath = Join-Path $DistDir $ZipName
        if (Test-Path $ZipPath) {
            Remove-Item -Path $ZipPath -Force
        }

        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::CreateFromDirectory(
            $AppDir,
            $ZipPath,
            [System.IO.Compression.CompressionLevel]::Optimal,
            $true
        )

        $sumLines = @()
        $zipHash = Get-Sha256Hex -FilePath $ZipPath
        $sumLines += "$zipHash  $ZipName"

        if ($BuildInstaller) {
            $isccCandidates = @(
                (Get-Command ISCC.exe -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }),
                (Join-Path ${env:ProgramFiles(x86)} "Inno Setup 6\ISCC.exe"),
                (Join-Path $env:ProgramFiles "Inno Setup 6\ISCC.exe")
            ) | Where-Object { $_ -and (Test-Path $_) }

            $iscc = $isccCandidates | Select-Object -First 1
            if ($iscc) {
                $issPath = Join-Path $ScriptDir "installer.iss"
                & $iscc "/DMyAppVersion=$AppVersion" "/DMyAppArch=$TargetArch" $issPath
                if ($LASTEXITCODE -ne 0) {
                    throw "Inno Setup compiler failed with exit code $LASTEXITCODE"
                }
                $setupName = "Party-Karaoke-$AppVersion-windows-$TargetArch-setup.exe"
                $setupPath = Join-Path $DistDir $setupName
                if (Test-Path $setupPath) {
                    $setupHash = Get-Sha256Hex -FilePath $setupPath
                    $sumLines += "$setupHash  $setupName"
                }
            } else {
                Write-Warning "ISCC.exe (Inno Setup 6) not found — skipping setup .exe."
            }
        }

        $archSumsPath = Join-Path $DistDir "SHA256SUMS-windows-$TargetArch.txt"
        [System.IO.File]::WriteAllLines($archSumsPath, $sumLines, $utf8NoBom)

        # Combine all currently present per-arch checksums into SHA256SUMS-windows.txt
        $combinedMap = @{}
        Get-ChildItem -Path $DistDir -Filter "SHA256SUMS-windows-*.txt" -File | ForEach-Object {
            Get-Content -Path $_.FullName | ForEach-Object {
                $line = $_.Trim()
                if (-not [string]::IsNullOrWhiteSpace($line) -and $line -match '^([0-9a-f]{64})\s+(.+)$') {
                    $fileName = $Matches[2].Trim()
                    if (Test-Path (Join-Path $DistDir $fileName)) {
                        $combinedMap[$fileName] = "$($Matches[1].ToLowerInvariant())  $fileName"
                    }
                }
            }
        }
        $combinedLines = $combinedMap.Keys | Sort-Object | ForEach-Object { $combinedMap[$_] }
        $sumsPath = Join-Path $DistDir "SHA256SUMS-windows.txt"
        [System.IO.File]::WriteAllLines($sumsPath, $combinedLines, $utf8NoBom)

        Write-Host "ZIP ready: $ZipPath"
        Write-Host "Checksums: $archSumsPath"
    } else {
        Write-Host "[6/6] Skipping ZIP packaging"
    }

    Write-Host "Build completed successfully ($DotnetRid): $AppDir"
} finally {
    Pop-Location
}
