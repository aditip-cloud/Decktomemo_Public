$filePath = "c:\Users\villg\OneDrive\Desktop\Vibe coding\DeckToMemo\app.js"
$content = [System.IO.File]::ReadAllText($filePath, [System.Text.Encoding]::UTF8)
$lines = $content -split "`r`n"
Write-Host "Before: $($lines.Count) lines"

# Remove lines 765-1078 (0-indexed: 764-1077)
$newLines = $lines[0..763] + $lines[1078..($lines.Count-1)]
$newContent = $newLines -join "`r`n"

# Write back as UTF-8 without BOM
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($filePath, $newContent, $utf8NoBom)
Write-Host "After: $($newLines.Count) lines"
