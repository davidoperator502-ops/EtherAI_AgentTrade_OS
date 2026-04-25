#!/usr/bin/env python3
"""
ETHERAI FORESIGHT - PYTORCH PREDICTOR
=======================================
Red neuronal para predecir dirección del mercado.

Uso: python3 scripts/pytorch_predictor.py
"""

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, TensorDataset
import pandas as pd
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import json
import sys
import os

# Configuration
DATA_PATH = '/home/davicho/EtherAI_AgentTrade_OS/backend/data/ml/foresight_training_data.csv'
OUTPUT_DIR = '/home/davicho/EtherAI_AgentTrade_OS/backend/data/ml'
HIDDEN_SIZE = 64
EPOCHS = 100
BATCH_SIZE = 32
LEARNING_RATE = 0.001

class DirectionPredictor(nn.Module):
    """Red neuronal para predicción de dirección"""
    
    def __init__(self, input_size=8, hidden_size=64):
        super().__init__()
        
        self.network = nn.Sequential(
            nn.Linear(input_size, hidden_size),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(hidden_size, hidden_size),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(hidden_size, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
            nn.Sigmoid()
        )
    
    def forward(self, x):
        return self.network(x)

class RMSELoss(nn.Module):
    """Custom RMSE Loss"""
    def __init__(self):
        super().__init__()
    
    def forward(self, pred, target):
        return torch.sqrt(torch.mean((pred - target) ** 2))

def load_and_prepare_data():
    """Cargar y preparar datos para entrenamiento"""
    print("[PYTORCH] 📊 Cargando datos...")
    
    df = pd.read_csv(DATA_PATH)
    print(f"[PYTORCH]   {len(df)} muestras cargadas")
    
    # Features: hour, atr_pct, risk_reward, direction, sl_pct, tp_pct, price_norm, signal_type
    features = df[[
        'hour_of_day',
        'atr_pct',
        'risk_reward',
        'direction_encoded',
        'stoploss_pct',
        'takeprofit_pct',
        'entry_price',
        'signal_type'
    ]].values
    
    # Normalize price
    price_max = 100000  # Normalize BTC-like prices
    features[:, 6] = features[:, 6] / price_max
    
    # Targets
    target_success = df['target_success'].values.astype(np.float32)
    target_pnl = df['target_pnl'].values.astype(np.float32) / 10  # Normalize
    target_rmse = df['target_rmse'].values.astype(np.float32) / 100  # Normalize
    
    # Normalize features
    scaler = StandardScaler()
    features_scaled = scaler.fit_transform(features)
    
    # Train/test split
    X_train, X_test, y_success_train, y_success_test, y_pnl_train, y_pnl_test = train_test_split(
        features_scaled, target_success, target_pnl, test_size=0.2, random_state=42
    )
    
    print(f"[PYTORCH]   Train: {len(X_train)}, Test: {len(X_test)}")
    
    return X_train, X_test, y_success_train, y_success_test, y_pnl_train, y_pnl_test, scaler

def create_dataloaders(X_train, X_test, y_train, y_test, batch_size=32):
    """Crear DataLoaders"""
    X_train_t = torch.FloatTensor(X_train)
    y_train_t = torch.FloatTensor(y_train)
    X_test_t = torch.FloatTensor(X_test)
    y_test_t = torch.FloatTensor(y_test)
    
    train_dataset = TensorDataset(X_train_t, y_train_t)
    test_dataset = TensorDataset(X_test_t, y_test_t)
    
    train_loader = DataLoader(train_dataset, batch_size=batch_size, shuffle=True)
    test_loader = DataLoader(test_dataset, batch_size=batch_size)
    
    return train_loader, test_loader

def train_epoch(model, dataloader, criterion, optimizer):
    """Entrenar una época"""
    model.train()
    total_loss = 0
    correct = 0
    total = 0
    
    for X, y in dataloader:
        optimizer.zero_grad()
        output = model(X)
        loss = criterion(output.squeeze(), y)
        loss.backward()
        optimizer.step()
        
        total_loss += loss.item()
        predictions = (output.squeeze() > 0.5).float()
        correct += (predictions == y).sum().item()
        total += len(y)
    
    return total_loss / len(dataloader), correct / total

def evaluate(model, dataloader, criterion):
    """Evaluar modelo"""
    model.eval()
    total_loss = 0
    correct = 0
    total = 0
    
    with torch.no_grad():
        for X, y in dataloader:
            output = model(X)
            loss = criterion(output.squeeze(), y)
            total_loss += loss.item()
            
            predictions = (output.squeeze() > 0.5).float()
            correct += (predictions == y).sum().item()
            total += len(y)
    
    return total_loss / len(dataloader), correct / total

def train_model():
    """Entrenar el modelo"""
    # Load data
    X_train, X_test, y_success_train, y_success_test, y_pnl_train, y_pnl_test, scaler = load_and_prepare_data()
    
    # Create dataloaders
    train_loader, test_loader = create_dataloaders(
        X_train, X_test, y_success_train, y_success_test, BATCH_SIZE
    )
    
    # Initialize model
    print(f"\n[PYTORCH] 🧠 Inicializando modelo...")
    print(f"[PYTORCH]   Input size: 8")
    print(f"[PYTORCH]   Hidden size: {HIDDEN_SIZE}")
    print(f"[PYTORCH]   Epochs: {EPOCHS}")
    print(f"[PYTORCH]   Learning rate: {LEARNING_RATE}")
    
    model = DirectionPredictor(input_size=8, hidden_size=HIDDEN_SIZE)
    criterion = nn.BCELoss()
    rmse_criterion = RMSELoss()
    optimizer = optim.Adam(model.parameters(), lr=LEARNING_RATE)
    
    # Training loop
    print("\n[PYTORCH] 🚀 Entrenando...")
    print("-" * 70)
    print(f"{'Epoch':>6} | {'Train Loss':>12} | {'Train Acc':>10} | {'Test Loss':>12} | {'Test Acc':>10}")
    print("-" * 70)
    
    best_test_acc = 0
    best_epoch = 0
    
    for epoch in range(EPOCHS):
        train_loss, train_acc = train_epoch(model, train_loader, criterion, optimizer)
        test_loss, test_acc = evaluate(model, test_loader, criterion)
        
        if test_acc > best_test_acc:
            best_test_acc = test_acc
            best_epoch = epoch + 1
        
        if (epoch + 1) % 10 == 0 or epoch == 0:
            print(f"{epoch+1:>6} | {train_loss:>12.4f} | {train_acc:>9.1%} | {test_loss:>12.4f} | {test_acc:>9.1%}")
    
    print("-" * 70)
    print(f"[PYTORCH] ✅ Mejor accuracy: {best_test_acc:.1%} (época {best_epoch})")
    
    # Final evaluation
    final_loss, final_acc = evaluate(model, test_loader, criterion)
    print(f"[PYTORCH] 📊 Accuracy final: {final_acc:.1%}")
    
    # Save model
    torch.save(model.state_dict(), f'{OUTPUT_DIR}/pytorch_model.pth')
    print(f"[PYTORCH] 💾 Modelo guardado: {OUTPUT_DIR}/pytorch_model.pth")
    
    # Save scaler
    import joblib
    joblib.dump(scaler, f'{OUTPUT_DIR}/pytorch_scaler.pkl')
    print(f"[PYTORCH] 💾 Scaler guardado: {OUTPUT_DIR}/pytorch_scaler.pkl")
    
    return model, scaler

def predict(model, scaler, features):
    """Hacer predicción"""
    model.eval()
    
    # Scale features
    features_scaled = scaler.transform(features)
    
    # Convert to tensor
    X = torch.FloatTensor(features_scaled)
    
    # Predict
    with torch.no_grad():
        prob = model(X).item()
    
    return prob

def main():
    print("=" * 70)
    print("   ETHERAI FORESIGHT - PYTORCH DIRECTION PREDICTOR")
    print("=" * 70)
    
    # Train model
    model, scaler = train_model()
    
    print("\n[PYTORCH] ✅ Entrenamiento completado!")
    print(f"[PYTORCH] 📁 Modelo guardado en: {OUTPUT_DIR}/")

if __name__ == '__main__':
    main()