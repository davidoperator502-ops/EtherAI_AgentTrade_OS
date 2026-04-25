#!/usr/bin/env python3
"""
ETHERAI FORESIGHT - K-MEANS CLUSTERING
=======================================
Segmenta mercados por régimen usando features extraídas.

Uso: python3 scripts/kmeans_trainer.py
"""

import pandas as pd
import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import train_test_split
import json
import sys
import os

# Add parent directory to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

DATA_PATH = '/home/davicho/EtherAI_AgentTrade_OS/backend/data/ml/foresight_training_data.csv'
OUTPUT_DIR = '/home/davicho/EtherAI_AgentTrade_OS/backend/data/ml'

def load_data():
    """Cargar datos exportados desde Redis"""
    print("[KMEANS] 📊 Cargando datos...")
    df = pd.read_csv(DATA_PATH)
    print(f"[KMEANS]   {len(df)} muestras cargadas")
    return df

def prepare_features(df):
    """Preparar features para clustering"""
    features = df[['atr_pct', 'risk_reward', 'hour_of_day', 'stoploss_pct', 'takeprofit_pct', 'signal_type']].copy()
    
    # Normalizar
    scaler = StandardScaler()
    features_scaled = scaler.fit_transform(features)
    
    return features_scaled, features, scaler

def find_optimal_clusters(features_scaled, max_clusters=8):
    """Encontrar número óptimo de clusters usando elbow method"""
    from sklearn.metrics import silhouette_score
    
    print("\n[KMEANS] 🎯 Buscando clusters óptimos...")
    
    inertias = []
    silhouettes = []
    K_range = range(2, min(max_clusters + 1, len(features_scaled)))
    
    for k in K_range:
        kmeans = KMeans(n_clusters=k, random_state=42, n_init=10)
        labels = kmeans.fit_predict(features_scaled)
        
        inertias.append(kmeans.inertia_)
        silhouettes.append(silhouette_score(features_scaled, labels))
        
        print(f"[KMEANS]   k={k}: inertia={kmeans.inertia_:.2f}, silhouette={silhouettes[-1]:.3f}")
    
    # Best silhouette
    best_k = list(K_range)[np.argmax(silhouettes)]
    print(f"[KMEANS]   → Mejor k={best_k} (silhouette={max(silhouettes):.3f})")
    
    return best_k

def train_kmeans(df, n_clusters=4):
    """Entrenar modelo K-Means"""
    print(f"\n[KMEANS] 🧠 Entrenando con {n_clusters} clusters...")
    
    features_scaled, features, scaler = prepare_features(df)
    
    kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
    clusters = kmeans.fit_predict(features_scaled)
    
    df['cluster'] = clusters
    
    return kmeans, scaler, df

def analyze_clusters(df):
    """Analizar características de cada cluster"""
    print("\n[KMEANS] 📈 Análisis de Clusters:")
    print("=" * 60)
    
    for c in sorted(df['cluster'].unique()):
        cluster_data = df[df['cluster'] == c]
        
        # Calculate statistics
        avg_atr = cluster_data['atr_pct'].mean()
        avg_rr = cluster_data['risk_reward'].mean()
        avg_hour = cluster_data['hour_of_day'].mean()
        win_rate = cluster_data['target_success'].mean() * 100
        avg_pnl = cluster_data['target_pnl'].mean()
        
        # Determine regime type
        if avg_atr > 0.15:
            regime = "HIGH_VOL"
        elif avg_atr < 0.08:
            regime = "LOW_VOL"
        else:
            regime = "MEDIUM_VOL"
        
        if avg_rr < 1.5:
            regime += "_CONSERVATIVE"
        elif avg_rr > 2.5:
            regime += "_AGGRESSIVE"
        
        print(f"\n[Cluster {c}] {regime}")
        print(f"  Muestras:    {len(cluster_data)}")
        print(f"  ATR%:        {avg_atr:.4f}%")
        print(f"  Risk/Reward: {avg_rr:.2f}")
        print(f"  Hora avg:    {avg_hour:.1f} UTC")
        print(f"  Win Rate:    {win_rate:.1f}%")
        print(f"  PnL avg:     {avg_pnl:.2f}%")
        
        # Top symbols
        top_symbols = cluster_data['symbol'].value_counts().head(3)
        print(f"  Símbolos:    {', '.join(top_symbols.index.tolist())}")
    
    print("\n" + "=" * 60)
    return df

def save_model(kmeans, scaler, df, output_dir):
    """Guardar modelo y resultados"""
    import joblib
    
    print(f"\n[KMEANS] 💾 Guardando modelo...")
    
    # Save model
    joblib.dump(kmeans, f'{output_dir}/kmeans_model.pkl')
    joblib.dump(scaler, f'{output_dir}/kmeans_scaler.pkl')
    
    # Save cluster assignments
    df.to_csv(f'{output_dir}/clustered_data.csv', index=False)
    
    # Save cluster summary
    summary = {}
    for c in sorted(df['cluster'].unique()):
        cluster_data = df[df['cluster'] == c]
        summary[f'cluster_{c}'] = {
            'count': int(len(cluster_data)),
            'avg_atr_pct': float(cluster_data['atr_pct'].mean()),
            'avg_risk_reward': float(cluster_data['risk_reward'].mean()),
            'avg_hour': float(cluster_data['hour_of_day'].mean()),
            'win_rate': float(cluster_data['target_success'].mean() * 100),
            'avg_pnl': float(cluster_data['target_pnl'].mean()),
            'top_symbols': cluster_data['symbol'].value_counts().head(5).to_dict()
        }
    
    with open(f'{output_dir}/cluster_summary.json', 'w') as f:
        json.dump(summary, f, indent=2)
    
    print(f"[KMEANS] ✅ Modelo guardado en {output_dir}/")

def main():
    print("=" * 60)
    print("   ETHERAI FORESIGHT - K-MEANS CLUSTERING")
    print("=" * 60)
    
    # Load data
    df = load_data()
    
    # Prepare features
    features_scaled, features, scaler = prepare_features(df)
    
    # Find optimal clusters
    optimal_k = find_optimal_clusters(features_scaled)
    
    # Train model
    kmeans, scaler, df = train_kmeans(df, n_clusters=optimal_k)
    
    # Analyze clusters
    df = analyze_clusters(df)
    
    # Save model
    save_model(kmeans, scaler, df, OUTPUT_DIR)
    
    print("\n[KMEANS] ✅ K-Means training complete!")
    print(f"[KMEANS] 📁 Archivos guardados en: {OUTPUT_DIR}/")

if __name__ == '__main__':
    main()