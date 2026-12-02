[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$PaperServerDirectory,
    [Parameter(Mandatory)][string]$JavaBin,
    [string]$RegistrySf5Jar
)

$ErrorActionPreference = 'Stop'
$Project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$Libraries = Join-Path (Resolve-Path -LiteralPath $PaperServerDirectory).Path 'libraries'
$Source = Join-Path $PSScriptRoot 'java/furnace-proof'
$MainClass = 'FurnaceProof'
$ArtifactName = 'ObsfFurnaceProof.jar'
$BuildLabel = 'furnace-proof'
$Jars = @(Get-ChildItem -LiteralPath $Libraries -Recurse -File -Filter '*.jar')
if (-not ($Jars.Name -like 'paper-api-26.1.2*.jar') -or -not ($Jars.Name -like 'gson-*.jar')) {
    throw 'Expected Paper 26.1.2 API and Gson under the bootstrapped server libraries directory'
}
$ClasspathEntries = @($Jars.FullName)
if ($RegistrySf5Jar) {
    $Sf5 = Get-FileHash -LiteralPath $RegistrySf5Jar -Algorithm SHA256
    if ($Sf5.Hash -notin @(
        'f55657a8f6158957f301ff925c9f2481eef7d871712fbbbaa2687be29371b914',
        '5dca3ca6f1bc4995ed1518a8caf22da73280e6dd8ff3b4ed0ff345d4b45ff261'
    )) { throw 'Expected the verified SF5 v5.3.3 JAR or PR #13 locale repack' }
    $ClasspathEntries += $Sf5.Path
    $Source = Join-Path $PSScriptRoot 'java/sf5-registry'
    $MainClass = 'Sf5RegistryExporter'
    $ArtifactName = 'ObsfSf5Registry.jar'
    $BuildLabel = 'sf5-registry'
}
$Build = Join-Path $Project ('開發資料/logs/' + $BuildLabel + '-build-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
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
$Classpath = $ClasspathEntries -join [IO.Path]::PathSeparator
$Compile = @('-encoding', 'UTF-8', '-classpath', $Classpath, '-d', $Classes, (Join-Path $Source "$MainClass.java"))
@($Compile | ForEach-Object { '"' + $_.Replace('\', '/') + '"' }) | Set-Content -LiteralPath $ArgumentsFile -Encoding utf8NoBOM
Invoke-Foreground 'javac' @('@' + $ArgumentsFile)
Copy-Item -LiteralPath (Join-Path $Source 'plugin.yml') -Destination $Classes
$Artifact = Join-Path $Build $ArtifactName
Invoke-Foreground 'jar' @('--create', '--file', $Artifact, '-C', $Classes, '.')
$Zip = [IO.Compression.ZipFile]::OpenRead($Artifact)
try {
    foreach ($Entry in "$MainClass.class", 'plugin.yml') {
        if (-not $Zip.GetEntry($Entry)?.Length) { throw "Missing JAR entry: $Entry" }
    }
} finally { $Zip.Dispose() }
Get-FileHash -LiteralPath $Artifact -Algorithm SHA256
