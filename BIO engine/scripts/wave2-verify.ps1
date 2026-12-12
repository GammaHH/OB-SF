#Requires -Version 7
param(
    [string]$Research = 'D:\OB-SF-Wave2',
    [string]$Compat = 'D:\OB-SF-Wave2-compat',
    [string]$Cache = "$env:LOCALAPPDATA\Temp\claude\s\493634835532\scratchpad",
    [string]$CoreRoot = 'D:\OB-SF\參考資料\Slimefun5-source',
    [string]$OutDir = "D:\OB-SF\logs\wave2-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
)
$ErrorActionPreference = 'Stop'
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
foreach ($path in $Research, $Compat, "$Cache\addons\ExoticGarden", "$Cache\addons\Supreme", "$Cache\upstream\sf5b", $CoreRoot) {
    if (-not (Test-Path -LiteralPath $path)) { throw "缺少：$path" }
}
if (Test-Path -LiteralPath $OutDir) { throw "輸出資料夾已存在：$OutDir" }
New-Item -ItemType Directory -Force $OutDir | Out-Null

function Invoke-Step([string]$Name, [string]$Folder, [string[]]$Arguments) {
    $code = $null
    Push-Location -LiteralPath $Folder
    try {
        & $node @Arguments 1> "$OutDir\$Name.stdout.log" 2> "$OutDir\$Name.stderr.log"
        $code = $LASTEXITCODE
    } finally { Pop-Location }
    Write-Host "$Name exit=$code"
    [pscustomobject]@{ step = $Name; exit = $code; folder = $Folder; head = (git -C $Folder rev-parse HEAD) }
}

$base = '3d284a62778991708f69274e4830c464e4aa8589'
$results = @(
    Invoke-Step 'tests' $Compat @('--test', 'tests/minecraft-vanilla-pipeline/*.test.cjs')
    foreach ($target in 'ca6baeb6', '26506dd7') {
        Invoke-Step "upstream-$target" $Compat @('BIO engine/scripts/ob-cli.cjs', 'upstream', "--repo=$Cache\upstream\sf5b",
            "--base=$base", "--target=$target", '--replay', "--out=$OutDir\upstream-$target")
    }
    Invoke-Step 'addon-exoticgarden' $Research @('BIO engine/scripts/addon-parser.cjs', '--addon=exoticgarden',
        "--source-root=$Cache\addons\ExoticGarden", "--core-root=$CoreRoot", '--minecraft-version=26.1.2', "--out=$OutDir\exoticgarden")
    Invoke-Step 'addon-supreme' $Research @('BIO engine/scripts/addon-parser.cjs', '--addon=supreme',
        "--source-root=$Cache\addons\Supreme", "--core-root=$CoreRoot", "--out=$OutDir\supreme")
    Invoke-Step 'health' $Research @('BIO engine/scripts/ob-cli.cjs', 'health', "--vault=$Research", '--scope=formal', "--out=$OutDir\health")
)
$results | ConvertTo-Json | Set-Content -LiteralPath "$OutDir\summary.json"
Write-Host "完成：$OutDir"
