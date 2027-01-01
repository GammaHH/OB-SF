#requires -Version 7
param([Parameter(Mandatory)][string]$Package,[string]$Node='C:\Program Files\nodejs\node.exe')
$ErrorActionPreference='Stop'
$Node=(Get-Item -LiteralPath $Node).FullName
if((Get-Item -LiteralPath $Node).VersionInfo.FileMajorPart -ne 24){throw 'Node 24 required'}
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$Package=(Resolve-Path -LiteralPath $Package).Path
$inputs=Join-Path $Package 'inputs'
[void][IO.Directory]::CreateDirectory((Join-Path $root '開發資料'))
$dest=Join-Path $root ('開發資料/met-replay-'+(Get-Date -Format yyyyMMddHHmmssfff))
if(Test-Path "$dest*"){throw 'output collision'}
function Invoke-MetForeground([string]$Tool,[string[]]$Arguments) {
    $ec=$null
    $complete=$false
    $out="$dest-$Tool.log"
    $err="$dest-$Tool.err"
    $argv=@("$PSScriptRoot/$Tool.cjs")+$Arguments
    $quoted=$argv|ForEach-Object {'"'+$_+'"'}
    $p=Start-Process -FilePath $Node -ArgumentList $quoted -WorkingDirectory $root -Wait -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err
    $complete=$p.HasExited
    if($complete){$ec=$p.ExitCode}
    "$Tool complete=$complete exit=$ec"
    Get-Content -LiteralPath $err
    if(!$complete -or $ec -ne 0 -or !(Get-Item $out).Length){throw $Tool}
}
$files='registry.json','Normalized Recipes.json','dynatech.candidates.json','exoticgarden.candidates.json','infinityexpansion.candidates.json','networks.candidates.json','supreme.candidates.json' | ForEach-Object {Join-Path $inputs $_}
Invoke-MetForeground inventory (@($dest)+$files)
Invoke-MetForeground verify @($dest,$files[1])
if(Test-Path "$Package/live.json"){
    Invoke-MetForeground audit-core @($inputs,"$dest/registry.json","$dest/p5-audit.json")
    Invoke-MetForeground verify-live @($Package,"$Package/bundle","$Package/fixture.json","$dest/live.json")
    Invoke-MetForeground reconcile @($dest,"$dest/live.json")
    foreach($extra in 'live.json','p5-audit.json','reconciliation.json'){
        if((Get-FileHash "$dest/$extra").Hash -ne (Get-FileHash "$Package/results/$extra").Hash){throw "drift $extra"}
    }
    '3/3 R4 SHA-256 match'
}
foreach($name in 'coverage.csv','rates.json','registry.json','research.json','decision-example.md','manual.csv','summary.json','classes.json','queue.json','layers.json','layers-summary.json'){
    if ((Get-FileHash -LiteralPath "$dest/$name").Hash -ne (Get-FileHash -LiteralPath "$Package/results/$name").Hash){throw "drift $name"}
}
"11/11 SHA-256 match $dest"
