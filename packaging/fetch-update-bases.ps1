# Fetch a limited, compatible set of previously published full packages and their signatures.
# No GitHub token is passed to the build. update_release.py authenticates all inputs before patching.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Repository,
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Output,
    [ValidateRange(1,10)][int]$Limit = 5
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$versionPattern = '^(?<core>(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))(?:-beta\.(?<beta>0|[1-9][0-9]*))?$'
if ($Repository -cnotmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') { throw 'Invalid public artifact repository.' }
if ($Version -cnotmatch $versionPattern) { throw 'Invalid version.' }
$currentCore = [version]$Matches['core']
$currentBeta = if ($Matches.ContainsKey('beta')) { [int]$Matches['beta'] } else { $null }
$headers = @{ Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28' }
$repositoryInfo = Invoke-RestMethod -Headers $headers -Uri "https://api.github.com/repos/$Repository"
if ($repositoryInfo.private -or $repositoryInfo.full_name -ne $Repository) {
    throw 'The binary distribution repository must be public and match the configured name.'
}

$available = @()
foreach ($page in 1..3) {
    $list = Invoke-WebRequest -Headers $headers -Uri "https://api.github.com/repos/$Repository/releases?per_page=30&page=$page"
    $releases = ConvertFrom-Json -InputObject $list.Content -NoEnumerate
    foreach ($release in $releases) {
        if (-not $release.tag_name.StartsWith('v') -or $release.tag_name.Substring(1) -cnotmatch $versionPattern -or $release.draft) {
            continue
        }
        $core = [version]$Matches['core']
        $beta = if ($Matches.ContainsKey('beta')) { [int]$Matches['beta'] } else { $null }
        if ($release.prerelease -ne ($null -ne $beta)) { continue }
        if ($core -gt $currentCore -or ($core -eq $currentCore -and (
            $null -eq $beta -or ($null -ne $currentBeta -and $beta -ge $currentBeta)
        ))) { continue }

        $full = @($release.assets | Where-Object { $_.name -match '^com\.dashhub\.desktop-.*-full\.nupkg$' -and $_.state -eq 'uploaded' })
        $manifest = @($release.assets | Where-Object { $_.name -ceq 'dashhub-update.json' -and $_.state -eq 'uploaded' })
        $signature = @($release.assets | Where-Object { $_.name -ceq 'dashhub-update.json.sig' -and $_.state -eq 'uploaded' })
        if ($full.Count -ne 1 -or $manifest.Count -ne 1 -or $signature.Count -ne 1) { continue }
        $available += [pscustomobject]@{
            Core = $core
            BetaOrder = if ($null -eq $beta) { [int]::MaxValue } else { $beta }
            IsBeta = $null -ne $beta
            Tag = $release.tag_name
            Assets = @($full[0],$manifest[0],$signature[0])
        }
    }
    if ($releases.Count -lt 30) { break }
}
# Bound work separately so frequent betas do not crowd out durable stable bases.
$prioritized = $available | Sort-Object -Property Core,BetaOrder -Descending
$selected = @($prioritized | Where-Object { -not $_.IsBeta } | Select-Object -First $Limit)
$selected += @($prioritized | Where-Object IsBeta | Select-Object -First $Limit)
foreach ($candidate in $selected) {
    $dir = Join-Path $Output $candidate.Tag
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    foreach ($asset in $candidate.Assets) {
        if ($asset.name -cnotmatch '^[A-Za-z0-9_.-]+$' -or $asset.size -lt 1 -or $asset.size -gt 1073741824) {
            throw "Unexpected asset name or size for $($candidate.Tag)."
        }
        $dest = Join-Path $dir $asset.name
        $uri = "https://github.com/$Repository/releases/download/$($candidate.Tag)/$($asset.name)"
        Invoke-WebRequest -Uri $uri -OutFile $dest -MaximumRedirection 5
        if ((Get-Item -LiteralPath $dest).Length -ne $asset.size) { throw "Truncated release asset: $dest" }
    }
    Write-Output (Join-Path $dir $candidate.Assets[0].name)
}
