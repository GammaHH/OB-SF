#requires -Version 7.0
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$VaultRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$Collection = Join-Path $VaultRoot 'MC-物品資料庫'
$Commit = 'bc96011714c0eb3770bd641a3b86459ad5f860c7'
$Version = '26.3'
$ExpectedImages = 1658
$RunStamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$RunRoot = Join-Path $VaultRoot "開發資料\MC圖片匯入\$RunStamp"
$RestoreRoot = Join-Path $VaultRoot "開發資料\MC圖片還原點\$RunStamp"
$AssetRoot = Join-Path $Collection "圖片放置處\Minecraft-$Version-$($Commit.Substring(0, 12))"
$Utf8 = [Text.UTF8Encoding]::new($false)
$Rows = [Collections.Generic.List[object]]::new()
$Completed = $false

function Write-NewText([string]$File, [string]$Text) {
    $Bytes = $Utf8.GetBytes($Text)
    $Stream = [IO.File]::Open($File, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    try { $Stream.Write($Bytes, 0, $Bytes.Length) } finally { $Stream.Dispose() }
}

function Assert-Png([string]$File) {
    $Bytes = [IO.File]::ReadAllBytes($File)
    if ($Bytes.Length -lt 45 -or [Convert]::ToHexString($Bytes[0..7]) -ne '89504E470D0A1A0A') {
        throw "PNG signature 不符：$File"
    }
    if ([Text.Encoding]::ASCII.GetString($Bytes, 12, 4) -ne 'IHDR' -or
        [Convert]::ToHexString($Bytes[16..23]) -ne '0000010000000100' -or
        [Convert]::ToHexString($Bytes[($Bytes.Length - 12)..($Bytes.Length - 1)]) -ne '0000000049454E44AE426082') {
        throw "非預期的 256x256 PNG 結構：$File"
    }
    # Decode through Windows' PNG reader as well; a signature alone is insufficient.
    $Bitmap = [System.Drawing.Bitmap]::new($File)
    try {
        if ($Bitmap.Width -ne 256 -or $Bitmap.Height -ne 256) { throw "PNG 無法正確解碼：$File" }
    } finally { $Bitmap.Dispose() }
}

function Add-Row([string]$Name, [string]$Id, [string]$Status, [string]$Reason, [string]$Hash = '') {
    $Rows.Add([pscustomobject]@{ note = $Name; minecraft_id = $Id; status = $Status; reason = $Reason; sha256 = $Hash })
}

if (-not (Test-Path -LiteralPath $Collection -PathType Container)) { throw "找不到物品資料庫：$Collection" }
if ((Test-Path -LiteralPath $RunRoot) -or (Test-Path -LiteralPath $RestoreRoot)) { throw '時間戳輸出已存在，停止以避免覆寫' }
[IO.Directory]::CreateDirectory($RunRoot) | Out-Null
[IO.Directory]::CreateDirectory($RestoreRoot) | Out-Null
Add-Type -AssemblyName System.Drawing.Common

try {
    # Preserve the current collection, including uncommitted files, before any note/image changes.
    Copy-Item -LiteralPath $Collection -Destination (Join-Path $RestoreRoot 'MC-物品資料庫') -Recurse
    $BackupInventory = @(Get-ChildItem -LiteralPath (Join-Path $RestoreRoot 'MC-物品資料庫') -File -Recurse | ForEach-Object {
        $RelativePath = [IO.Path]::GetRelativePath((Join-Path $RestoreRoot 'MC-物品資料庫'), $_.FullName)
        $BackupHash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
        if ((Get-FileHash -LiteralPath (Join-Path $Collection $RelativePath) -Algorithm SHA256).Hash -ne $BackupHash) {
            throw "還原點與原檔雜湊不符：$RelativePath"
        }
        [pscustomobject]@{
            path = $RelativePath
            sha256 = $BackupHash
        }
    })
    Write-NewText (Join-Path $RestoreRoot 'sha256.json') (ConvertTo-Json -InputObject $BackupInventory -Depth 4)
    Write-Host "還原點：$RestoreRoot"

    $ZipFile = Join-Path $RunRoot 'source.zip'
    $ZipUrl = "https://codeload.github.com/Owen1212055/mc-assets/zip/$Commit"
    Write-Host "下載固定版本 Minecraft $Version：$Commit"
    Invoke-WebRequest -Uri $ZipUrl -OutFile $ZipFile -TimeoutSec 300
    $ZipHash = (Get-FileHash -LiteralPath $ZipFile -Algorithm SHA256).Hash
    $ExtractRoot = Join-Path $RunRoot 'source'
    Expand-Archive -LiteralPath $ZipFile -DestinationPath $ExtractRoot
    $SourceRoot = Join-Path $ExtractRoot "mc-assets-$Commit"
    $SourceReadme = [IO.File]::ReadAllText((Join-Path $SourceRoot 'README.md'))
    if ($SourceReadme -notmatch ('MC TOKEN-->' + [regex]::Escape($Version) + '<!--MC TOKEN')) { throw '來源 README 版本不符，尚未修改筆記' }
    $SourceImages = Join-Path $SourceRoot 'item-assets'
    $ImageFiles = @(Get-ChildItem -LiteralPath $SourceImages -Filter '*.png' -File)
    if ($ImageFiles.Count -ne $ExpectedImages) { throw "固定提交預期 $ExpectedImages 張 PNG，實際 $($ImageFiles.Count)；尚未修改筆記" }

    # Build and validate the complete plan before changing any notes.
    $Plan = [Collections.Generic.List[object]]::new()
    foreach ($Note in Get-ChildItem -LiteralPath $Collection -Filter '*.md' -File | Sort-Object Name) {
        $Original = [IO.File]::ReadAllBytes($Note.FullName)
        $HadBom = $Original.Length -ge 3 -and $Original[0] -eq 239 -and $Original[1] -eq 187 -and $Original[2] -eq 191
        $Text = [IO.File]::ReadAllText($Note.FullName)
        $Frontmatter = [regex]::Match($Text, '\A---\r?\n[\s\S]*?\r?\n---(?:\r?\n|\z)')
        $IdMatch = [regex]::Match($Frontmatter.Value, '(?m)^minecraft_id:\s*["'']?(minecraft:[a-z0-9_]+)["'']?\s*$')
        $Id = if ($IdMatch.Success) { $IdMatch.Groups[1].Value } else { '' }
        if ($Text -match '!\[\[' -or $Text -match '!\[[^\]\r\n]*\]\(') {
            Add-Row $Note.Name $Id 'preserved' '已有圖片，保留原文'
            continue
        }
        if (-not $Frontmatter.Success) {
            Add-Row $Note.Name $Id 'review' '無法定位 YAML；未修改，需人工補圖片'
            continue
        }
        $SourceFile = if ($Id) { Join-Path $SourceImages ($Id.Substring(10).ToUpperInvariant() + '.png') } else { '' }
        $Found = $Id -and (Test-Path -LiteralPath $SourceFile -PathType Leaf)
        $Hash = ''
        $Reason = if (-not $Id) { '缺少有效的 minecraft_id' } else { '固定版本素材庫沒有同 ID PNG' }
        if ($Found) {
            Assert-Png $SourceFile
            $Hash = (Get-FileHash -LiteralPath $SourceFile -Algorithm SHA256).Hash
            $Reason = 'minecraft_id 直接對應來源檔名；PNG 解碼通過'
        }
        $Newline = if ($Text.Contains("`r`n")) { "`r`n" } else { "`n" }
        $OutputName = if ($Found) { $Id.Substring(10) + '.png' } else { '' }
        $Insert = if ($Found) {
            "![[MC-物品資料庫/圖片放置處/Minecraft-$Version-$($Commit.Substring(0, 12))/$OutputName|100]]$Newline"
        } elseif ($Text -match '(?m)^#補圖片\s*$') { '' } else { "#補圖片$Newline" }
        $NewText = if ($Found) {
            $Body = $Text.Substring($Frontmatter.Length)
            $Body = [regex]::Replace($Body, '(?m)^#補圖片[\t ]*(?:\r?\n|\z)', '')
            $Text.Substring(0, $Frontmatter.Length) + $Insert + $Body
        } else { $Text.Insert($Frontmatter.Length, $Insert) }
        $Plan.Add([pscustomobject]@{
            Note = $Note; Original = $Original; Text = $NewText; HadBom = $HadBom
            Id = $Id; SourceFile = $SourceFile; Found = [bool]$Found; OutputName = $OutputName; Hash = $Hash; Reason = $Reason
        })
    }

    [IO.Directory]::CreateDirectory($AssetRoot) | Out-Null
    $ProvenanceFile = Join-Path $AssetRoot '來源說明.md'
    $Provenance = @(
        '# Minecraft 物品圖片來源', '',
        "- Minecraft Java：$Version", "- 來源提交：$Commit",
        "- 來源：https://github.com/Owen1212055/mc-assets/tree/$Commit/item-assets",
        "- 本次下載壓縮檔 SHA256：$ZipHash",
        '- 原生物品欄渲染，256×256 PNG；以 minecraft_id 去掉命名空間後直接對應大寫檔名。',
        '- Minecraft 素材權利屬 Mojang / Microsoft；來源庫未附獨立 LICENSE。',
        '- 本機筆記保存用途，不代表取得素材重新授權或再散布許可。',
        '- 使用規範：https://www.minecraft.net/en-us/usage-guidelines',
        '- EULA：https://www.minecraft.net/en-us/eula'
    ) -join "`r`n"
    if (-not (Test-Path -LiteralPath $ProvenanceFile)) { Write-NewText $ProvenanceFile $Provenance }
    foreach ($Entry in $Plan) {
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($Entry.Note.FullName)) -ne [Convert]::ToBase64String($Entry.Original)) {
            throw "筆記在規劃後被其他程式修改，停止：$($Entry.Note.Name)"
        }
        if ($Entry.Found) {
            $Destination = Join-Path $AssetRoot $Entry.OutputName
            if (Test-Path -LiteralPath $Destination) {
                if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Entry.Hash) {
                    throw "同名圖片內容不同，停止：$Destination"
                }
            } else { [IO.File]::Copy($Entry.SourceFile, $Destination, $false) }
            if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Entry.Hash) { throw "圖片複製驗證失敗：$Destination" }
        }
        $Encoding = [Text.UTF8Encoding]::new($Entry.HadBom)
        [IO.File]::WriteAllText($Entry.Note.FullName, $Entry.Text, $Encoding)
        if ([IO.File]::ReadAllText($Entry.Note.FullName) -cne $Entry.Text) { throw "筆記寫入驗證失敗：$($Entry.Note.Name)" }
        Add-Row $Entry.Note.Name $Entry.Id $(if ($Entry.Found) { 'added' } else { 'missing' }) $Entry.Reason $Entry.Hash
        Write-Host "$(if ($Entry.Found) { '補圖' } else { '#補圖片' })：$($Entry.Note.Name)"
    }
    $Completed = $true
} catch {
    Write-NewText (Join-Path $RunRoot 'failure.txt') ($_ | Out-String)
    throw
} finally {
    $Report = [ordered]@{
        completed = $Completed; minecraft_version = $Version; source_commit = $Commit
        source = "https://github.com/Owen1212055/mc-assets/tree/$Commit"
        archive_sha256 = $ZipHash; restore_point = $RestoreRoot
        rights = 'Minecraft 素材權利屬 Mojang / Microsoft；來源庫未附獨立 LICENSE。保留本機使用與來源記錄，不代表取得素材再散布授權。'
        entries = @($Rows.ToArray())
    }
    Write-NewText (Join-Path $RunRoot 'report.json') (ConvertTo-Json -InputObject $Report -Depth 6)
    $Missing = @($Rows | Where-Object { $_.status -in @('missing', 'review') })
    $MissingLines = @('# 待補圖片', '', "版本：$Version；來源提交：$Commit", '')
    $MissingLines += @($Missing | ForEach-Object { "- $($_.note)：$($_.minecraft_id)；$($_.reason)" })
    if ($Missing.Count -eq 0) { $MissingLines += $(if ($Completed) { '無缺圖。' } else { '作業未完成，缺圖清單尚未完整產生。' }) }
    Write-NewText (Join-Path $RunRoot 'missing.md') ($MissingLines -join "`r`n")
    Write-Host "完成狀態：$Completed；已補圖 $(@($Rows | Where-Object status -eq 'added').Count)；保留 $(@($Rows | Where-Object status -eq 'preserved').Count)；待補 $($Missing.Count)"
    Write-Host "報告：$RunRoot"
    Write-Host "還原點：$RestoreRoot"
}
