param(
    [switch]$SkipZip,
    [switch]$EngineOnly,
    [switch]$BuildInstaller,
    [string]$NodeBin = ""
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

# Ensure dotnet is on PATH if freshly installed
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    $dotnetDir = Join-Path $env:ProgramFiles "dotnet"
    if (Test-Path (Join-Path $dotnetDir "dotnet.exe")) {
        $env:Path = "$dotnetDir;$env:Path"
    }
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WindowsDir = Resolve-Path (Join-Path $ScriptDir "..")
$RootDir = Resolve-Path (Join-Path $WindowsDir "..")
$DistDir = Join-Path $RootDir "dist-windows"
$AppName = "Party Karaoke"
$AppDir = Join-Path $DistDir $AppName
$EngineDir = Join-Path $AppDir "engine"
$EngineBinDir = Join-Path $EngineDir "bin"
$CsprojPath = Join-Path $WindowsDir "src\PartyKaraokeController\PartyKaraokeController.csproj"
$IconPath = Join-Path $WindowsDir "src\PartyKaraokeController\Resources\app.ico"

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
    Write-Host "  Building $AppName (Windows x64) v$AppVersion (build $BuildNumber)"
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

        Write-Host "[3/6] Publishing self-contained WPF controller (win-x64)..."
        if (Test-Path $AppDir) {
            Remove-Item -Path $AppDir -Recurse -Force
        }
        New-Item -ItemType Directory -Path $AppDir -Force | Out-Null

        dotnet publish $CsprojPath `
            -c Release `
            -r win-x64 `
            --self-contained true `
            -p:PublishSingleFile=false `
            -p:Version=$AppVersion `
            -p:FileVersion=$FileVersion `
            -o $AppDir
        if ($LASTEXITCODE -ne 0) {
            throw "dotnet publish failed with exit code $LASTEXITCODE"
        }

        Write-Host "[4/6] Bundling Windows x64 Node.js runtime..."
        if ([string]::IsNullOrWhiteSpace($NodeBin)) {
            $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
            if ($nodeCmd) {
                $NodeBin = $nodeCmd.Source
            }
        }
        if ([string]::IsNullOrWhiteSpace($NodeBin) -or -not (Test-Path $NodeBin)) {
            throw "Node.js binary (node.exe) not found. Install Node.js 22+ (recommended: 24 LTS) or pass -NodeBin."
        }
        New-Item -ItemType Directory -Path $EngineBinDir -Force | Out-Null
        $bundledNodeExe = Join-Path $EngineBinDir "node.exe"
        Copy-Item -Path $NodeBin -Destination $bundledNodeExe -Force
        $nodeLicenseCandidate = Join-Path (Split-Path -Parent $NodeBin) "LICENSE"
        if (Test-Path $nodeLicenseCandidate) {
            Copy-Item -Path $nodeLicenseCandidate -Destination (Join-Path $EngineBinDir "NODE-LICENSE") -Force
        } else {
            Write-Warning "Node.js LICENSE file not found next to $NodeBin — skipping NODE-LICENSE."
        }
        $bundledNodeVer = (& $bundledNodeExe -v).Trim()
        Write-Host "    Bundled Windows Node.js: $bundledNodeVer"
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
        Write-Host "[6/6] Packaging portable ZIP & SHA256SUMS-windows.txt..."
        $ZipName = "Party-Karaoke-$AppVersion-win-x64.zip"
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
                & $iscc "/DMyAppVersion=$AppVersion" $issPath
                if ($LASTEXITCODE -ne 0) {
                    throw "Inno Setup compiler failed with exit code $LASTEXITCODE"
                }
                $setupName = "Party-Karaoke-$AppVersion-win-x64-setup.exe"
                $setupPath = Join-Path $DistDir $setupName
                if (Test-Path $setupPath) {
                    $setupHash = Get-Sha256Hex -FilePath $setupPath
                    $sumLines += "$setupHash  $setupName"
                }
            } else {
                Write-Warning "ISCC.exe (Inno Setup 6) not found — skipping setup .exe."
            }
        }

        $sumsPath = Join-Path $DistDir "SHA256SUMS-windows.txt"
        [System.IO.File]::WriteAllLines($sumsPath, $sumLines, $utf8NoBom)
        Write-Host "ZIP ready: $ZipPath"
    } else {
        Write-Host "[6/6] Skipping ZIP packaging"
    }

    Write-Host "Build completed successfully: $AppDir"
} finally {
    Pop-Location
}
