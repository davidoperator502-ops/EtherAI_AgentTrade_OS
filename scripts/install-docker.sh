#!/bin/bash

set -e

echo "========================================="
echo "  ETHERAI Docker Installer v8.2"
echo "========================================="

echo "[1/4] Actualizando repositorios..."
sudo apt update

echo "[2/4] Instalando Docker y Docker Compose..."
sudo apt install -y docker.io docker-compose

echo "[3/4] Habilitando Docker en systemd..."
sudo systemctl enable --now docker

echo "[4/4] Agregando permisos a usuario $(whoami)..."
sudo usermod -aG docker $USER

echo ""
echo "========================================="
echo "  INSTALACIÓN COMPLETA"
echo "========================================="
echo ""
echo "⚠️  CIERRA y VUELVE A ABRIR tu terminal"
echo "   para que los permisos se apliquen."
echo ""
echo "   Luego verifica con:"
echo "   docker --version"
echo "   docker-compose --version"
echo "========================================="