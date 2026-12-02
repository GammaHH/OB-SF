param(
    [Parameter(Mandatory)][string]$ClientJar,
    [Parameter(Mandatory)][string]$OutputPath
)

$ErrorActionPreference = 'Stop'
$version = '26.1.2'
$clientSha1 = '4e618f09a0c649dde3fdf829df443ce0b8831e65'
$jar = (Get-Item -LiteralPath $ClientJar).FullName
if ((Get-FileHash -LiteralPath $jar -Algorithm SHA1).Hash -ne $clientSha1) {
    throw "Expected the official Minecraft $version client JAR ($clientSha1)."
}
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
if (Test-Path -LiteralPath $output) { throw "Output already exists: $output" }

$entries = [Collections.Generic.List[object]]::new()
$tags = [ordered]@{}
$archive = [IO.Compression.ZipFile]::OpenRead($jar)

function Read-SourceEntry($entry) {
    $buffer = [IO.MemoryStream]::new()
    $stream = $entry.Open()
    try {
        $stream.CopyTo($buffer)
        $bytes = $buffer.ToArray()
        [pscustomobject]@{
            sha256 = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
            data = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json -AsHashtable
        }
    } finally {
        $stream.Dispose()
        $buffer.Dispose()
    }
}

function Expand-VanillaIngredient([string]$ingredient, [string[]]$ancestors = @()) {
    if ($ingredient -cmatch '^minecraft:[a-z0-9_/]+$') { return $ingredient }
    if ($ingredient -cnotmatch '^#minecraft:([a-z0-9_/]+)$') {
        throw "Unsupported ingredient: $ingredient"
    }
    $name = $Matches[1]
    if ($ingredient -cin $ancestors) { throw "Cyclic item tag: $ingredient" }
    if (!$tags.Contains($ingredient)) {
        $tagPath = "data/minecraft/tags/item/$name.json"
        $entry = $archive.GetEntry($tagPath)
        if (!$entry) { throw "Item tag not found in client JAR: $tagPath" }
        $tag = Read-SourceEntry $entry
        if ($tag.data.values -isnot [array] -or !$tag.data.values.Count) {
            throw "Invalid item tag: $tagPath"
        }
        $tags[$ingredient] = [ordered]@{ path = $tagPath; sha256 = $tag.sha256; values = $tag.data.values }
    }
    foreach ($member in $tags[$ingredient].values) {
        if ($member -isnot [string]) { throw "Unsupported item tag entry: $ingredient" }
        Expand-VanillaIngredient $member ($ancestors + $ingredient)
    }
}

try {
    foreach ($file in ($archive.Entries | Where-Object FullName -Match '^data/minecraft/recipe/.+\.json$' | Sort-Object FullName -CaseSensitive)) {
        $record = Read-SourceEntry $file
        $recipe = $record.data
        if ($recipe.type -ne 'minecraft:smelting') { continue }
        $inputs = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        $choices = foreach ($ingredient in @($recipe.ingredient)) {
            if ($ingredient -isnot [string]) { throw "Unsupported smelting ingredient in $($file.FullName)" }
            foreach ($id in (Expand-VanillaIngredient $ingredient)) {
                if ($inputs.Add($id)) { $id }
            }
        }
        if (!$inputs.Count) { throw "Missing smelting inputs in $($file.FullName)" }
        $recipeId = 'minecraft:' + $file.FullName.Substring('data/minecraft/recipe/'.Length).Replace('.json', '')
        $entries.Add([ordered]@{
            id = $recipeId
            path = $file.FullName
            sha256 = $record.sha256
            ingredient = $recipe.ingredient
            vanillaInputs = @($choices)
            result = $recipe.result
            cookingTime = $recipe.cookingtime
            experience = $recipe.experience
        })
    }
} finally {
    $archive.Dispose()
}
if (!$entries.Count) { throw 'The client JAR offers no vanilla smelting source records.' }
$snapshot = [ordered]@{
    schemaVersion = 1
    source = [ordered]@{ kind = 'mojang-client-datapack'; minecraftVersion = $version; clientSha1 = $clientSha1 }
    itemTags = $tags
    recipes = $entries.ToArray()
}
$json = ($snapshot | ConvertTo-Json -Depth 20).Replace([string]([char]13)+[char]10, [string][char]10) + [char]10
$target = [IO.File]::Open($output, [IO.FileMode]::CreateNew)
try {
    $encoded = [Text.UTF8Encoding]::new($false).GetBytes($json)
    $target.Write($encoded, 0, $encoded.Length)
} finally {
    $target.Dispose()
}
