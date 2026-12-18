# Lance le backend PianoTrace et l'expose sur Internet via ngrok.
#
#   .\serve.ps1 -Domain mon-nom.ngrok-free.app -Password "mot-de-passe-des-amis"
#
# Prérequis (une seule fois) : compte ngrok, puis `ngrok config add-authtoken <token>`.
# Ctrl+C coupe ngrok ; fermer l'onglet « PianoTrace backend » coupe le backend.
param(
    [Parameter(Mandatory = $true)][string]$Domain,
    [Parameter(Mandatory = $true)][string]$Password,
    [int]$Port = 8000
)

# Commande du backend, encodée en base64 : un onglet Windows Terminal n'hérite pas des
# variables d'environnement de ce script, et l'encodage évite tout souci de guillemets
# ou de « ; » (séparateur de commandes pour wt).
$pwd64 = $Password.Replace("'", "''")
$backend = "`$host.UI.RawUI.WindowTitle = 'PianoTrace backend'; " +
           "`$env:PIANOTRACE_PASSWORD = '$pwd64'; " +
           "uv run uvicorn app.main:app --host 127.0.0.1 --port $Port"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($backend))

if (Get-Command wt -ErrorAction SilentlyContinue) {
    # Nouvel onglet dans la fenêtre Windows Terminal courante.
    wt -w 0 new-tab --title "PianoTrace backend" -d "$PSScriptRoot" powershell -NoExit -EncodedCommand $encoded
    Write-Host "Backend lancé dans un nouvel onglet. Tunnel : https://$Domain"
} else {
    Start-Process powershell -WorkingDirectory $PSScriptRoot -ArgumentList @("-NoExit", "-EncodedCommand", $encoded)
    Write-Host "Backend lancé dans une autre fenêtre. Tunnel : https://$Domain"
}
ngrok http $Port --url "https://$Domain"
