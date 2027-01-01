param([Parameter(Mandatory)][string]$Server,
      [string]$Jdk=$env:JAVA_HOME)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$run=Join-Path $PSScriptRoot ('runs/'+(Get-Date -Format yyyyMMdd-HHmmss-ffff))
if(Test-Path $run){throw 'Duplicate run'}
New-Item -ItemType Directory "$run/classes" | Out-Null
function Invoke-ProbeTool([string]$Tool,[string[]]$Arguments,[string]$Label){
    $exe=(Get-Item -LiteralPath $Tool).FullName
    $code=$null
    $complete=$false
    $info=[Diagnostics.ProcessStartInfo]::new($exe)
    $info.WorkingDirectory=$PSScriptRoot
    $info.UseShellExecute=$false
    $info.RedirectStandardOutput=$true
    $info.RedirectStandardError=$true
    foreach($a in $Arguments){$info.ArgumentList.Add($a)}
    $proc=[Diagnostics.Process]::Start($info)
    $out=$proc.StandardOutput.ReadToEndAsync()
    $err=$proc.StandardError.ReadToEndAsync()
    $proc.WaitForExit()
    $complete=$proc.HasExited
    if(!$complete){throw 'Incomplete'}
    $code=$proc.ExitCode
    Set-Content "$run/$Label.stdout.log" $out.Result
    Set-Content "$run/$Label.stderr.log" $err.Result
    Write-Output "$Label completed=$complete exit=$code $run"
    if($code -ne 0){throw "$($err.Result) $($out.Result)"}
}
$sf=Get-Item "$Server/plugins/Slimefun-5.0.0-UNOFFICIAL.jar"
if((Get-FileHash $sf).Hash -ne 'BA24C1EB2A5B148C4387457FA4DCFC710E48B0A9281CF5868715A3FA8807C4FC'){throw 'Core drift'}
$libs=(Get-ChildItem "$Server/libraries" -Recurse -Filter *.jar).FullName
if(!($libs -match 'paper-api-26\.1\.2\.build\.74-stable\.jar$')){throw 'Paper drift'}
$cp=(@($sf.FullName)+$libs) -join ';'
Invoke-ProbeTool "$Jdk/bin/javac.exe" @('-proc:none','-encoding','UTF-8','-cp',$cp,'-d',"$run/classes",'Passive.java','Trace.java','Evidence.java') compile
Copy-Item plugin.yml "$run/classes"
Invoke-ProbeTool "$Jdk/bin/jar.exe" @('--create','--file',"$run/PassiveDiscovery.jar",'-C',"$run/classes",'.') jar
$zip=[IO.Compression.ZipFile]::OpenRead("$run/PassiveDiscovery.jar")
try {foreach($name in 'plugin.yml','obsf/discovery/Passive.class','obsf/discovery/Trace.class','obsf/discovery/Evidence.class'){
    if(!$zip.GetEntry($name).Length){throw "Missing $name"}
}} finally {$zip.Dispose()}
$addons=Get-ChildItem "$Server/plugins" -Filter *.jar | Where-Object Name -Match '^(ExoticGarden|DynaTech|Networks|Supreme|InfinityExpansion)-'
if($addons.Count -ne 5){throw 'Addon set drift'}
foreach($jar in $addons) {
    $id=$jar.Name.Split('-')[0].ToLowerInvariant()
    $expected=Get-Content "../../Addon Forward/$id.expected.json" -Raw | ConvertFrom-Json
    if((Get-FileHash $jar).Hash -ne ($expected.jars | Where-Object plugin -eq $expected.pluginName).sha256){throw "$id drift"}
}
Invoke-ProbeTool "$Jdk/bin/javac.exe" @('-proc:none','-cp',"$run/classes;$cp",'-d',"$run/check",'TraceCheck.java') testcompile
Invoke-ProbeTool "$Jdk/bin/java.exe" @('-cp',"$run/check;$run/classes;$cp",'obsf.discovery.TraceCheck',$run) writer
$traces=Get-Content "$run/writer.stdout.log" | Where-Object {$_ -match '\.jsonl$'}
if($traces.Count -ne 4){throw 'Trace files missing'}
Invoke-ProbeTool (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source @('check.cjs',$traces[0],$traces[1],$traces[2],$traces[3]) replay
Get-Content "$run/replay.stdout.log"
Invoke-ProbeTool (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source @('r2.test.cjs') r2
if(!(Get-Content "$run/r2.stdout.log" -Raw | ConvertFrom-Json).drain.corroborated){throw 'R2 evidence missing'}

Invoke-ProbeTool (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source @('closure.test.cjs') closure
