from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models import ESXiHost
from app.schemas import ESXiHostCreate, ESXiHostResponse
from app.services import vmware_service
from app.services.status_checker import get_vm_cache

router = APIRouter(prefix="/api/esxi", tags=["vmware"])


@router.get("/vms/cached")
async def cached_vms():
    """백그라운드 캐시에서 전체 VM 목록 즉시 반환"""
    cache = get_vm_cache()
    all_vms = []
    for host_id, data in cache["data"].items():
        for v in data["vms"]:
            all_vms.append({**v, "esxi_host": data["host_name"], "esxi_color": data.get("color", "#3182f6")})
    return {"vms": all_vms, "updated_at": cache["updated_at"]}


@router.get("/hosts/{host_id}/vms/cached")
async def cached_host_vms(host_id: int):
    """특정 호스트의 VM 목록을 캐시에서 즉시 반환"""
    cache = get_vm_cache()
    data = cache["data"].get(host_id)
    if data:
        return {"host_id": host_id, "host_name": data["host_name"], "vms": data["vms"], "updated_at": cache["updated_at"]}
    return {"host_id": host_id, "host_name": "", "vms": [], "updated_at": cache["updated_at"]}


@router.get("/hosts", response_model=list[ESXiHostResponse])
async def list_hosts(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).order_by(ESXiHost.id))
    return result.scalars().all()


@router.post("/hosts", response_model=ESXiHostResponse)
async def create_host(host: ESXiHostCreate, db: AsyncSession = Depends(get_db)):
    db_host = ESXiHost(**host.model_dump())
    db.add(db_host)
    await db.commit()
    await db.refresh(db_host)
    return db_host


@router.put("/hosts/{host_id}", response_model=ESXiHostResponse)
async def update_host(host_id: int, data: ESXiHostCreate, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    for key, value in data.model_dump().items():
        if key == "password" and not value:
            continue
        setattr(host, key, value)
    await db.commit()
    await db.refresh(host)
    return host


@router.delete("/hosts/{host_id}")
async def delete_host(host_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    await db.delete(host)
    await db.commit()
    return {"message": "Deleted"}


@router.get("/hosts/{host_id}/info")
async def host_info(host_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    return await vmware_service.get_esxi_info(host.host, host.port, host.username, host.password)


@router.get("/hosts/{host_id}/vms")
async def list_vms(host_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    vms = await vmware_service.get_vm_list(host.host, host.port, host.username, host.password)
    return {"host_id": host_id, "host_name": host.name, "vms": vms}


@router.get("/vms/list")
async def all_vms_flat():
    """캐시에서 모든 VM 목록 반환 (서버 등록 시 VM 선택용)"""
    cache = get_vm_cache()
    all_vms = []
    for host_id, data in cache["data"].items():
        for v in data["vms"]:
            all_vms.append({
                "vm_name": v.get("name"),
                "esxi_host_id": host_id,
                "esxi_host_name": data["host_name"],
                "power_state": v.get("power_state"),
                "ip_address": v.get("ip_address", ""),
                "guest_os": v.get("guest_os", ""),
            })
    return all_vms


@router.get("/vms/check-ip/{ip}")
async def check_vm_ip(ip: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).order_by(ESXiHost.id))
    hosts = result.scalars().all()
    matches = []
    for h in hosts:
        try:
            vms = await vmware_service.get_vm_list(h.host, h.port, h.username, h.password)
            for v in vms:
                if v.get("ip_address") == ip:
                    matches.append({
                        "vm_name": v.get("name"),
                        "esxi_host": h.name,
                        "power_state": v.get("power_state"),
                        "guest_os": v.get("guest_os", ""),
                    })
        except Exception:
            continue
    return {"found": len(matches) > 0, "matches": matches}


@router.get("/vms/all-ips")
async def all_vm_ips(db: AsyncSession = Depends(get_db)):
    """디버그용: 모든 ESXi 호스트의 VM IP 목록"""
    result = await db.execute(select(ESXiHost).order_by(ESXiHost.id))
    hosts = result.scalars().all()
    all_vms = []
    for h in hosts:
        try:
            vms = await vmware_service.get_vm_list(h.host, h.port, h.username, h.password)
            for v in vms:
                all_vms.append({
                    "esxi_host": h.name,
                    "vm_name": v.get("name"),
                    "ip_address": v.get("ip_address"),
                    "power_state": v.get("power_state"),
                })
        except Exception as e:
            all_vms.append({"esxi_host": h.name, "error": str(e)})
    return all_vms


@router.post("/hosts/{host_id}/vms/{vm_name}/power/{action}")
async def vm_power(host_id: int, vm_name: str, action: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    return await vmware_service.vm_power_action(host.host, host.port, host.username, host.password, vm_name, action)


@router.post("/hosts/{host_id}/vms/{vm_name}/console")
async def vm_console_ticket(host_id: int, vm_name: str, db: AsyncSession = Depends(get_db)):
    """VM 콘솔 접속용 WebMKS 티켓 발급"""
    result = await db.execute(select(ESXiHost).where(ESXiHost.id == host_id))
    host = result.scalar_one_or_none()
    if not host:
        raise HTTPException(status_code=404, detail="ESXi host not found")
    return await vmware_service.get_console_ticket(host.host, host.port, host.username, host.password, vm_name)
