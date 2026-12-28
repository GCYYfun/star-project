"""TLS identity and explicit endpoint selection. Local test certificates stay on disk."""

import ipaddress
import os
import ssl
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from aioquic.quic.configuration import QuicConfiguration
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from ..interaction.codec import MAX_BYTES


def _config(alpn: str, *, client: bool):
    return QuicConfiguration(
        is_client=client,
        alpn_protocols=[alpn],
        max_stream_data=MAX_BYTES + 32,
        max_data=8 * MAX_BYTES,
        idle_timeout=60,
    )


@dataclass(frozen=True)
class ServerTLS:
    cert: Path
    key: Path

    def configure(self, alpn: str):
        config = _config(alpn, client=False)
        config.load_cert_chain(str(self.cert), str(self.key))
        return config


@dataclass(frozen=True)
class Target:
    host: str
    port: int
    ca_file: Path | None = None
    server_name: str | None = None

    def configure(self, alpn: str):
        config = _config(alpn, client=True)
        config.server_name = self.server_name or self.host
        config.verify_mode = ssl.CERT_REQUIRED
        if self.ca_file:
            config.load_verify_locations(cafile=str(self.ca_file))
        return config


def local_certificate(folder: Path) -> tuple[Path, Path]:
    """Create a localhost-only self-signed leaf once. Never overwrite an existing key."""
    folder.mkdir(parents=True, exist_ok=True)
    cert_path = folder / "localhost.crt"
    key_path = folder / "localhost.key"
    if cert_path.exists() or key_path.exists():
        if not (cert_path.is_file() and key_path.is_file()):
            raise ValueError("Incomplete local certificate pair")
        return cert_path, key_path
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "localhost")])
    now = datetime.now(UTC)
    alt_names = x509.SubjectAlternativeName(
        [
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
            x509.IPAddress(ipaddress.ip_address("::1")),
        ]
    )
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=90))
        .add_extension(alt_names, critical=False)
        .sign(key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    with os.fdopen(os.open(key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as target:
        target.write(
            key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        )
    with cert_path.open("xb") as target:
        target.write(cert.public_bytes(pem))
    return cert_path, key_path
