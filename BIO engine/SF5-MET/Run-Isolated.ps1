#requires -Version 7
param([Parameter(Mandatory)][string]$Source,[Parameter(Mandatory)][string]$Build,
      [Parameter(Mandatory)][string]$JavaHome,[string]$Node='C:\Program Files\nodejs\node.exe')
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../../開發資料/MET-R4").Path
$src=(Resolve-Path -LiteralPath $Source).Path
if($src -ne "$env:USERPROFILE\Desktop\遊戲相關\SlimeFun5"){throw 'unknown source'}
$Node=(Get-Item $Node).FullName
$java=(Get-Item "$JavaHome/bin/java.exe").FullName
if((Get-Item $Node).VersionInfo.FileMajorPart -ne 24 -or (Get-Item $java).VersionInfo.ProductVersion -notlike '25*'){throw 'runtime identity'}
$buildDir=(Resolve-Path $Build).Path
if((Split-Path $buildDir -Parent) -ne $root){throw 'toolchain root'}
$name='lab-'+(Get-Date -Format yyyyMMddHHmmssfff)
$target=Join-Path $root $name
if(Test-Path $target){throw 'collision'}
function Save-MetJarEvidence($file){
    Get-ChildItem -LiteralPath "$src/plugins" -File -Filter '*.jar'|Sort-Object Name|ForEach-Object {
        [pscustomobject]@{file=$_.Name;sha256=(Get-FileHash -LiteralPath $_.FullName).Hash}
    }|ConvertTo-Json|Set-Content $file
}
function Start-MetStep([string]$tag,[string[]]$argv){
    $ec=$null;$done=$false
    $prefix="$root/logs/$name-$tag"
    if(Test-Path "$prefix*"){throw 'log collision'}
    $quoted=$argv|ForEach-Object {'"'+$_+'"'}
    $p=Start-Process -FilePath $Node -ArgumentList $quoted -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$prefix.out" -RedirectStandardError "$prefix.err"
    $done=$p.HasExited
    if($done){$ec=$p.ExitCode}
    "$prefix completed=$done exit=$ec"|Tee-Object -FilePath "$prefix.status"
    if(!$done -or $ec -ne 0 -or !(Get-Item "$prefix.out").Length){throw $tag}
}
$lease=[IO.File]::Open("$root/guard.lock",'OpenOrCreate','ReadWrite','None')
try{
    Save-MetJarEvidence "$root/logs/$name-before.json"
    Start-MetStep prepare @("$PSScriptRoot/prepare-lab.cjs",$src,$buildDir,$name,'p6')
    if(!(Select-String -LiteralPath "$src/eula.txt" -Pattern '^eula=true$' -Quiet)){throw 'no existing acceptance'}
    foreach($f in 'eula.txt','cache','libraries','versions'){
        $s=Get-Item -LiteralPath "$src/$f"
        if($s.LinkType -or ($s.PSIsContainer -and (Get-ChildItem -LiteralPath $s.FullName -Recurse -Attributes ReparsePoint|Select-Object -First 1))){throw 'linked dependency'}
        Copy-Item -LiteralPath $s.FullName -Destination "$target/$f" -Recurse
    }
    $metrics=New-Item -ItemType Directory "$target/plugins/bStats"
    'enabled: false'|Set-Content "$metrics/config.yml"
    $os=Get-CimInstance Win32_OperatingSystem
    $guard=[ordered]@{name=$name;freeMiB=[int]($os.FreePhysicalMemory/1024);freeGiB=[math]::Floor((Get-PSDrive D).Free/1GB);
        javaCount=@(Get-Process -Name java,javaw -ErrorAction SilentlyContinue).Count;
        portBusy=([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 25753);
        processors=[Environment]::ProcessorCount;at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()}
    $guard.pass=$guard.freeMiB -ge 8192 -and $guard.freeGiB -ge 10 -and $guard.javaCount -eq 0 -and !$guard.portBusy -and $guard.processors -ge 4
    $guard|ConvertTo-Json|Tee-Object -FilePath "$root/logs/$name-guard.json"
    if(!$guard.pass){throw 'Resource Guard HOLD'}
    $guard|ConvertTo-Json|Set-Content "$target/guard.pass"
    Start-MetStep runtime @("$PSScriptRoot/lab-run.cjs",$java,$name)
    if(!(Test-Path "$target/fixture.json")){throw 'fixture missing'}
}finally{
    $lease.Dispose()
    Save-MetJarEvidence "$root/logs/$name-after.json"
    if((Get-FileHash "$root/logs/$name-before.json").Hash -ne (Get-FileHash "$root/logs/$name-after.json").Hash){throw 'source JAR drift'}
    'Original plugin JAR hashes unchanged'
}
