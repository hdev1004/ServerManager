import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models import Server, ESXiHost, ServerGroup, SavedScript, CommandWhitelist
from app.schemas import (
    ServerCreate, ServerResponse, CommandRequest,
    ServerGroupCreate, ServerGroupResponse, SortUpdateRequest,
)
from app.services import ssh_service, vmware_service
from app.services.auth_service import require_admin, get_current_user
from app.models import User
from wakeonlan import send_magic_packet
import asyncio

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/servers", tags=["servers"])


async def _check_vm_ip(ip: str, db: AsyncSession):
    result = await db.execute(select(ESXiHost).order_by(ESXiHost.id))
    hosts = result.scalars().all()
    logger.info(f"[VM Check] Checking IP {ip} against {len(hosts)} ESXi host(s)")
    for h in hosts:
        try:
            vms = await vmware_service.get_vm_list(h.host, h.port, h.username, h.password)
            for v in vms:
                vm_ip = v.get("ip_address", "")
                if vm_ip and vm_ip == ip:
                    logger.info(f"[VM Check] Match found: {ip} = {v.get('name')} on {h.name}")
                    return True, v.get("name", ""), h.name
        except Exception as e:
            logger.warning(f"[VM Check] Failed to query ESXi {h.host}: {e}")
            continue
    logger.info(f"[VM Check] No VM match for {ip}")
    return False, None, None


# ── Groups ──

@router.get("/groups", response_model=list[ServerGroupResponse])
async def list_groups(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ServerGroup).order_by(ServerGroup.sort_order, ServerGroup.id))
    return result.scalars().all()


@router.post("/groups", response_model=ServerGroupResponse)
async def create_group(data: ServerGroupCreate, db: AsyncSession = Depends(get_db)):
    # 마지막 순서 뒤에 추가
    result = await db.execute(select(ServerGroup).order_by(ServerGroup.sort_order.desc()))
    last = result.scalars().first()
    group = ServerGroup(name=data.name, color=data.color, sort_order=(last.sort_order + 1) if last else 0)
    db.add(group)
    await db.commit()
    await db.refresh(group)
    return group


# ── Sort (must be before /{group_id}) ──

@router.put("/sort")
async def update_sort(req: SortUpdateRequest, db: AsyncSession = Depends(get_db)):
    for item in req.items:
        result = await db.execute(select(Server).where(Server.id == item["id"]))
        srv = result.scalar_one_or_none()
        if srv:
            srv.sort_order = item.get("sort_order", 0)
            srv.group_id = item.get("group_id")
    await db.commit()
    return {"message": "Updated"}


@router.put("/groups/sort")
async def update_group_sort(req: SortUpdateRequest, db: AsyncSession = Depends(get_db)):
    for item in req.items:
        result = await db.execute(select(ServerGroup).where(ServerGroup.id == item["id"]))
        group = result.scalar_one_or_none()
        if group:
            group.sort_order = item.get("sort_order", 0)
    await db.commit()
    return {"message": "Updated"}


@router.put("/groups/{group_id}", response_model=ServerGroupResponse)
async def update_group(group_id: int, data: ServerGroupCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ServerGroup).where(ServerGroup.id == group_id))
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    group.name = data.name
    group.color = data.color
    await db.commit()
    await db.refresh(group)
    return group


@router.delete("/groups/{group_id}")
async def delete_group(group_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ServerGroup).where(ServerGroup.id == group_id))
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    srv_result = await db.execute(select(Server).where(Server.group_id == group_id))
    for srv in srv_result.scalars().all():
        srv.group_id = None
    await db.delete(group)
    await db.commit()
    return {"message": "Deleted"}


@router.post("/groups/{group_id}/toggle")
async def toggle_group(group_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ServerGroup).where(ServerGroup.id == group_id))
    group = result.scalar_one_or_none()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    group.collapsed = not group.collapsed
    await db.commit()
    return {"collapsed": group.collapsed}


# ── Servers ──

@router.get("", response_model=list[ServerResponse])
async def list_servers(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).order_by(Server.sort_order, Server.id))
    return result.scalars().all()


@router.get("/status")
async def list_servers_with_status(db: AsyncSession = Depends(get_db)):
    """DB에 캐싱된 상태를 즉시 반환 (백그라운드에서 30초마다 갱신)"""
    result = await db.execute(select(Server).order_by(Server.sort_order, Server.id))
    servers = result.scalars().all()
    return [
        {
            "id": s.id, "name": s.name, "host": s.host, "port": s.port,
            "username": s.username, "os_type": s.os_type,
            "mac_address": s.mac_address, "description": s.description,
            "is_vm": s.is_vm, "vm_name": s.vm_name,
            "esxi_host_name": s.esxi_host_name,
            "group_id": s.group_id, "sort_order": s.sort_order,
            "status": s.status or "unknown",
        }
        for s in servers
    ]


