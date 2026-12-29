from __future__ import annotations
from getpass import getpass
from app.auth import create_user, get_user_by_email

def main():
    print("PRAVAHA NEXUS — first administrator setup")
    email = input("Administrator email: ").strip()
    name = input("Administrator full name: ").strip()
    password = getpass("Password (minimum 12 characters): ")
    confirm = getpass("Confirm password: ")
    if password != confirm:
        raise SystemExit("Passwords do not match.")
    if get_user_by_email(email):
        raise SystemExit("An account with this email already exists.")
    try:
        user = create_user(email, password, name, "Admin")
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc
    print(f"Administrator account created for {user['email']}.")
    print("Sign in through the PRAVAHA NEXUS login page.")

if __name__ == "__main__":
    main()
