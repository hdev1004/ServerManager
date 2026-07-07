#!/bin/bash
# Server Manager Agent
# Collects system metrics and sends to server manager

CONFIG_FILE="/opt/server-manager-agent/agent.conf"

# 설정 파일 읽기
if [ ! -f "$CONFIG_FILE" ]; then
    echo "Config file not found: $CONFIG_FILE"
    exit 1
fi
source "$CONFIG_FILE"

while true; do
    CPU=$(top -bn1 2>/dev/null | grep 'Cpu(s)' | awk '{print $2}' || echo "0")
    MEM=$(free -b 2>/dev/null | grep Mem | awk '{printf "{\"total\":%s,\"used\":%s,\"free\":%s}", $2, $3, $4}' || echo '{"total":0,"used":0,"free":0}')
    DISK=$(df -B1 / 2>/dev/null | tail -1 | awk '{printf "{\"total\":%s,\"used\":%s,\"available\":%s,\"percent\":\"%s\"}", $2, $3, $4, $5}' || echo '{"total":0,"used":0,"available":0,"percent":"0%"}')
    LOAD=$(cat /proc/loadavg 2>/dev/null | awk '{printf "{\"1min\":%s,\"5min\":%s,\"15min\":%s}", $1, $2, $3}' || echo '{"1min":0,"5min":0,"15min":0}')
    HOSTNAME=$(hostname 2>/dev/null || echo "unknown")
    UPTIME=$(uptime -p 2>/dev/null || uptime 2>/dev/null || echo "unknown")
    CORES=$(nproc 2>/dev/null || echo "1")
    OS_INFO=$(cat /etc/os-release 2>/dev/null | grep PRETTY_NAME | cut -d= -f2 | tr -d '"' || uname -s)
    PORTS=$(ss -tlnp 2>/dev/null | grep LISTEN | awk '{print $4}' | rev | cut -d: -f1 | rev | sort -n | uniq | tr '\n' ',' | sed 's/,$//')

    JSON="{\"cpu_usage\":\"${CPU}\",\"memory\":${MEM},\"disk\":${DISK},\"load\":${LOAD},\"hostname\":\"${HOSTNAME}\",\"uptime\":\"${UPTIME}\",\"cpu_cores\":\"${CORES}\",\"os_info\":\"${OS_INFO}\",\"open_ports\":\"${PORTS}\"}"

    curl -s -X POST "${MANAGER_URL}/api/agent/report/${AGENT_KEY}" \
        -H "Content-Type: application/json" \
        -d "${JSON}" > /dev/null 2>&1

    sleep ${INTERVAL:-15}
done
