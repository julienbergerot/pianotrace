from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("PIANOTRACE_DATA_DIR", BASE_DIR / "data")).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

FRONTEND_ORIGINS = os.environ.get(
    "PIANOTRACE_FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
).split(",")

# Accès protégé (optionnel) : sans PIANOTRACE_PASSWORD, l'API est ouverte (usage local).
PASSWORD = os.environ.get("PIANOTRACE_PASSWORD") or None
# Clé de signature du cookie ; par défaut dérivée du mot de passe (le changer déconnecte tout le monde).
SECRET = os.environ.get("PIANOTRACE_SECRET") or (f"pianotrace:{PASSWORD}" if PASSWORD else "")
SESSION_DAYS = int(os.environ.get("PIANOTRACE_SESSION_DAYS", "90"))
