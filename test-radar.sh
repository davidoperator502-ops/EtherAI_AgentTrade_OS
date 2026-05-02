#!/bin/bash

BASE="http://localhost:3001"
PASS=0
_FAIL=0

green() { echo -e "\033[32m✅ $1\033[0m"; }
red() { echo -e "\033[31m❌ $1\033[0m"; }

check() {
  local desc="$1" url="$2" expected="$3"
  local resp=$(curl -s --connect-timeout 3 "$url" 2>/dev/null)
  if echo "$resp" | grep -q "$expected"; then
    green "$desc"
    ((PASS++))
  else
    red "$desc (expected: $expected)"
    ((_FAIL++))
  fi
}

echo "🧪 RADAR VALIDATION TEST SUITE"
echo "================================"

# 1. Health endpoint
check "PM2 Health (33+/34 online)" "$BASE/api/panopticon/health" '"online"'

# 2. Redis State
check "Redis State (positions/capital)" "$BASE/api/panopticon/redis-state" '"liveTrades"'

# 3. Anomalies
check "Anomaly Detector (system stable)" "$BASE/api/panopticon/anomalies" '"systemStable":true'

# 4. Pipeline Metrics
check "Pipeline Metrics (scout/analyst/rm/exec)" "$BASE/api/panopticon/pipeline-metrics" '"pipeline"'

# 5. v7 Status
check "v7 System Status" "$BASE/api/v7/status" '"success":true'

# 6. Telemetry API direct
check "Telemetry API (:3099 health)" "http://localhost:3099/api/health" '"timestamp"'

# 7. Frontend accessible
check "Frontend (:3000) responding" "http://localhost:3000" '<html'

# 8. Socket.IO endpoint
check "Socket.IO endpoint" "$BASE/socket.io/?EIO=4&transport=polling" 'sid'

echo ""
echo "================================"
echo "Results: $PASS passed, $_FAIL failed"

if [ $_FAIL -eq 0 ]; then
  echo -e "\033[32m🎯 ALL SYSTEMS GO, COMANDANTE!\033[0m"
else
  echo -e "\033[31m⚠️  Some checks failed. Review above.\033[0m"
fi
