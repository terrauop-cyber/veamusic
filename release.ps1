# Publishes the version from Cargo.toml: pushes the code and tag, creates a GitHub release
# and attaches the exe. Uses the GitHub sign-in git has saved; nothing is printed or stored.
param([Parameter(Mandatory)][string]$NotesFile, [string]$Exe = 'dist\VeaMusic\veamusic.exe', [string]$Version, [string]$Commit = 'HEAD')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (-not $Version) { $Version = (Select-String -Path Cargo.toml -Pattern '^version = "(.+)"').Matches[0].Groups[1].Value }
    $tag = "v$Version"
    if ((git remote get-url origin) -notmatch 'github\.com/([^/]+)/(.+?)(\.git)?$') { throw 'origin is not on GitHub' }
    $owner, $name = $Matches[1], $Matches[2]
    if ($Commit -eq 'HEAD' -and (git status --porcelain)) { throw 'commit the changes first' }
    if ($Commit -eq 'HEAD') {
        # The program also lies in the repository itself, next to the code.
        Copy-Item $Exe veamusic.exe -Force
        if (git status --porcelain veamusic.exe) {
            git add veamusic.exe
            git commit -q -m "veamusic.exe $Version"; if ($LASTEXITCODE) { throw 'commit failed' }
        }
    }
    $sha = git rev-parse $Commit
    git push -q origin main; if ($LASTEXITCODE) { throw 'push failed' }

    $answer = "protocol=https`nhost=github.com`nusername=$owner`n`n" | git credential fill
    $token = ($answer | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
    if (-not $token) { throw 'git has no saved GitHub sign-in' }
    [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
    $headers = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'release-script' }
    $body = @{ tag_name = $tag; target_commitish = $sha; name = "VeaMusic $Version"; draft = $true
        body = [IO.File]::ReadAllText((Resolve-Path $NotesFile)) } | ConvertTo-Json
    $release = Invoke-RestMethod "https://api.github.com/repos/$owner/$name/releases" -Method Post -Headers $headers -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json'
    # A draft until the file is there, so nobody finds a release without the program.
    $file = Invoke-RestMethod "https://uploads.github.com/repos/$owner/$name/releases/$($release.id)/assets?name=veamusic.exe" -Method Post -Headers $headers -InFile $Exe -ContentType 'application/octet-stream'
    if ($file.size -ne (Get-Item $Exe).Length) { throw 'the uploaded file is incomplete' }
    $done = Invoke-RestMethod "https://api.github.com/repos/$owner/$name/releases/$($release.id)" -Method Patch -Headers $headers -Body '{"draft":false}' -ContentType 'application/json'
    git fetch -q --tags
    "Published $($done.html_url)"
}
finally { Pop-Location }
