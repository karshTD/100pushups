from __future__ import annotations

import getpass
import sys

from app.auth import hash_password


def main() -> int:
    """Generate a scrypt password hash for USER_A_PASSWORD_HASH / USER_B_PASSWORD_HASH."""
    if sys.stdin.isatty():
        password = getpass.getpass("Enter password: ")
        if not password:
            print("Error: password must not be empty.", file=sys.stderr)
            return 1
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: passwords do not match.", file=sys.stderr)
            return 1
    else:
        password = sys.stdin.readline().rstrip("\r\n")
        if not password:
            print("Error: password must not be empty.", file=sys.stderr)
            return 1

    print(hash_password(password))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
