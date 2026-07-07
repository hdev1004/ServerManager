import asyncio
import logging
from datetime import datetime, timezone
from sqlalchemy import select
from app.database import async_session
from app.models import Server, ESXiHost
from app.services.ssh_service import check_status
from app.services import vmware_service

logger = logging.getLogger(__name__)

SERVER_CHECK_INTERVAL = 30  # 초
VM_CHECK_INTERVAL = 60  # 초

# VM 캐시 (메모리)
vm_cache = {
    "data": {},      # { esxi_host_id: { "host_name": ..., "vms": [...] } }
    "updated_at": None,
}


async def status_check_loop():
    """백그라운드에서 모든 서버 상태를 주기적으로 체크하여 DB에 저장"""
    await asyncio.sleep(3)
    logger.info("[StatusChecker] Started (interval: %ds)", SERVER_CHECK_INTERVAL)

    while True:
        try:
            async with async_session() as db:
                result = await db.execute(select(Server))
                servers = result.scalars().all()

                if servers:
                    async def check_one(srv):
                        try:
                            status = await check_status(srv.host, srv.port, srv.username, srv.password or "")
                            srv.status = status
                            srv.status_checked_at = datetime.now(timezone.utc)
                        except Exception as e:
                            logger.warning("[StatusChecker] Error checking %s: %s", srv.host, e)
                            srv.status = "unknown"

                    await asyncio.gather(*[check_one(s) for s in servers])
                    await db.commit()

                    online = sum(1 for s in servers if s.status == "online")
                    logger.info("[StatusChecker] Servers: %d checked (%d online)", len(servers), online)

        except Exception as e:
            logger.error("[StatusChecker] Server loop error: %s", e)

        await asyncio.sleep(SERVER_CHECK_INTERVAL)


async def vm_check_loop():
    """백그라운드에서 모든 ESXi 호스트의 VM 목록을 주기적으로 캐싱"""
    await asyncio.sleep(5)
    logger.info("[VMChecker] Started (interval: %ds)", VM_CHECK_INTERVAL)

    while True:
        try:
            async with async_session() as db:
                result = await db.execute(select(ESXiHost).order_by(ESXiHost.id))
                hosts = result.scalars().all()

                new_cache = {}
                for h in hosts:
                    try:
                        vms = await vmware_service.get_vm_list(h.host, h.port, h.username, h.password)
                        new_cache[h.id] = {
                            "host_name": h.name,
                            "color": h.color or "#3182f6",
                            "vms": vms if not (vms and vms[0].get("error")) else [],
                        }
                    except Exception as e:
                        logger.warning("[VMChecker] Error querying %s: %s", h.host, e)
                        # 기존 캐시 유지
                        if h.id in vm_cache["data"]:
                            new_cache[h.id] = vm_cache["data"][h.id]

                vm_cache["data"] = new_cache
                vm_cache["updated_at"] = datetime.now(timezone.utc).isoformat()

                total_vms = sum(len(d["vms"]) for d in new_cache.values())
                logger.info("[VMChecker] Cached %d VMs from %d hosts", total_vms, len(hosts))

        except Exception as e:
            logger.error("[VMChecker] Loop error: %s", e)

        await asyncio.sleep(VM_CHECK_INTERVAL)


def get_vm_cache():
    return vm_cache


# ── 모니터링 온디맨드 캐시 ──

MONITOR_REFRESH_INTERVAL = 15  # 초
MONITOR_EXPIRE = 120  # 2분간 요청 없으면 수집 중단

# { server_id: { "data": {...}, "updated_at": "...", "last_requested": datetime } }
monitor_cache = {}
_monitor_task = None


async def request_monitoring(server_id: int):
    """모니터링 데이터 요청 - 캐시가 있으면 즉시 반환, 없으면 수집 시작"""
    now = datetime.now(timezone.utc)

    if server_id in monitor_cache:
        monitor_cache[server_id]["last_requested"] = now
        return monitor_cache[server_id]["data"]

    # 처음 요청 - 즉시 수집
    monitor_cache[server_id] = {
        "data": None,
        "updated_at": None,
        "last_requested": now,
    }
    await _fetch_monitor_data(server_id)
    _ensure_monitor_loop()
    return monitor_cache[server_id]["data"]


async def _fetch_monitor_data(server_id: int):
    """서버에서 모니터링 데이터 수집"""
    from app.services.ssh_service import get_system_info
    try:
        async with async_session() as db:
            result = await db.execute(select(Server).where(Server.id == server_id))
            srv = result.scalar_one_or_none()
            if not srv:
                return
            data = await get_system_info(srv.host, srv.port, srv.username, srv.password or "")
            if server_id in monitor_cache:
                monitor_cache[server_id]["data"] = data
                monitor_cache[server_id]["updated_at"] = datetime.now(timezone.utc).isoformat()
    except Exception as e:
        logger.warning("[MonitorCache] Error fetching server %d: %s", server_id, e)


def _ensure_monitor_loop():
    """백그라운드 갱신 루프가 없으면 시작"""
    global _monitor_task
    if _monitor_task is None or _monitor_task.done():
        _monitor_task = asyncio.create_task(_monitor_refresh_loop())


async def _monitor_refresh_loop():
    """활성 모니터링 대상만 주기적으로 갱신"""
    logger.info("[MonitorCache] Refresh loop started")
    while True:
        await asyncio.sleep(MONITOR_REFRESH_INTERVAL)
        now = datetime.now(timezone.utc)

        # 만료된 항목 제거
        expired = [
            sid for sid, entry in monitor_cache.items()
            if (now - entry["last_requested"]).total_seconds() > MONITOR_EXPIRE
        ]
        for sid in expired:
            del monitor_cache[sid]
            logger.info("[MonitorCache] Expired server %d", sid)

        # 활성 항목 없으면 루프 종료
        if not monitor_cache:
            logger.info("[MonitorCache] No active monitors, loop stopped")
            return

        # 활성 항목 갱신
        tasks = [_fetch_monitor_data(sid) for sid in list(monitor_cache.keys())]
        await asyncio.gather(*tasks)


def get_monitor_cache(server_id: int):
    entry = monitor_cache.get(server_id)
    if entry:
        entry["last_requested"] = datetime.now(timezone.utc)
        return entry["data"]
    return None
