[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$PaperServerDirectory,
    [Parameter(Mandatory)][string]$JavaBin
)

$ErrorActionPreference = 'Stop'
$Project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$Libraries = Join-Path (Resolve-Path -LiteralPath $PaperServerDirectory).Path 'libraries'
$Source = Join-Path $PSScriptRoot 'java/furnace-proof'
$Jars = @(Get-ChildItem -LiteralPath $Libraries -Recurse -File -Filter '*.jar')
if (-not ($Jars.Name -like 'paper-api-26.1.2*.jar') -or -not ($Jars.Name -like 'gson-*.jar')) {
    throw 'Expected Paper 26.1.2 API and Gson under the bootstrapped server libraries directory'
}
$Build = Join-Path $Project ('開發資料/logs/furnace-proof-build-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
if (Test-Path -LiteralPath $Build) { throw "Output already exists: $Build" }
$Classes = (New-Item -ItemType Directory -Path (Join-Path $Build 'classes')).FullName

function Invoke-Foreground($Name, [string[]]$ToolArguments) {
    $ExitCode = $null
    $Completed = $false
    $Parameters = @{
        FilePath = Join-Path $JavaBin "$Name.exe"
        ArgumentList = @($ToolArguments | ForEach-Object { '"' + $_ + '"' })
        WorkingDirectory = $Project
        Wait = $true; PassThru = $true; NoNewWindow = $true; ErrorAction = 'Stop'
        RedirectStandardOutput = Join-Path $Build "$Name.stdout.log"
        RedirectStandardError = Join-Path $Build "$Name.stderr.log"
    }
    $Process = Start-Process @Parameters
    $Completed = $Process.HasExited
    if ($Completed) { $ExitCode = $Process.ExitCode }
    Write-Host "$Name Completed=$Completed ExitCode=$ExitCode"
    if (-not $Completed -or $ExitCode -ne 0) { throw "See $Build/$Name.*.log" }
}

$ArgumentsFile = Join-Path $Build 'javac.args'
$Classpath = $Jars.FullName -join [IO.Path]::PathSeparator
$Compile = @('-encoding', 'UTF-8', '-classpath', $Classpath, '-d', $Classes, (Join-Path $Source 'FurnaceProof.java'))
@($Compile | ForEach-Object { '"' + $_.Replace('\', '/') + '"' }) | Set-Content -LiteralPath $ArgumentsFile -Encoding utf8NoBOM
Invoke-Foreground 'javac' @('@' + $ArgumentsFile)
Copy-Item -LiteralPath (Join-Path $Source 'plugin.yml') -Destination $Classes
$Artifact = Join-Path $Build 'ObsfFurnaceProof.jar'
Invoke-Foreground 'jar' @('--create', '--file', $Artifact, '-C', $Classes, '.')
$Zip = [IO.Compression.ZipFile]::OpenRead($Artifact)
try {
    foreach ($Entry in 'FurnaceProof.class', 'plugin.yml') {
        if (-not $Zip.GetEntry($Entry)?.Length) { throw "Missing JAR entry: $Entry" }
    }
} finally { $Zip.Dispose() }
Get-FileHash -LiteralPath $Artifact -Algorithm SHA256
