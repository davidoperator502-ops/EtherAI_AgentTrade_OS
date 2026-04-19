let permissionGranted = false;

export async function requestPermission() {
  if (!('Notification' in window)) {
    console.warn('[Notifications] Browser does not support notifications');
    return false;
  }

  if (Notification.permission === 'granted') {
    permissionGranted = true;
    return true;
  }

  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission();
    permissionGranted = permission === 'granted';
    return permissionGranted;
  }

  return false;
}

export function isEnabled() {
  return permissionGranted || Notification.permission === 'granted';
}

export function showNotification(title, options = {}) {
  if (!isEnabled()) {
    console.log('[Notifications] Not enabled, showing alert instead:', title);
    return null;
  }

  const defaultOptions = {
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    vibrate: [200, 100, 200],
    tag: 'chronos-archive',
    renotify: true,
    ...options
  };

  return new Notification(title, defaultOptions);
}

export function notifySignal(symbol, type, price, reason) {
  const title = type === 'buy' 
    ? `🟢 SEÑAL DE COMPRA - ${symbol}`
    : `🔴 SEÑAL DE VENTA - ${symbol}`;
  
  const body = `${reason}\nPrecio: $${price.toLocaleString()}`;
  
  return showNotification(title, {
    body,
    tag: `signal-${symbol}-${Date.now()}`,
    requireInteraction: true,
    actions: [
      { action: 'buy', title: 'Ver Detalles' },
      { action: 'dismiss', title: 'Cerrar' }
    ]
  });
}

export function notifyTrade(symbol, type, profit, roi) {
  const isProfit = profit >= 0;
  const title = isProfit 
    ? `✅ TRADE CERRADO CON GANANCIA - ${symbol}`
    : `❌ TRADE CERRADO CON PÉRDIDA - ${symbol}`;
  
  const body = `Tipo: ${type}\nProfit: $${profit.toFixed(2)} (${roi.toFixed(2)}%)`;
  
  return showNotification(title, {
    body,
    tag: `trade-${symbol}-${Date.now()}`
  });
}

export function notifyAlert(symbol, message, severity = 'info') {
  const icons = {
    info: 'ℹ️',
    warning: '⚠️',
    error: '🚨',
    success: '✅'
  };
  
  const title = `${icons[severity] || ''} ALERTA - ${symbol}`;
  
  return showNotification(title, {
    body: message,
    tag: `alert-${symbol}-${Date.now()}`,
    severity
  });
}

export function notifyMilestone(type, value) {
  const messages = {
    profit_5: '🎉 +5% de profit alcanzado',
    profit_10: '🚀 +10% de profit alcanzado',
    profit_20: '💰 +20% de profit alcanzado',
    trades_10: '📊 10 trades ejecutados',
    trades_50: '🔥 50 trades ejecutados',
    win_rate_70: '🎯 70% win rate alcanzado',
    streak_5: '⭐ 5 wins consecutivos'
  };
  
  const title = '🏆 HITO ALCANZADO';
  const body = messages[type] || `Milestone: ${type}`;
  
  return showNotification(title, {
    body,
    tag: `milestone-${type}-${Date.now()}`
  });
}

export function scheduleReminder(message, delay = 60000) {
  return setTimeout(() => {
    showNotification('⏰ Recordatorio', {
      body: message,
      tag: `reminder-${Date.now()}`
    });
  }, delay);
}

export function clearNotifications() {
  if ('notifications' in window) {
    Notification.getNotifications().then(notifications => {
      notifications.forEach(n => n.close());
    });
  }
}

export default {
  requestPermission,
  isEnabled,
  showNotification,
  notifySignal,
  notifyTrade,
  notifyAlert,
  notifyMilestone,
  scheduleReminder,
  clearNotifications
};
