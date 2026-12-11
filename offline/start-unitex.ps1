# Runs Unitex from this folder on Windows, with nothing to install: http://localhost:8766/Unitex/ (opened for you).
# Serves the folder above this one the way GitHub Pages does (a folder's index.html, 404.html for anything missing).
# Leave the window open while you use Unitex; close it to stop.
$Root = Split-Path -Parent $PSScriptRoot
$Port = 8766
$Types = @{ ".html"="text/html; charset=utf-8"; ".js"="text/javascript"; ".mjs"="text/javascript"; ".css"="text/css"; ".json"="application/json";
  ".svg"="image/svg+xml"; ".png"="image/png"; ".jpg"="image/jpeg"; ".jpeg"="image/jpeg"; ".gif"="image/gif"; ".webp"="image/webp"; ".ico"="image/x-icon";
  ".wasm"="application/wasm"; ".woff2"="font/woff2"; ".woff"="font/woff"; ".ttf"="font/ttf"; ".txt"="text/plain"; ".xml"="application/xml";
  ".webmanifest"="application/manifest+json"; ".mp3"="audio/mpeg"; ".zip"="application/zip" }
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://localhost:$Port/")
$Listener.Start()
$Url = "http://localhost:$Port/Unitex/"
Write-Host "Unitex is running at $Url"
Write-Host "Leave this window open while you use it. Close it to stop."
Start-Process $Url
while ($Listener.IsListening) {
  $Ctx = $Listener.GetContext()
  $Res = $Ctx.Response
  try {
    $Path = [System.Uri]::UnescapeDataString($Ctx.Request.Url.AbsolutePath)
    if (-not $Path.StartsWith("/Unitex/")) { $Res.StatusCode = 302; $Res.RedirectLocation = "/Unitex/"; $Res.Close(); continue }
    $File = [System.IO.Path]::GetFullPath((Join-Path $Root ($Path.Substring(8) -replace "/", "\")))
    $Status = 200
    if (-not $File.StartsWith($Root)) { $Res.StatusCode = 403; $Res.Close(); continue }
    if (Test-Path -LiteralPath $File -PathType Container) {
      if (-not $Path.EndsWith("/")) { $Res.StatusCode = 301; $Res.RedirectLocation = "$Path/"; $Res.Close(); continue }
      $File = Join-Path $File "index.html"
    }
    if (-not (Test-Path -LiteralPath $File -PathType Leaf) -and (Test-Path -LiteralPath ($File.TrimEnd("\") + ".html") -PathType Leaf)) { $File = $File.TrimEnd("\") + ".html" }
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { $File = Join-Path $Root "404.html"; $Status = 404 }
    $Bytes = [System.IO.File]::ReadAllBytes($File)
    $Ext = [System.IO.Path]::GetExtension($File).ToLower()
    $Res.StatusCode = $Status
    $Res.ContentType = $(if ($Types.ContainsKey($Ext)) { $Types[$Ext] } else { "application/octet-stream" })
    $Res.Headers.Add("Cache-Control", "no-cache")
    $Res.ContentLength64 = $Bytes.Length
    $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
  } catch { try { $Res.StatusCode = 500 } catch {} }
  finally { try { $Res.Close() } catch {} }
}
