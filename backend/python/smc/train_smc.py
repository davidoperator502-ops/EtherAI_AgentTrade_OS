"""
ETHERAI SMC Model Trainer - Lightweight Version
============================================
Entrenamiento rápido del modelo SMC
"""

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, TensorDataset
import numpy as np
import sys


# Configuración ligera
CONFIG = {
    'feature_dim': 25,
    'd_model': 64,
    'nhead': 4,
    'num_layers': 2,
    'dropout': 0.1,
    'batch_size': 16,
    'epochs': 10,
    'lr': 0.001
}


class SMCModel(nn.Module):
    """Modelo SMC simplificado"""
    
    def __init__(self, feature_dim=25, d_model=64, nhead=4, num_layers=2):
        super().__init__()
        
        # Embedding
        self.embed = nn.Linear(feature_dim, d_model)
        
        # Transformer
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model, nhead=nhead, dim_feedforward=d_model*4,
            dropout=0.1, batch_first=True
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers)
        
        # Outputs
        self.direction_head = nn.Sequential(
            nn.Linear(d_model, 32),
            nn.ReLU(),
            nn.Linear(32, 3)
        )
        
        self.regression_head = nn.Sequential(
            nn.Linear(d_model, 32),
            nn.ReLU(),
            nn.Linear(32, 3),
            nn.Sigmoid()
        )
        
        self.confidence_head = nn.Sequential(
            nn.Linear(d_model, 16),
            nn.ReLU(),
            nn.Linear(16, 1),
            nn.Sigmoid()
        )
    
    def forward(self, x):
        if x.dim() == 2:
            x = x.unsqueeze(1)
        x = self.embed(x)
        x = self.transformer(x)
        x = x.mean(dim=1)
        
        direction = self.direction_head(x)
        regression = self.regression_head(x)
        confidence = self.confidence_head(x)
        
        return direction, regression, confidence


def generate_data(n=500):
    """Genera datos sintéticos"""
    X = []
    y_dir = []
    y_reg = []
    
    for _ in range(n):
        # Features
        features = np.random.randn(25).astype(np.float32)
        features = np.clip(features / 3, -1, 1)
        
        # Labels basados en reglas simples
        ob_dist = features[3]
        ob_str = features[7]
        
        if ob_dist < 1.0 and ob_str > 0.5:
            direction = 2  # long
            reg = [0.02, 0.01, 0.04]
        elif ob_dist < 1.0 and ob_str < 0.3:
            direction = 0  # short
            reg = [0.02, 0.01, 0.04]
        else:
            direction = 1  # neutral
            reg = [0.01, 0.02, 0.02]
        
        X.append(features)
        y_dir.append(direction)
        y_reg.append(reg)
    
    return np.array(X), np.array(y_dir), np.array(y_reg)


def train():
    print("=" * 50)
    print("SMC MODEL TRAINING")
    print("=" * 50)
    
    # Generar datos
    print("\n[1] Generating data...")
    X, y_dir, y_reg = generate_data(500)
    
    # Split
    split = int(len(X) * 0.8)
    X_train, X_val = X[:split], X[split:]
    y_dir_train, y_dir_val = y_dir[:split], y_dir[split:]
    y_reg_train, y_reg_val = y_reg[:split], y_reg[split:]
    
    # DataLoader
    train_ds = TensorDataset(
        torch.tensor(X_train),
        torch.tensor(y_dir_train, dtype=torch.long),
        torch.tensor(y_reg_train, dtype=torch.float32)
    )
    val_ds = TensorDataset(
        torch.tensor(X_val),
        torch.tensor(y_dir_val, dtype=torch.long),
        torch.tensor(y_reg_val, dtype=torch.float32)
    )
    
    train_loader = DataLoader(train_ds, batch_size=CONFIG['batch_size'], shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=CONFIG['batch_size'])
    
    # Modelo
    print("[2] Creating model...")
    model = SMCModel(
        feature_dim=CONFIG['feature_dim'],
        d_model=CONFIG['d_model'],
        nhead=CONFIG['nhead'],
        num_layers=CONFIG['num_layers']
    )
    
    # Optimizer
    optimizer = optim.Adam(model.parameters(), lr=CONFIG['lr'])
    dir_criterion = nn.CrossEntropyLoss()
    reg_criterion = nn.MSELoss()
    
    # Entrenamiento
    print("[3] Training...")
    for epoch in range(CONFIG['epochs']):
        model.train()
        train_loss = 0
        
        for x, yd, yr in train_loader:
            optimizer.zero_grad()
            
            d_out, r_out, c_out = model(x)
            
            d_loss = dir_criterion(d_out, yd)
            r_loss = reg_criterion(r_out, yr)
            loss = d_loss + 0.5 * r_loss
            
            loss.backward()
            optimizer.step()
            
            train_loss += loss.item()
        
        # Validación
        model.eval()
        val_correct = 0
        val_total = 0
        
        with torch.no_grad():
            for x, yd, yr in val_loader:
                d_out, r_out, c_out = model(x)
                preds = d_out.argmax(dim=1)
                val_correct += (preds == yd).sum().item()
                val_total += x.size(0)
        
        acc = val_correct / val_total
        print(f"Epoch {epoch+1:2d}/{CONFIG['epochs']} | Loss: {train_loss/len(train_loader):.4f} | Val Acc: {acc:.2%}")
    
    # Guardar
    print("\n[4] Saving model...")
    torch.save(model.state_dict(), '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/smc_model.pth')
    print("Model saved!")
    
    return model


def predict():
    """Test de predicción"""
    print("=" * 50)
    print("SMC MODEL PREDICTION TEST")
    print("=" * 50)
    
    # Cargar modelo
    model = SMCModel(
        feature_dim=CONFIG['feature_dim'],
        d_model=CONFIG['d_model'],
        nhead=CONFIG['nhead'],
        num_layers=CONFIG['num_layers']
    )
    
    try:
        model.load_state_dict(torch.load('/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/smc_model.pth'))
        print("Model loaded from file")
    except:
        print("No trained model found, using random weights")
    
    model.eval()
    
    # Test features
    features = np.random.randn(25).astype(np.float32)
    features[3] = 0.5  # OB distance
    features[7] = 0.8  # OB strength
    
    x = torch.tensor(features).unsqueeze(0)
    
    with torch.no_grad():
        d_out, r_out, c_out = model(x)
        
        dir_idx = d_out.argmax(dim=1).item()
        dirs = ['short', 'neutral', 'long']
        
        print(f"\nInput:")
        print(f"  OB Distance: {features[3]:.2f}")
        print(f"  OB Strength: {features[7]:.2f}")
        
        print(f"\nPrediction:")
        print(f"  Direction: {dirs[dir_idx]}")
        print(f"  Confidence: {c_out.item():.2%}")
        print(f"  Entry Offset: {r_out[0,0].item():.2%}")
        print(f"  SL Distance: {r_out[0,1].item():.2%}")
        print(f"  TP Distance: {r_out[0,2].item():.2%}")


if __name__ == '__main__':
    if len(sys.argv) > 1:
        if sys.argv[1] == 'train':
            train()
        elif sys.argv[1] == 'predict':
            predict()
    else:
        predict()
