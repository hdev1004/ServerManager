import uuid
import os
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models import Server
from app.services import ssh_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/agent", tags=["agent"])

# 에이전트 데이터 메모리 캐시
agent_data_cache = {}


def get_agent_data(server_id: int):
    for key, entry in agent_data_cache.items():
        if entry.get("server_id") == server_id:
            elapsed = (datetime.now(timezone.utc) - entry["last_seen"]).total_seconds()
            if elapsed < 60:
                return entry["data"]
    return None


@router.post("/report/{agent_key}")
async def agent_report(agent_key: str, data: dict, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.agent_key == agent_key))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Invalid agent key")

    agent_data_cache[agent_key] = {
        "server_id": server.id,
        "data": data,
        "last_seen": datetime.now(timezone.utc),
    }

    server.status = "online"
    server.status_checked_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True}


def _build_conf(manager_url: str, agent_key: str, interval: int = 15) -> str:
    return f'MANAGER_URL="{manager_url}"\nAGENT_KEY="{agent_key}"\nINTERVAL={interval}\n'


@router.post("/deploy/{server_id}")
async def deploy_agent(server_id: int, data: dict, db: AsyncSession = Depends(get_db)):
    import traceback
    try:
        manager_url = data.get("manager_url", "")
        if not manager_url:
            return {"success": False, "error": "manager_url is required"}

        logger.info("[Agent Deploy] server_id=%s, manager_url=%s", server_id, manager_url)
        result = await db.execute(select(Server).where(Server.id == server_id))
        server = result.scalar_one_or_none()
        if not server:
            return {"success": False, "error": "Server not found"}

        agent_key = server.agent_key or str(uuid.uuid4())[:16]
        server.agent_key = agent_key

        # 스크립트 읽기
        script_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "agent_script.sh")
        logger.info("[Agent Deploy] script_path=%s, exists=%s", script_path, os.path.exists(script_path))
        if not os.path.exists(script_path):
            script_path = os.path.join("app", "agent_script.sh")
        with open(script_path, "r", encoding="utf-8") as f:
            script = f.read()

        conf = _build_conf(manager_url.rstrip("/"), agent_key)

        service_unit = "[Unit]\nDescription=Server Manager Agent\nAfter=network.target\n\n[Service]\nType=simple\nExecStart=/bin/bash /opt/server-manager-agent/agent.sh\nRestart=always\nRestartSec=5\n\n[Install]\nWantedBy=multi-user.target"

        ssh_args = (server.host, server.port, server.username, server.password or "")

        # 1) 디렉토리 생성
        res = await ssh_service.run_command(*ssh_args, "mkdir -p /opt/server-manager-agent")
        if not res["success"]:
            await db.commit()
            return {"success": False, "error": "mkdir failed: " + res.get("error", "")}

        # 2) 설정 파일 (echo로 작성)
        conf_escaped = conf.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$")
        res = await ssh_service.run_command(*ssh_args, f'printf "{conf_escaped}" > /opt/server-manager-agent/agent.conf')
        if not res["success"]:
            await db.commit()
            return {"success": False, "error": "conf write failed: " + res.get("error", "")}

        # 3) 스크립트 (base64로 전송 - 특수문자 문제 회피)
        import base64
        script_b64 = base64.b64encode(script.encode("utf-8")).decode("ascii")
        res = await ssh_service.run_command(*ssh_args, f'echo "{script_b64}" | base64 -d > /opt/server-manager-agent/agent.sh && chmod +x /opt/server-manager-agent/agent.sh')
        if not res["success"]:
            await db.commit()
            return {"success": False, "error": "script write failed: " + res.get("error", "")}

        # 4) systemd 서비스 파일 (base64)
        svc_b64 = base64.b64encode(service_unit.encode("utf-8")).decode("ascii")
        res = await ssh_service.run_command(*ssh_args, f'echo "{svc_b64}" | base64 -d > /etc/systemd/system/sm-agent.service')
        if not res["success"]:
            await db.commit()
            return {"success": False, "error": "service file failed: " + res.get("error", "")}

        # 5) 서비스 등록 및 시작
        res = await ssh_service.run_command(*ssh_args, "systemctl daemon-reload && systemctl enable sm-agent && systemctl restart sm-agent")
        if not res["success"]:
            await db.commit()
            return {"success": False, "error": "systemctl failed: " + res.get("error", "")}

        server.agent_installed = True
        await db.commit()
        return {"success": True, "message": "에이전트가 설치되었습니다", "agent_key": agent_key}

    except Exception as e:
        err = traceback.format_exc()
        logger.error("[Agent Deploy] Exception:\n%s", err)
        return {"success": False, "error": str(e)}


@router.post("/update-config/{server_id}")
async def update_agent_config(server_id: int, data: dict, db: AsyncSession = Depends(get_db)):
    manager_url = data.get("manager_url", "")
    """에이전트 설정(주소)만 변경 - 재설치 불필요"""
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    if not server.agent_key:
        raise HTTPException(status_code=400, detail="Agent not installed")

    conf = _build_conf(manager_url.rstrip("/"), server.agent_key)
    cmd = (
        f"cat > /opt/server-manager-agent/agent.conf << 'CONF_EOF'\n{conf}CONF_EOF"
        " && systemctl restart sm-agent"
    )
    res = await ssh_service.run_command(
        server.host, server.port, server.username, server.password or "", cmd
    )

    if res["success"]:
        return {"success": True, "message": "설정이 변경되었습니다"}
    else:
        return {"success": False, "error": res["error"]}


@router.post("/remove/{server_id}")
async def remove_agent(server_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    cmd = "systemctl stop sm-agent 2>/dev/null; systemctl disable sm-agent 2>/dev/null; rm -rf /opt/server-manager-agent /etc/systemd/system/sm-agent.service; systemctl daemon-reload"
    await ssh_service.run_command(
        server.host, server.port, server.username, server.password or "", cmd
    )

    if server.agent_key and server.agent_key in agent_data_cache:
        del agent_data_cache[server.agent_key]

    server.agent_installed = False
    server.agent_key = None
    await db.commit()
    return {"success": True, "message": "에이전트가 제거되었습니다"}


@router.get("/config/{server_id}")
async def get_agent_config(server_id: int, db: AsyncSession = Depends(get_db)):
    """에이전트 현재 설정 조회"""
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        return {"manager_url": "", "interval": 15}
    if not server.agent_installed:
        return {"manager_url": "", "interval": 15}
    try:
        res = await ssh_service.run_command(
            server.host, server.port, server.username, server.password or "",
            "cat /opt/server-manager-agent/agent.conf 2>/dev/null"
        )
        if res["success"] and res["output"]:
            conf = {}
            for line in res["output"].strip().splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    conf[k.strip()] = v.strip().strip('"')
            return {
                "manager_url": conf.get("MANAGER_URL", ""),
                "interval": int(conf.get("INTERVAL", "15")),
            }
    except Exception:
        pass
    return {"manager_url": "", "interval": 15}


@router.get("/status")
async def agent_status_all(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).order_by(Server.sort_order, Server.id))
    servers = result.scalars().all()
    now = datetime.now(timezone.utc)

    items = []
    for s in servers:
        entry = agent_data_cache.get(s.agent_key) if s.agent_key else None
        active = False
        last_seen = None
        if entry:
            elapsed = (now - entry["last_seen"]).total_seconds()
            active = elapsed < 60
            last_seen = entry["last_seen"].isoformat()

        items.append({
            "id": s.id,
            "name": s.name,
            "host": s.host,
            "agent_installed": s.agent_installed or False,
            "agent_active": active,
            "last_seen": last_seen,
        })
    return items
