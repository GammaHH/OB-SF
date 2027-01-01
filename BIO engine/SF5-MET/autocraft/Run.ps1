param([Parameter(Mandatory)][string]$Node,[Parameter(Mandatory)][string]$JavaHome)
$ErrorActionPreference='Stop'
$root=[IO.Path]::GetFullPath("$PSScriptRoot/../../../開發資料/MET-I1-AUTOCRAFT-TIMING-01")
$src='D:/SF5-TestServer'
$sf='plugins/Slimefun-5.0.0-UNOFFICIAL.jar'
$Node=(Get-Item $Node).FullName
$java=(Get-Item "$JavaHome/bin/java.exe").FullName
if((Get-Item $Node).VersionInfo.FileMajorPart -ne 24 -or (Get-Item $java).VersionInfo.ProductVersion -notlike '25*'){throw 'runtime identity'}
$name='lab-'+(Get-Date -Format yyyyMMddHHmmssfff)
$target="$root/$name"
function Invoke-ProbeStep([string]$tag,[string]$exe,[string[]]$argv){
    $ec=$null;$done=$false
    $prefix="$root/$name-$tag"
    if(Test-Path "$prefix*"){throw 'log collision'}
    $quoted=$argv|ForEach-Object {'"'+$_+'"'}
    $path=(Get-Item $exe).FullName
    "$path $quoted"|Set-Content "$prefix.cmd.txt"
    $p=Start-Process -FilePath $path -ArgumentList $quoted -Wait -PassThru -NoNewWindow -RedirectStandardOutput "$prefix.out" -RedirectStandardError "$prefix.err"
    $done=$p.HasExited
    if($done){$ec=$p.ExitCode}
    "$done $ec"|Set-Content "$prefix.status"
    if(!$done -or $ec -ne 0){throw "$prefix failed"}
}
[void][IO.Directory]::CreateDirectory($root)
$lease=[IO.File]::Open("$root/guard.lock",'OpenOrCreate','ReadWrite','None')
try {
    if((Get-FileHash "$src/$sf").Hash -ne '5DCA3CA6F1BC4995ED1518A8CAF22DA73280E6DD8FF3B4ED0FF345D4B45FF261' -or
       (Get-FileHash "$src/paper.jar").Hash -ne '1D70B1DAB9CF4A6DE615209A536F3A45A2186240253C428213CE2188AB95E5F7'){throw 'jar drift'}
    $null=New-Item -ItemType Directory $target
    $name
    $null=New-Item -ItemType Directory "$target/classes","$target/plugins/Slimefun"
    $classpath=@("$src/$sf")+(Get-ChildItem "$src/libraries" -Recurse -Filter *.jar).FullName
    ('-proc:none -encoding UTF-8 -classpath "'+($classpath -join ';')+'" -d "'+$target+'/classes" "'+$PSScriptRoot+'/TimingProbe.java"').Replace('\','/')|Set-Content "$target/args.txt"
    Invoke-ProbeStep compile "$JavaHome/bin/javac.exe" @("@$target/args.txt")
    @('name: TimingProbe','version: 1.0.0','main: obsf.TimingProbe',"api-version: '1.21'",'depend: [Slimefun]')|Set-Content "$target/classes/plugin.yml"
    Invoke-ProbeStep jar "$JavaHome/bin/jar.exe" @('--create','--file',"$target/plugins/TimingProbe.jar",'-C',"$target/classes",'.')
    Invoke-ProbeStep properties $Node @("$PSScriptRoot/properties.cjs",$target)
    Copy-Item "$src/$sf","$src/paper.jar" -Destination $target
    Move-Item -LiteralPath "$target/Slimefun-5.0.0-UNOFFICIAL.jar" -Destination "$target/plugins"
    @('options:','  auto-update: false','  metrics-service: false','  backup-data: false','metrics:','  auto-update: false','URID:','  custom-ticker-delay: 10','  enable-tickers: true')|Set-Content "$target/plugins/Slimefun/config.yml"
    $hashes=foreach($file in $sf,'paper.jar','plugins/TimingProbe.jar','plugins/Slimefun/config.yml','server.properties'){
        @{target=$file;sha256=(Get-FileHash "$target/$file").Hash.ToLower()}
    }
    @{hashes=$hashes}|ConvertTo-Json -Depth 4|Set-Content "$target/plan.json"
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
    $guard|ConvertTo-Json|Tee-Object -FilePath "$root/$name-guard.json"
    if(!$guard.pass){throw 'Resource Guard HOLD'}
    $guard|ConvertTo-Json|Set-Content "$target/guard.pass"
    Invoke-ProbeStep runtime $Node @("$PSScriptRoot/runtime.cjs",$java,$name)
    $raw="$target/fixture.json"
    if(!(Test-Path $raw)){throw 'missing capture'}
    Invoke-ProbeStep analyze $Node @("$PSScriptRoot/analyze.cjs",$raw)
    $result=Get-Content "$root/$name-analyze.out" -Raw|ConvertFrom-Json
    if($result.successes -ne 168 -or $result.rows.Count -ne 21){throw 'capture coverage'}
    $result.summary|ConvertTo-Json -Depth 5
    Get-FileHash $raw,"$root/$name-analyze.out"
} finally {$lease.Dispose()}
