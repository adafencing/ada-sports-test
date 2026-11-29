# One-time icon generator for the standalone Attendance app (Windows PowerShell, System.Drawing).
# Re-run only if assets/team-saudi-logo.png changes:   powershell -File apps/attendance/make-icons.ps1
# Output is committed in apps/attendance/icons/ — build.js just copies it (no image tooling at build time).
#   "any" icons:  logo centred on #204F35 with 12% padding on each side (logo height = 76% of the canvas)
#   maskable:     logo kept inside the central 80% safe circle (logo height = 66%, so its diagonal = 78%)
Add-Type -AssemblyName System.Drawing
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$logoPath = Join-Path $root 'assets\team-saudi-logo.png'
$outDir = Join-Path $PSScriptRoot 'icons'
New-Item -ItemType Directory -Force $outDir | Out-Null
$logo = [System.Drawing.Image]::FromFile($logoPath)
$bg = [System.Drawing.ColorTranslator]::FromHtml('#204F35')

function New-Icon([int]$size, [double]$heightFrac, [string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear($bg)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $h = $size * $heightFrac
  $w = $h * $logo.Width / $logo.Height
  $g.DrawImage($logo, [single](($size - $w) / 2), [single](($size - $h) / 2), [single]$w, [single]$h)
  $g.Dispose()
  $path = Join-Path $outDir $name
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return $path
}

New-Icon 192 0.76 'android-chrome-192x192.png' | Out-Null
New-Icon 512 0.76 'android-chrome-512x512.png' | Out-Null
New-Icon 192 0.66 'maskable-icon-192x192.png' | Out-Null
New-Icon 512 0.66 'maskable-icon-512x512.png' | Out-Null
New-Icon 180 0.76 'apple-touch-icon.png' | Out-Null

# favicon.ico = a 32x32 PNG wrapped in an ICO container
$png32 = New-Icon 32 0.84 'favicon-32.tmp.png'
$png = [System.IO.File]::ReadAllBytes($png32)
Remove-Item $png32
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter $ms
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]1)          # ICONDIR: reserved, type=icon, count=1
$bw.Write([byte]32); $bw.Write([byte]32); $bw.Write([byte]0); $bw.Write([byte]0)
$bw.Write([uint16]1); $bw.Write([uint16]32)                                # planes, bpp
$bw.Write([uint32]$png.Length); $bw.Write([uint32]22)                      # size, offset
$bw.Write($png)
[System.IO.File]::WriteAllBytes((Join-Path $outDir 'favicon.ico'), $ms.ToArray())
$logo.Dispose()
Get-ChildItem $outDir | Select-Object Name, Length
