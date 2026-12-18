# Lance le backend PianoTrace et l'expose sur Internet via ngrok.
#
#   .\serve.ps1 -Domain mon-nom.ngrok-free.app -Password "mot-de-passe-des-amis"
#
# Prérequis (une seule fois) : compte ngrok, puis `ngrok config add-authtoken <token>`.
# Ctrl+C dans cette fenêtre coupe ngrok ; fermer l'autre fenêtre coupe le backend.
param(
    [Parameter(Mandatory = $true)][string]$Domain,
    [Parameter(Mandatory = $true)][string]$Password,
    [int]$Port = 8000
)

$env:PIANOTRACE_PASSWORD = $Password
Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList @(
    "-NoExit", "-Command",
    "`$host.UI.RawUI.WindowTitle = 'PianoTrace backend'; uv run uvicorn app.main:app --host 127.0.0.1 --port $Port"
)

Write-Host "Backend lancé dans une autre fenêtre. Tunnel : https://$Domain"
ngrok http $Port --url "https://$Domain"
