"""Admin commands for the Analytical Dashboard (run from backend/):
    .venv/Scripts/python tools/analytics.py new-encryption-key   creates data/analytics/secrets/encryption.key
    .venv/Scripts/python tools/analytics.py check                lists what is still missing in the settings
    .venv/Scripts/python tools/analytics.py reset-pin USER_ID    removes a user's PIN (forgotten PIN); they create a new one
    .venv/Scripts/python tools/analytics.py audit [N]            the last N entries of the audit log (default 50)
An existing key file is never overwritten.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.analytical_dashboard import pins as pins
from app.analytical_dashboard import store as store   # noqa: E402
from app.analytical_dashboard.cipher import SensitiveCipher   # noqa: E402
from app.analytical_dashboard.config import load_settings   # noqa: E402


def main(argv: list[str]) -> int:
    """Run one command; the exit code is 0 when it worked."""
    if not argv:
        print(__doc__)
        return 1
    s = load_settings()
    cmd = argv[0]
    if cmd == "new-encryption-key":
        s.encryption_key.parent.mkdir(parents=True, exist_ok=True)
        try:
            SensitiveCipher.create_key_file(s.encryption_key)
        except FileExistsError:
            print(f"{s.encryption_key} already exists; it was not changed.")
            return 1
        print(f"Created {s.encryption_key}. Keep a backup: encrypted cells cannot be read without it.")
        return 0
    if cmd == "reset-pin" and len(argv) == 2:
        done = pins.reset(argv[1])
        store.audit("cli", "administrator (command line)", "PIN reset", argv[1])
        print(f"The PIN of {argv[1]} is removed; they create a new one next time." if done else f"{argv[1]} has no PIN.")
        return 0
    if cmd == "audit":
        for e in reversed(store.audit_recent(int(argv[1]) if len(argv) > 1 else 50)):
            print(f"{e['At']}  {e['User']} ({e['UserId']})  {e['Action']}  {e['Detail']}")
        return 0
    if cmd == "check":
        print("\n".join(s.problems) if s.problems else "Settings are complete.")
        return 0 if not s.problems else 1
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
