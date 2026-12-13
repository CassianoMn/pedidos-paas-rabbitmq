param(
  [string]$InputHtml = (Join-Path $PSScriptRoot "..\docs\slides.html"),
  [string]$OutputPdf = (Join-Path $PSScriptRoot "..\docs\slides.pdf")
)

$ErrorActionPreference = "Stop"

$resolvedInput = (Resolve-Path $InputHtml).Path
$resolvedOutput = [System.IO.Path]::GetFullPath($OutputPdf)

$browserCandidates = @(
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
)

$browser = $browserCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) {
  throw "Nenhum navegador Chromium (Chrome ou Edge) encontrado para exportar os slides para PDF."
}

$fileUri = ([System.Uri]$resolvedInput).AbsoluteUri
$tempUserData = Join-Path ([System.IO.Path]::GetTempPath()) ("slides-pdf-profile-" + [System.Guid]::NewGuid().ToString("N"))

try {
  Write-Host "[Slides PDF] Usando navegador: $browser"
  Write-Host "[Slides PDF] Convertendo $resolvedInput -> $resolvedOutput"

  $argList = @(
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--no-first-run",
    "--disable-extensions",
    "`"--user-data-dir=$tempUserData`"",
    "--no-pdf-header-footer",
    "--virtual-time-budget=5000",
    "`"--print-to-pdf=$resolvedOutput`"",
    "`"$fileUri`""
  )

  $proc = Start-Process -FilePath $browser -ArgumentList $argList -Wait -PassThru

  if ($proc.ExitCode -ne 0) {
    throw "Falha ao exportar PDF (codigo de saida $($proc.ExitCode))."
  }

  if (-not (Test-Path $resolvedOutput)) {
    throw "Arquivo $resolvedOutput nao foi criado."
  }

  $sizeKb = [Math]::Round((Get-Item $resolvedOutput).Length / 1024, 2)
  Write-Host "[Slides PDF] PDF gerado com sucesso ($sizeKb KB): $resolvedOutput"
}
finally {
  if (Test-Path $tempUserData) {
    Remove-Item -Path $tempUserData -Recurse -Force -ErrorAction SilentlyContinue
  }
}
