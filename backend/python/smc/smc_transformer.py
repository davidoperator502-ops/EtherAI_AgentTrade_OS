"""
ETHERAI SMC Transformer Model
============================
PyTorch Transformer para predicción con features SMC

Arquitectura:
- Input: Tensor [batch, features=25]
- Encoder: Transformer (3 layers, 8 heads)
- Output: Direction (3 classes) + Entry/SL/TP offsets + Confidence
"""

import torch
import torch.nn as nn
import torch.optim as optim
from torch.utils.data import Dataset, DataLoader
import numpy as np
import json
import redis
from typing import List, Tuple, Dict, Optional
import os
from dataclasses import dataclass
from datetime import datetime


# ========================
# CONFIGURATION
# ========================
DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'cpu')

MODEL_CONFIG = {
    'feature_dim': 25,
    'd_model': 128,
    'nhead': 8,
    'num_layers': 3,
    'dropout': 0.1,
    'batch_size': 32,
    'learning_rate': 0.0001,
    'epochs': 50
}

SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
    'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
]

# ========================
# DATA CLASSES
# ========================
@dataclass
class TrainingSample:
    """Sample de entrenamiento"""
    features: np.ndarray  # [25]
    direction: int        # 0=short, 1=neutral, 2=long
    entry_offset: float  # offset desde precio actual
    sl_distance: float   # distancia al SL (% del precio)
    tp_distance: float   # distancia al TP (% del precio)
    pnl_percent: float   # PnL realizado


class SMCDataset(Dataset):
    """Dataset para SMC features"""
    
    FEATURE_DIM = 25
    
    def __init__(self, samples: List[TrainingSample]):
        self.samples = samples
    
    def __len__(self):
        return len(self.samples)
    
    def __getitem__(self, idx):
        sample = self.samples[idx]
        
        # Features [25]
        x = torch.tensor(sample.features, dtype=torch.float32)
        
        # Labels
        direction = torch.tensor(sample.direction, dtype=torch.long)
        regression = torch.tensor([
            sample.entry_offset,
            sample.sl_distance,
            sample.tp_distance
        ], dtype=torch.float32)
        
        return x, direction, regression


# ========================
# MODEL ARCHITECTURE
# ========================
class PositionalEncoding(nn.Module):
    """Positional encoding para transformer"""
    
    def __init__(self, d_model: int, dropout: float = 0.1, max_len: int = 100):
        super().__init__()
        self.dropout = nn.Dropout(p=dropout)
        
        pe = torch.zeros(max_len, d_model)
        position = torch.arange(0, max_len, dtype=torch.float).unsqueeze(1)
        div_term = torch.exp(torch.arange(0, d_model, 2).float() * (-np.log(10000.0) / d_model))
        
        pe[:, 0::2] = torch.sin(position * div_term)
        pe[:, 1::2] = torch.cos(position * div_term)
        
        pe = pe.unsqueeze(0)  # [1, max_len, d_model]
        self.register_buffer('pe', pe)
    
    def forward(self, x):
        # x: [batch, seq, features] o [batch, features]
        if x.dim() == 2:
            x = x.unsqueeze(1)  # [batch, 1, features]
        x = x + self.pe[:, :x.size(1), :]
        return self.dropout(x)


