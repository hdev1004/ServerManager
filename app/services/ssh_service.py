import socket
import paramiko
import asyncio
from concurrent.futures import ThreadPoolExecutor

executor = ThreadPoolExecutor(max_workers=20)


def _ssh_connect(host: str, port: int, username: str, password: str):
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(host, port=port, username=username, password=password, timeout=10)
    return client


def _run_command(host: str, port: int, username: str, password: str, command: str) -> dict:
    try:
        client = _ssh_connect(host, port, username, password)
        stdin, stdout, stderr = client.exec_command(command, timeout=30)
        output = stdout.read().decode("utf-8", errors="replace")
        error = stderr.read().decode("utf-8", errors="replace")
        exit_code = stdout.channel.recv_exit_status()
        client.close()
        return {"success": True, "output": output, "error": error, "exit_code": exit_code}
    except Exception as e:
        return {"success": False, "output": "", "error": str(e), "exit_code": -1}


def _run_multi_commands(host: str, port: int, username: str, password: str, commands: dict) -> dict:
    """SSH 1회 접속으로 여러 명령어를 실행"""
    results = {}
    try:
        client = _ssh_connect(host, port, username, password)
        for key, cmd in commands.items():
            try:
                stdin, stdout, stderr = client.exec_command(cmd, timeout=15)
                output = stdout.read().decode("utf-8", errors="replace").strip()
                results[key] = output if output else "N/A"
            except Exception:
                results[key] = "N/A"
        client.close()
    except Exception as e:
        for key in commands:
            results[key] = "N/A"
    return results


async def run_command(host: str, port: int, username: str, password: str, command: str) -> dict:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _run_command, host, port, username, password, command)


def _check_status(host: str, port: int, username: str, password: str) -> str:
    """TCP 포트 연결로 빠르게 상태 확인"""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(2)
        result = sock.connect_ex((host, port))
        sock.close()
        return "online" if result == 0 else "offline"
    except Exception:
        return "offline"


async def check_status(host: str, port: int, username: str, password: str) -> str:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _check_status, host, port, username, password)


async def get_system_info(host: str, port: int, username: str, password: str) -> dict:
    """전체 모니터링 정보 (SSH 1회 접속)"""
    commands = {
        "hostname": "hostname",
        "uptime": "uptime -p 2>/dev/null || uptime",
        "cpu_usage": "top -bn1 | grep 'Cpu(s)' | awk '{print $2}' 2>/dev/null || echo 'N/A'",
        "memory": "free -b | grep Mem | awk '{printf \"{\\\"total\\\":%s,\\\"used\\\":%s,\\\"free\\\":%s}\", $2, $3, $4}'",
        "disk": "df -B1 / | tail -1 | awk '{printf \"{\\\"total\\\":%s,\\\"used\\\":%s,\\\"available\\\":%s,\\\"percent\\\":\\\"%s\\\"}\", $2, $3, $4, $5}'",
        "load": "cat /proc/loadavg | awk '{printf \"{\\\"1min\\\":%s,\\\"5min\\\":%s,\\\"15min\\\":%s}\", $1, $2, $3}'",
        "os_info": "cat /etc/os-release 2>/dev/null | grep PRETTY_NAME | cut -d= -f2 | tr -d '\"' || uname -s",
        "cpu_cores": "nproc 2>/dev/null || echo 1",
        "open_ports": "ss -tlnp 2>/dev/null | grep LISTEN | awk '{print $4}' | rev | cut -d: -f1 | rev | sort -n | uniq | tr '\\n' ',' | sed 's/,$//'",
    }
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _run_multi_commands, host, port, username, password, commands)


async def get_quick_stats(host: str, port: int, username: str, password: str) -> dict:
    """대시보드용 경량 모니터링 (SSH 1회, 명령어 3개)"""
    commands = {
        "cpu_usage": "top -bn1 | grep 'Cpu(s)' | awk '{print $2}' 2>/dev/null || echo '0'",
        "memory": "free -b | grep Mem | awk '{printf \"{\\\"total\\\":%s,\\\"used\\\":%s}\", $2, $3}'",
        "disk": "df -B1 / | tail -1 | awk '{printf \"{\\\"percent\\\":\\\"%s\\\"}\", $5}'",
    }
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _run_multi_commands, host, port, username, password, commands)


async def power_action(host: str, port: int, username: str, password: str, action: str) -> dict:
    actions = {
        "shutdown": "sudo shutdown -h now",
        "reboot": "sudo reboot",
    }
    if action not in actions:
        return {"success": False, "error": f"Unknown action: {action}"}
    return await run_command(host, port, username, password, actions[action])
