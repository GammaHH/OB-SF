param(
    [Parameter(Mandatory)][string]$Jdk,
    [Parameter(Mandatory)][string]$Inputs,
    [Parameter(Mandatory)][string]$Output
)
$ErrorActionPreference='Stop'
if(Test-Path -LiteralPath $Output){throw 'fresh output required'}
$dir=(New-Item -ItemType Directory -Path $Output).FullName
$java=(Get-Item -LiteralPath "$Jdk/bin/java.exe").FullName
$javac=(Get-Item -LiteralPath "$Jdk/bin/javac.exe").FullName
if(!(Select-String -LiteralPath "$Jdk/release" -Pattern '^JAVA_VERSION="25[."]')){throw 'JDK 25 required'}
foreach($var in 'JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS','JDK_JAVAC_OPTIONS'){
    if([Environment]::GetEnvironmentVariable($var)){throw "unexpected $var"}
}
$artifacts=[ordered]@{
    'InfinityExpansion-1.1.3.10.jar'='52E426A6297AABCC019C23A1E05AE7477EDD12CFB112DA7C03D2688A9B3C121B'
    'Slimefun-5.0.0-UNOFFICIAL.jar'='BA24C1EB2A5B148C4387457FA4DCFC710E48B0A9281CF5868715A3FA8807C4FC'
    'paper-api-26.1.2.build.74-stable.jar'='66D38EBFCC4FDE9241D925F5CF78B68CF39D93ECB9C99C263961BA7485A3C3BF'
    'adventure-api-4.26.1.jar'='551E536B9EA868F30E72C7900A309B35124EE7D4889FA3B3AED0910299751A26'
}
New-Item -ItemType Directory "$dir/input","$dir/classes"|Out-Null
foreach($name in $artifacts.Keys){
    Copy-Item -LiteralPath "$Inputs/$name" -Destination "$dir/input"
    if((Get-FileHash -LiteralPath "$dir/input/$name").Hash -ne $artifacts[$name]){throw "input mismatch $name"}
}
$files=Get-ChildItem "$PSScriptRoot/src" -File
$files|Copy-Item -Destination $dir
function Invoke-OfflineStage($stage,$exe,$arguments){
    $code=$null
    $completed=$false
    $arguments|Set-Content "$dir/$stage.args"
    $p=Start-Process -FilePath $exe -WorkingDirectory $dir -ArgumentList $arguments -NoNewWindow -Wait -PassThru -RedirectStandardOutput "$dir/$stage.out" -RedirectStandardError "$dir/$stage.err"
    $completed=$p.HasExited
    if($completed){$code=$p.ExitCode}
    "$completed $code"|Set-Content "$dir/$stage.result"
    if(!$completed -or $code -ne 0){throw "$stage failed"}
}
Invoke-OfflineStage compile $javac (@('-proc:none','-encoding','UTF-8','-d','classes')+@($files|Where-Object Extension -eq '.java'|ForEach-Object Name))
Get-ChildItem "$dir/classes/Bridge*.class" |ForEach-Object {"$($_.Name) $((Get-FileHash $_.FullName).Hash.ToLowerInvariant())"}|Set-Content -Encoding ascii "$dir/bridge-pins.txt"
$hash=(Get-FileHash "$dir/classes/Bridge.class").Hash.ToLowerInvariant()
$cp='classes;'+(($artifacts.Keys|ForEach-Object {"input/$_"}) -join ';')
Invoke-OfflineStage pins $java @('-XX:+DisableAttachMechanism','-Xverify:all','-cp',$cp,'Pins','input')
Invoke-OfflineStage suite $java @('-XX:+DisableAttachMechanism','-Xbootclasspath/a:classes','-Xverify:all','-cp',$cp,'Suite','input',$hash)
$out=Get-Content "$dir/suite.out"
foreach($n in 1..14){if(@($out -match "^T$n PASS ").Count -ne 1){throw "T$n not proven"}}
if($out[-1] -ne '14/14 offline, runtime disabled'){throw 'completion'}
foreach($case in 'setCharge','addCharge','removeCharge','missingParent','rootReg','nextSet','nextGet','nextStorage','lost','root','mark','power','clock','wrong','stale','fault','cleanup','return','throw','stack'){
    Invoke-OfflineStage "pair-$case" $java @('-XX:+DisableAttachMechanism','-Xint','-Xss384k','-Xverify:all','-cp',$cp,'PairTests',$case)
    if(!(Select-String -LiteralPath "$dir/pair-$case.out" -Pattern "^PASS $case")){throw $case}
}
if(Compare-Object (Get-Content "$PSScriptRoot/evidence/suite.out") $out -SyncWindow 0){throw 'review output differences'}
"REPLAY_MATCH 14/14"
