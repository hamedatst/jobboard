"""Generate a fresh access-token key pair for the .env file.

Usage (no local Python needed):
    docker compose run --rm --no-deps -e RUN_MIGRATIONS=false identity python -m app.security.keygen
"""

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.security.keys import encode_private_key, encode_public_key


def main() -> None:
    private_key = Ed25519PrivateKey.generate()
    print(f"JWT_PRIVATE_KEY={encode_private_key(private_key)}")
    print(f"JWT_PUBLIC_KEY={encode_public_key(private_key.public_key())}")


if __name__ == "__main__":
    main()
