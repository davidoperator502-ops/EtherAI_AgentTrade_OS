#!/bin/bash
# =============================================================================
# ETHERAI FORESIGHT - INSTALACIÓN DE DEPENDENCIAS ML
# =============================================================================
# Ejecutar: bash scripts/install_ml_deps.sh

echo "[ML-INSTALL] ═══════════════════════════════════════════"
echo "[ML-INSTALL] 🔧 Instalando dependencias para Machine Learning"
echo "[ML-INSTALL] ═══════════════════════════════════════════"

# Actualizar pip
python3 -m pip install --upgrade pip

# Instalar librerías básicas
echo "[ML-INSTALL] 📦 Instalando numpy..."
python3 -m pip install numpy

echo "[ML-INSTALL] 📦 Instalando pandas..."
python3 -m pip install pandas

echo "[ML-INSTALL] 📦 Instalando scikit-learn..."
python3 -m pip install scikit-learn

echo "[ML-INSTALL] 📦 Instalando joblib..."
python3 -m pip install joblib

echo "[ML-INSTALL] 📦 Instalando torch (CPU only)..."
python3 -m pip install torch --index-url https://download.pytorch.org/whl/cpu

echo "[ML-INSTALL] ✅ Instalación completada!"

# Verificar
echo ""
echo "[ML-INSTALL] Verificando instalación..."
python3 -c "import numpy; print(f'  numpy: {numpy.__version__}')"
python3 -c "import pandas; print(f'  pandas: {pandas.__version__}')"
python3 -c "import sklearn; print(f'  sklearn: {sklearn.__version__}')"
python3 -c "import joblib; print(f'  joblib: {joblib.__version__}')"
python3 -c "import torch; print(f'  torch: {torch.__version__}')"

echo ""
echo "[ML-INSTALL] ✅ Todo listo para ML!"