class SMCTransformer(nn.Module):
    """
    Transformer para predicción con features SMC
    
    Input: [batch, features=25]
    Output:
        - direction: [batch, 3] (short, neutral, long)
        - regression: [batch, 3] (entry_offset, sl_distance, tp_distance)
        - confidence: [batch, 1]
    """
    
    def __init__(self, 
                 feature_dim: int = 25,
                 d_model: int = 128,
                 nhead: int = 8,
                 num_layers: int = 3,
                 dropout: float = 0.1):
        super().__init__()
        
        self.feature_dim = feature_dim
        self.d_model = d_model
        
        # Input embedding
        self.input_embedding = nn.Linear(feature_dim, d_model)
        self.pos_encoder = PositionalEncoding(d_model, dropout)
        
        # Transformer encoder
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=nhead,
            dim_feedforward=d_model * 4,
            dropout=dropout,
            batch_first=True
        )
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers)
        
        # Layer normalization
        self.layer_norm = nn.LayerNorm(d_model)
        
        # Direction head (classification: short, neutral, long)
        self.direction_head = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3)  # 3 classes
        )
        
        # Regression head (entry, sl, tp offsets)
        self.regression_head = nn.Sequential(
            nn.Linear(d_model, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3),
            nn.Sigmoid()  # Normalized 0-1
        )
        
        # Confidence head
        self.confidence_head = nn.Sequential(
            nn.Linear(d_model, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
            nn.Sigmoid()
        )
        
        # Initialize weights
        self._init_weights()
    
    def _init_weights(self):
        for module in self.modules():
            if isinstance(module, nn.Linear):
                nn.init.xavier_uniform_(module.weight)
                if module.bias is not None:
                    nn.init.zeros_(module.bias)
    
    def forward(self, x: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        """
        Forward pass
        
        Args:
            x: [batch, features] o [batch, seq, features]
            
        Returns:
            direction: [batch, 3] - logits para 3 clases
            regression: [batch, 3] - entry/sl/tp offsets (0-1)
            confidence: [batch, 1] - confidence score (0-1)
        """
        # Add sequence dimension if needed
        if x.dim() == 2:
            x = x.unsqueeze(1)  # [batch, 1, features]
        
        # Embed
        x = self.input_embedding(x)  # [batch, seq, d_model]
        x = self.pos_encoder(x)
        
        # Transform
        x = self.transformer(x)  # [batch, seq, d_model]
        
        # Global average pooling
        x = x.mean(dim=1)  # [batch, d_model]
        
        # Layer norm
        x = self.layer_norm(x)
        
        # Outputs
        direction = self.direction_head(x)
        regression = self.regression_head(x)
        confidence = self.confidence_head(x)
        
        return direction, regression, confidence


class SMCLSTM(nn.Module):
    """
    LSTM alternativa para predicción SMC
    Más simple que Transformer, útil para comparación
    """
    
    def __init__(self,
                 feature_dim: int = 25,
                 hidden_dim: int = 128,
                 num_layers: int = 2,
                 dropout: float = 0.1):
        super().__init__()
        
        self.lstm = nn.LSTM(
            input_size=feature_dim,
            hidden_size=hidden_dim,
            num_layers=num_layers,
            dropout=dropout if num_layers > 1 else 0,
            batch_first=True
        )
        
        self.direction_head = nn.Sequential(
            nn.Linear(hidden_dim, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3)
        )
        
        self.regression_head = nn.Sequential(
            nn.Linear(hidden_dim, 64),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(64, 3),
            nn.Sigmoid()
        )
        
        self.confidence_head = nn.Sequential(
            nn.Linear(hidden_dim, 32),
            nn.ReLU(),
            nn.Linear(32, 1),
            nn.Sigmoid()
        )
    
    def forward(self, x):
        if x.dim() == 2:
            x = x.unsqueeze(1)
        
        lstm_out, (h_n, c_n) = self.lstm(x)
        x = h_n[-1]  # Take last hidden state
        
        direction = self.direction_head(x)
        regression = self.regression_head(x)
        confidence = self.confidence_head(x)
        
        return direction, regression, confidence


# ========================
# TRAINING
# ========================
class SMCTrainer:
    """Entrenador para el modelo SMC"""
    
    def __init__(self, model: nn.Module, config: Dict = None):
        self.model = model.to(DEVICE)
        self.config = config or MODEL_CONFIG
        
        # Loss functions
        self.direction_criterion = nn.CrossEntropyLoss()
        self.regression_criterion = nn.MSELoss()
        
        # Optimizer
        self.optimizer = optim.Adam(
            self.model.parameters(),
            lr=self.config['learning_rate']
        )
        
        # Scheduler
        self.scheduler = optim.lr_scheduler.ReduceLROnPlateau(
            self.optimizer, mode='min', factor=0.5, patience=5
        )
        
        self.history = {
            'train_loss': [],
            'val_loss': [],
            'direction_acc': [],
            'pnl_total': []
        }
    
    def train_epoch(self, train_loader: DataLoader) -> Dict:
        self.model.train()
        total_loss = 0
        direction_correct = 0
        total_samples = 0
        
        for batch in train_loader:
            x, direction, regression = batch
            x = x.to(DEVICE)
            direction = direction.to(DEVICE)
            regression = regression.to(DEVICE)
            
            self.optimizer.zero_grad()
            
            # Forward
            dir_out, reg_out, conf_out = self.model(x)
            
            # Losses
            dir_loss = self.direction_criterion(dir_out, direction)
            reg_loss = self.regression_criterion(reg_out, regression)
            
            # Combined loss (weighted)
            loss = dir_loss + 0.5 * reg_loss
            
            # Backward
            loss.backward()
            torch.nn.utils.clip_grad_norm_(self.model.parameters(), 1.0)
            self.optimizer.step()
            
            total_loss += loss.item()
            
            # Direction accuracy
            preds = dir_out.argmax(dim=1)
            direction_correct += (preds == direction).sum().item()
            total_samples += x.size(0)
        
        return {
            'loss': total_loss / len(train_loader),
            'direction_acc': direction_correct / total_samples
        }
    
    def validate(self, val_loader: DataLoader) -> Dict:
        self.model.eval()
        total_loss = 0
        direction_correct = 0
        total_samples = 0
        
        with torch.no_grad():
            for batch in val_loader:
                x, direction, regression = batch
                x = x.to(DEVICE)
                direction = direction.to(DEVICE)
                regression = regression.to(DEVICE)
                
                dir_out, reg_out, conf_out = self.model(x)
                
                dir_loss = self.direction_criterion(dir_out, direction)
                reg_loss = self.regression_criterion(reg_out, regression)
                
                loss = dir_loss + 0.5 * reg_loss
                total_loss += loss.item()
                
                preds = dir_out.argmax(dim=1)
                direction_correct += (preds == direction).sum().item()
                total_samples += x.size(0)
        
        return {
            'loss': total_loss / len(val_loader),
            'direction_acc': direction_correct / total_samples
        }
    
    def train(self, train_loader: DataLoader, val_loader: DataLoader, epochs: int = None):
        epochs = epochs or self.config['epochs']
        
        best_val_loss = float('inf')
        
        for epoch in range(epochs):
            # Train
            train_metrics = self.train_epoch(train_loader)
            
            # Validate
            val_metrics = self.validate(val_loader)
            
            # Update scheduler
            self.scheduler.step(val_metrics['loss'])
            
            # Log
            print(f"Epoch {epoch+1}/{epochs}")
            print(f"  Train Loss: {train_metrics['loss']:.4f} | Dir Acc: {train_metrics['direction_acc']:.2%}")
            print(f"  Val Loss: {val_metrics['loss']:.4f} | Dir Acc: {val_metrics['direction_acc']:.2%}")
            
            # Save best
            if val_metrics['loss'] < best_val_loss:
                best_val_loss = val_metrics['loss']
                self.save_model('best_model.pth')
            
            # Save history
            self.history['train_loss'].append(train_metrics['loss'])
            self.history['val_loss'].append(val_metrics['loss'])
            self.history['direction_acc'].append(val_metrics['direction_acc'])
        
        return self.history
    
    def save_model(self, path: str):
        torch.save({
            'model_state_dict': self.model.state_dict(),
            'optimizer_state_dict': self.optimizer.state_dict(),
            'config': self.config,
            'history': self.history
        }, path)
        print(f"Model saved to {path}")
    
    def load_model(self, path: str):
        checkpoint = torch.load(path, map_location=DEVICE)
        self.model.load_state_dict(checkpoint['model_state_dict'])
        self.optimizer.load_state_dict(checkpoint['optimizer_state_dict'])
        self.history = checkpoint.get('history', {})
        print(f"Model loaded from {path}")


# ========================
# INFERENCE
# ========================
class SMCPredictor:
    """Predictor para inferencia en tiempo real"""
    
    def __init__(self, model_path: str = None):
        self.model = SMCTransformer(
            feature_dim=MODEL_CONFIG['feature_dim'],
            d_model=MODEL_CONFIG['d_model'],
            nhead=MODEL_CONFIG['nhead'],
            num_layers=MODEL_CONFIG['num_layers'],
            dropout=MODEL_CONFIG['dropout']
        ).to(DEVICE)
        
        if model_path and os.path.exists(model_path):
            checkpoint = torch.load(model_path, map_location=DEVICE)
            self.model.load_state_dict(checkpoint['model_state_dict'])
            print(f"Model loaded from {model_path}")
        
        self.model.eval()
    
    def predict(self, features: np.ndarray) -> Dict:
        """
        Predice dirección y niveles para un set de features
        
        Args:
            features: Array numpy [25] de features SMC
            
        Returns:
            {
                'direction': 'long' | 'short' | 'neutral',
                'direction_idx': 0 | 1 | 2,
                'confidence': float (0-1),
                'entry_offset': float (0-1),
                'sl_distance': float (0-1),
                'tp_distance': float (0-1)
            }
        """
        x = torch.tensor(features, dtype=torch.float32).unsqueeze(0).to(DEVICE)
        
        with torch.no_grad():
            dir_out, reg_out, conf_out = self.model(x)
            
            # Get direction
            dir_idx = dir_out.argmax(dim=1).item()
            direction_map = {0: 'short', 1: 'neutral', 2: 'long'}
            direction = direction_map[dir_idx]
            
            # Get values
            confidence = conf_out.item()
            entry_offset = reg_out[0, 0].item()
            sl_distance = reg_out[0, 1].item()
            tp_distance = reg_out[0, 2].item()
        
        return {
            'direction': direction,
            'direction_idx': dir_idx,
            'confidence': confidence,
            'entry_offset': entry_offset,
            'sl_distance': sl_distance,
            'tp_distance': tp_distance
        }
    
    def predict_batch(self, features_list: List[np.ndarray]) -> List[Dict]:
        """Predice para múltiples samples"""
        results = []
        for features in features_list:
            results.append(self.predict(features))
        return results


# ========================
# DATA GENERATION (Training)
# ========================
def generate_synthetic_training_data(n_samples: int = 1000) -> List[TrainingSample]:
    """
    Genera datos de entrenamiento sintéticos para testing
    En producción, esto vendría de datos históricos reales
    """
    samples = []
    
    for _ in range(n_samples):
        # Generate random features
        features = np.random.randn(25).astype(np.float32)
        
        # Normalize some features
        features[0] = np.clip(features[0] / 3, -1, 1)  # price_change
        features[1] = np.clip(np.abs(features[1]) / 2, 0, 2)  # volume_ratio
        features[2] = np.clip(np.abs(features[2]) / 5, 0, 1)  # atr_percent
        features[3] = np.clip(np.abs(features[3]) * 2, 0, 10)  # ob_distance
        features[7] = np.clip(features[7], 0, 1)  # ob_strength
        features[14] = np.clip(features[14], 0, 1)  # price_position
        
        # Generate label based on features (synthetic)
        # Si hay OB cercano y FVG, tendencia a long
        if features[3] < 2 and features[7] > 0.5 and features[15] > 0:
            direction = 2  # long
            entry_offset = 0.02
            sl_distance = 0.01
            tp_distance = 0.04
        elif features[4] < 2 and features[7] < 0.3 and features[15] < 0:
            direction = 0  # short
            entry_offset = 0.02
            sl_distance = 0.01
            tp_distance = 0.04
        else:
            direction = 1  # neutral
            entry_offset = 0.01
            sl_distance = 0.02
            tp_distance = 0.02
        
        sample = TrainingSample(
            features=features,
            direction=direction,
            entry_offset=entry_offset,
            sl_distance=sl_distance,
            tp_distance=tp_distance,
            pnl_percent=0.0
        )
        samples.append(sample)
    
    return samples


def load_training_data_from_redis(n_samples_per_symbol: int = 100) -> List[TrainingSample]:
    """
    Carga datos de entrenamiento desde Redis
    En producción, esto leería de foresight:predictions:resolved
    """
    # Por ahora, usar datos sintéticos
    return generate_synthetic_training_data(n_samples_per_symbol * len(SYMBOLS))


# ========================
# MAIN
# ========================
def train_model():
    """Entrena el modelo"""
    print("=" * 50)
    print("ETHERAI SMC TRANSFORMER - TRAINING")
    print("=" * 50)
    
    # Load data
    print("\nLoading training data...")
    samples = load_training_data_from_redis()
    print(f"Total samples: {len(samples)}")
    
    # Split train/val
    np.random.shuffle(samples)
    val_size = int(len(samples) * 0.2)
    train_samples = samples[val_size:]
    val_samples = samples[:val_size]
    
    # Create datasets
    train_dataset = SMCDataset(train_samples)
    val_dataset = SMCDataset(val_samples)
    
    train_loader = DataLoader(
        train_dataset, 
        batch_size=MODEL_CONFIG['batch_size'],
        shuffle=True
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=MODEL_CONFIG['batch_size']
    )
    
    # Create model
    print("\nCreating model...")
    model = SMCTransformer(
        feature_dim=MODEL_CONFIG['feature_dim'],
        d_model=MODEL_CONFIG['d_model'],
        nhead=MODEL_CONFIG['nhead'],
        num_layers=MODEL_CONFIG['num_layers'],
        dropout=MODEL_CONFIG['dropout']
    )
    
    print(f"Model parameters: {sum(p.numel() for p in model.parameters()):,}")
    
    # Train
    trainer = SMCTrainer(model, MODEL_CONFIG)
    history = trainer.train(train_loader, val_loader, epochs=MODEL_CONFIG['epochs'])
    
    # Save final model
    trainer.save_model('smc_model_final.pth')
    
    print("\nTraining complete!")
    return model, history


def predict_sample():
    """Test de predicción"""
    print("=" * 50)
    print("ETHERAI SMC TRANSFORMER - INFERENCE TEST")
    print("=" * 50)
    
    # Create predictor
    predictor = SMCPredictor()
    
    # Test con features aleatorios
    test_features = np.random.randn(25).astype(np.float32)
    test_features[3] = 0.5  # OB distance
    test_features[7] = 0.8  # OB strength
    test_features[10] = 0.3  # FVG distance
    
    print("\nInput features (sample):")
    print(f"  OB Distance: {test_features[3]:.2f}")
    print(f"  OB Strength: {test_features[7]:.2f}")
    print(f"  FVG Distance: {test_features[10]:.2f}")
    
    # Predict
    result = predictor.predict(test_features)
    
    print("\nPrediction:")
    print(f"  Direction: {result['direction']}")
    print(f"  Confidence: {result['confidence']:.2%}")
    print(f"  Entry Offset: {result['entry_offset']:.2%}")
    print(f"  SL Distance: {result['sl_distance']:.2%}")
    print(f"  TP Distance: {result['tp_distance']:.2%}")
    
    return result


if __name__ == '__main__':
    import sys
    
    if len(sys.argv) > 1:
        if sys.argv[1] == 'train':
            train_model()
        elif sys.argv[1] == 'predict':
            predict_sample()
        else:
            print("Usage: python smc_transformer.py [train|predict]")
    else:
        # Default: test prediction
        predict_sample()