@router.post("", response_model=ServerResponse)
async def create_server(server: ServerCreate, db: AsyncSession = Depends(get_db)):
    db_server = Server(**server.model_dump())

    # 수동 VM 지정이 없으면 IP로 자동 감지 시도
    if not server.is_vm:
        is_vm, vm_name, esxi_host_name = await _check_vm_ip(server.host, db)
        db_server.is_vm = is_vm
        db_server.vm_name = vm_name
        db_server.esxi_host_name = esxi_host_name

    # 마지막 순서 뒤에 추가
    last_result = await db.execute(select(Server).order_by(Server.sort_order.desc()))
    last = last_result.scalars().first()
    db_server.sort_order = (last.sort_order + 1) if last else 0

    db.add(db_server)
    await db.commit()
    await db.refresh(db_server)
    return db_server


# ── Command Whitelist ──

@router.get("/whitelist")
async def list_whitelist(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(CommandWhitelist).order_by(CommandWhitelist.id))
    return [
        {"id": w.id, "command": w.command, "description": w.description}
        for w in result.scalars().all()
    ]


@router.post("/whitelist")
async def add_whitelist(data: dict, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    item = CommandWhitelist(
        command=data.get("command", "").strip(),
        description=data.get("description"),
    )
    if not item.command:
        raise HTTPException(status_code=400, detail="명령어를 입력해주세요")
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {"id": item.id, "command": item.command}


@router.delete("/whitelist/{item_id}")
async def delete_whitelist(item_id: int, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(CommandWhitelist).where(CommandWhitelist.id == item_id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Not found")
    await db.delete(item)
    await db.commit()
    return {"message": "Deleted"}


# ── Saved Scripts ──

@router.get("/scripts/list")
async def list_scripts(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SavedScript).where(SavedScript.user_id == user.id).order_by(SavedScript.id.desc())
    )
    scripts = result.scalars().all()
    return [
        {"id": s.id, "name": s.name, "command": s.command, "description": s.description}
        for s in scripts
    ]


@router.post("/scripts")
async def create_script(data: dict, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    script = SavedScript(
        user_id=user.id,
        name=data.get("name", ""),
        command=data.get("command", ""),
        description=data.get("description"),
    )
    db.add(script)
    await db.commit()
    await db.refresh(script)
    return {"id": script.id, "name": script.name}


@router.delete("/scripts/{script_id}")
async def delete_script(script_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SavedScript).where(SavedScript.id == script_id, SavedScript.user_id == user.id)
    )
    script = result.scalar_one_or_none()
    if not script:
        raise HTTPException(status_code=404, detail="Script not found")
    await db.delete(script)
    await db.commit()
    return {"message": "Deleted"}


# ── Server by ID (must be LAST - catches all /{path}) ──

@router.get("/{server_id}")
async def get_server(server_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    return server


@router.put("/{server_id}", response_model=ServerResponse)
async def update_server(server_id: int, data: ServerCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    for key, value in data.model_dump().items():
        # 비밀번호가 비어있으면 기존 값 유지
        if key == "password" and not value:
            continue
        setattr(server, key, value)

    # 수동 VM 지정이 없으면 IP로 자동 감지
    if not data.is_vm:
        is_vm, vm_name, esxi_host_name = await _check_vm_ip(data.host, db)
        server.is_vm = is_vm
        server.vm_name = vm_name
        server.esxi_host_name = esxi_host_name

    await db.commit()
    await db.refresh(server)
    return server


@router.delete("/{server_id}")
async def delete_server(server_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    await db.delete(server)
    await db.commit()
    return {"message": "Deleted"}


@router.post("/{server_id}/power/{action}")
async def server_power(server_id: int, action: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    if action == "wol":
        if not server.mac_address:
            raise HTTPException(status_code=400, detail="MAC address not configured")
        send_magic_packet(server.mac_address)
        return {"success": True, "message": "WOL packet sent"}

    return await ssh_service.power_action(server.host, server.port, server.username, server.password or "", action)


@router.get("/{server_id}/monitoring")
async def server_monitoring(server_id: int, db: AsyncSession = Depends(get_db)):
    from app.services.status_checker import request_monitoring, get_monitor_cache
    from app.routers.agent import get_agent_data

    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    # 에이전트 데이터 우선
    agent = get_agent_data(server_id)
    if agent:
        return agent

    cached = get_monitor_cache(server_id)
    if cached:
        return cached

    data = await request_monitoring(server_id)
    return data or {}


@router.get("/{server_id}/quick-stats")
async def server_quick_stats(server_id: int, db: AsyncSession = Depends(get_db)):
    """대시보드용 경량 모니터링 - 에이전트 우선, 없으면 SSH"""
    from app.routers.agent import get_agent_data

    result = await db.execute(select(Server).where(Server.id == server_id))
    server = result.scalar_one_or_none()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    agent = get_agent_data(server_id)
    if agent:
        return {
            "cpu_usage": agent.get("cpu_usage", "0"),
            "memory": agent.get("memory", '{"total":0,"used":0}') if isinstance(agent.get("memory"), str) else str(agent.get("memory", {})).replace("'", '"'),
            "disk": agent.get("disk", '{"percent":"0%"}') if isinstance(agent.get("disk"), str) else str(agent.get("disk", {})).replace("'", '"'),
        }

    return await ssh_service.get_quick_stats(server.host, server.port, server.username, server.password or "")


@router.get("/quick-stats/all")
async def all_quick_stats(db: AsyncSession = Depends(get_db)):
    """대시보드용: 캐시/에이전트 데이터만 즉시 반환. SSH 호출 없음."""
    from app.routers.agent import get_agent_data
    from app.services.status_checker import get_monitor_cache
    import json as _json

    result = await db.execute(select(Server).order_by(Server.sort_order, Server.id))
    servers = result.scalars().all()
    stats = {}

    for srv in servers:
        if srv.status != "online":
            continue

        # 1순위: 에이전트 데이터
        agent = get_agent_data(srv.id)
        if agent:
            cpu = agent.get("cpu_usage", "0")
            mem = agent.get("memory", {})
            disk = agent.get("disk", {})
            if isinstance(mem, str):
                try: mem = _json.loads(mem)
                except Exception: mem = {}
            if isinstance(disk, str):
                try: disk = _json.loads(disk)
                except Exception: disk = {}
            mem_pct = round(mem.get("used", 0) / mem.get("total", 1) * 100) if mem.get("total") else 0
            disk_pct = float(str(disk.get("percent", "0")).replace("%", "")) if disk.get("percent") else 0
            stats[srv.id] = {"id": srv.id, "cpu": float(cpu) if cpu != "N/A" else 0, "mem": mem_pct, "disk": disk_pct, "source": "agent"}
            continue

        # 2순위: 모니터링 캐시
        cached = get_monitor_cache(srv.id)
        if cached:
            cpu = float(cached.get("cpu_usage", "0")) if cached.get("cpu_usage", "N/A") != "N/A" else 0
            mem = {}
            disk = {}
            try: mem = _json.loads(cached.get("memory", "{}"))
            except Exception: pass
            try: disk = _json.loads(cached.get("disk", "{}"))
            except Exception: pass
            mem_pct = round(mem.get("used", 0) / mem.get("total", 1) * 100) if mem.get("total") else 0
            disk_pct = float(str(disk.get("percent", "0")).replace("%", "")) if disk.get("percent") else 0
            stats[srv.id] = {"id": srv.id, "cpu": cpu, "mem": mem_pct, "disk": disk_pct, "source": "cache"}
            continue

        # 데이터 없음
        stats[srv.id] = {"id": srv.id, "cpu": None, "mem": None, "disk": None, "source": "none"}

    return stats


@router.post("/command")
async def run_command(req: CommandRequest, db: AsyncSession = Depends(get_db)):
    # 화이트리스트 검증
    wl_result = await db.execute(select(CommandWhitelist))
    whitelist = [w.command for w in wl_result.scalars().all()]

    if whitelist:
        # 입력된 명령어를 줄 단위로 분리
        lines = [l.strip() for l in req.command.strip().splitlines() if l.strip()]
        for line in lines:
            # 각 줄의 첫 번째 명령어(파이프 앞)를 기준으로 검사
            base_cmd = line.split("|")[0].strip().split()[0] if line.split("|")[0].strip() else ""
            if not any(base_cmd == w or base_cmd.startswith(w + " ") or line.startswith(w) for w in whitelist):
                raise HTTPException(
                    status_code=403,
                    detail=f"허용되지 않은 명령어: {base_cmd}"
                )

    result = await db.execute(select(Server).where(Server.id.in_(req.server_ids)))
    servers = result.scalars().all()
    if not servers:
        raise HTTPException(status_code=404, detail="No servers found")

    async def exec_on(srv):
        res = await ssh_service.run_command(srv.host, srv.port, srv.username, srv.password or "", req.command)
        return {"server_id": srv.id, "server_name": srv.name, "host": srv.host, **res}

    tasks = [exec_on(s) for s in servers]
    return await asyncio.gather(*tasks)
