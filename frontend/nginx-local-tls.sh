#!/bin/sh
set -eu

directory=/etc/nginx/local-tls
mkdir -p "$directory"
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 30 \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout "$directory/key.pem" -out "$directory/cert.pem" >/dev/null 2>&1
