"""
ETHERAI SMC - Train with Real Data
=================================
Entrena el modelo SMC usando datos reales desde Redis
"""

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import DataLoader, TensorDataset
import json
import numpy as np
import sys
import os


CONFIG = {
    'feature_dim': 25,
    'd_model': 64,
    'nhead': 4,
    'num_layers': 2,
    'dropout': 0.1,
    'batch_size': 16,
    'epochs': 20,
    'lr': 0.001
}


class SMCModel(nn.Module):
    def __init__(self, feature_dim=25, d_model=64, nhead=4, num_layers=2):
        super().__init__()
        
        self.embed = nn.Linear(feature_dim, d_model)
        
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model, nhead=nhead, dim_feedforward=d_model*4,
            dropout=0.1, batch_first=True
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers)
        
        self.direction_head = nn.Sequential(
            nn.Linear(d_model, 32), nn.ReLU(), nn.Linear(32, 3)
        )
        
        self.regression_head = nn.Sequential(
            nn.Linear(d_model, 32), nn.ReLU(), nn.Linear(32, 3), nn.Sigmoid()
        )
        
        self.confidence_head = nn.Sequential(
            nn.Linear(d_model, 16), nn.ReLU(), nn.Linear(16, 1), nn.Sigmoid()
        )
    
    def forward(self, x):
        if x.dim() == 2:
            x = x.unsqueeze(1)
        x = self.embed(x)
        x = self.transformer(x)
        x = x.mean(dim=1)
        
        return self.direction_head(x), self.regression_head(x), self.confidence_head(x)


def loadTrainingData(filepath):
    """Carga datos de entrenamiento"""
    with open(filepath, 'r') as f:
        data = json.load(f)
    return data


def prepareData(data):
    """Prepara tensores"""
    X = []
    y_dir = []
    y_reg = []
    
    for sample in data:
        X.append(sample['features'])
        y_dir.append(sample['direction'])
        
        # Regression: entry_offset, sl_distance, tp_distance
        y_reg.append([
            sample.get('entry_offset', 0.02),
            sample.get('sl_distance', 0.02),
            sample.get('tp_distance', 0.05)
        ])
    
    X = np.array(X, dtype=np.float32)
    y_dir = np.array(y_dir, dtype=np.int64)
    y_reg = np.array(y_reg, dtype=np.float32)
    
    return X, y_dir, y_reg


def train():
    print("=" * 60)
    print("SMC MODEL TRAINING WITH REAL DATA")
    print("=" * 60)
    
    # Load data
    print("\n[1] Loading training data...")
    data_file = '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/training_data.json'
    
    if not os.path.exists(data_file):
        print(f"Error: {data_file} not found")
        return
    
    data = loadTrainingData(data_file)
    print(f"Loaded {len(data)} samples")
    
    # Check distribution
    dirs = {'short': 0, 'neutral': 0, 'long': 0}
    for s in data:
        dirs[['short', 'neutral', 'long'][s['direction']]] += 1
    
    print(f"Distribution: {dirs}")
    
    # Prepare tensors
    X, y_dir, y_reg = prepareData(data)
    
    # Normalize features
    mean = X.mean(axis=0)
    std = X.std(axis=0) + 1e-8
    X = (X - mean) / std
    
    # Split
    split = int(len(X) * 0.8)
    X_train, X_val = X[:split], X[split:]
    y_dir_train, y_dir_val = y_dir[:split], y_dir[split:]
    y_reg_train, y_reg_val = y_reg[:split], y_reg[split:]
    
    print(f"Train: {len(X_train)} | Val: {len(X_val)}")
    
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
    
    # Model
    print("\n[2] Creating model...")
    model = SMCModel(
        feature_dim=CONFIG['feature_dim'],
        d_model=CONFIG['d_model'],
        nhead=CONFIG['nhead'],
        num_layers=CONFIG['num_layers']
    )
    
    print(f"Parameters: {sum(p.numel() for p in model.parameters()):,}")
    
    # Optimizer
    optimizer = optim.Adam(model.parameters(), lr=CONFIG['lr'])
    dir_criterion = nn.CrossEntropyLoss()
    reg_criterion = nn.MSELoss()
    
    # Train
    print("\n[3] Training...")
    best_acc = 0
    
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
        
        # Validate
        model.eval()
        val_correct = 0
        val_total = 0
        
        with torch.no_grad():
            for x, yd, yr in val_loader:
                d_out, r_out, c_out = model(x)
                preds = d_out.argmax(dim=1)
                val_correct += (preds == yd).sum().item()
                val_total += x.size(0)
        
        acc = val_correct / val_total if val_total > 0 else 0
        best_acc = max(best_acc, acc)
        
        print(f"Epoch {epoch+1:2d}/{CONFIG['epochs']} | " +
              f"Loss: {train_loss/len(train_loader):.4f} | " +
              f"Val Acc: {acc:.2%}")
    
    # Save
    print("\n[4] Saving model...")
    model_path = '/home/davicho/EtherAI_AgentTrade_OS/backend/python/smc/smc_model_real.pth'
    torch.save({
        'model_state_dict': model.state_dict(),
        'config': CONFIG,
        'mean': mean,
        'std': std
    }, model_path)
    
    print(f"Model saved: {model_path}")
    print(f"Best accuracy: {best_acc:.2%}")
    
    return model, best_acc


if __name__ == '__main__':
    train()