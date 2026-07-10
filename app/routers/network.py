from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models import NetworkSubnet, Server, IpNote
from app.services.auth_service import get_current_user, require_admin
from app.models import User
from app.services import network_scanner

router = APIRouter(prefix="/api/network", tags=["network"])


@router.get("/subnets")
async def list_subnets(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).order_by(NetworkSubnet.id))
    subnets = result.scalars().all()
    return [
        {"id": s.id, "name": s.name, "cidr": s.cidr, "color": s.color, "scan_interval": s.scan_interval}
        for s in subnets
    ]


@router.post("/subnets")
async def create_subnet(data: dict, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    subnet = NetworkSubnet(
        name=data.get("name", ""),
        cidr=data.get("cidr", ""),
        color=data.get("color", "#3182f6"),
        scan_interval=data.get("scan_interval", 300),
    )
    if not subnet.name or not subnet.cidr:
        raise HTTPException(status_code=400, detail="이름과 CIDR은 필수입니다")
    db.add(subnet)
    await db.commit()
    await db.refresh(subnet)
    return {"id": subnet.id, "name": subnet.name}


@router.put("/subnets/{subnet_id}")
async def update_subnet(subnet_id: int, data: dict, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).where(NetworkSubnet.id == subnet_id))
    subnet = result.scalar_one_or_none()
    if not subnet:
        raise HTTPException(status_code=404, detail="Not found")
    if "name" in data:
        subnet.name = data["name"]
    if "cidr" in data:
        subnet.cidr = data["cidr"]
    if "color" in data:
        subnet.color = data["color"]
    if "scan_interval" in data:
        subnet.scan_interval = data["scan_interval"]
    await db.commit()
    return {"ok": True}


@router.delete("/subnets/{subnet_id}")
async def delete_subnet(subnet_id: int, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).where(NetworkSubnet.id == subnet_id))
    subnet = result.scalar_one_or_none()
    if not subnet:
        raise HTTPException(status_code=404, detail="Not found")
    await db.delete(subnet)
    await db.commit()
    return {"ok": True}


@router.get("/scan/all")
async def get_all_scans(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).order_by(NetworkSubnet.id))
    subnets = result.scalars().all()

    srv_result = await db.execute(select(Server))
    server_map = {}
    for s in srv_result.scalars().all():
        server_map[s.host] = {"id": s.id, "name": s.name}

    items = []
    for subnet in subnets:
        cached = network_scanner.get_scan_cache(subnet.cidr)
        items.append({
            "subnet": {"id": subnet.id, "name": subnet.name, "cidr": subnet.cidr, "color": subnet.color},
            "alive": cached["alive"] if cached else [],
            "total": cached["total"] if cached else 0,
            "alive_count": cached["alive_count"] if cached else 0,
            "dead_count": cached["dead_count"] if cached else 0,
            "updated_at": cached["updated_at"] if cached else None,
        })
    # IP 메모
    notes_result = await db.execute(select(IpNote))
    ip_notes = {n.ip: n.description for n in notes_result.scalars().all()}

    return {"subnets": items, "server_map": server_map, "ip_notes": ip_notes}


@router.put("/ip-note")
async def save_ip_note(data: dict, db: AsyncSession = Depends(get_db)):
    ip = data.get("ip", "").strip()
    desc = data.get("description", "").strip()
    if not ip:
        raise HTTPException(status_code=400, detail="IP is required")

    result = await db.execute(select(IpNote).where(IpNote.ip == ip))
    note = result.scalar_one_or_none()

    if desc:
        if note:
            note.description = desc
        else:
            db.add(IpNote(ip=ip, description=desc))
    else:
        if note:
            await db.delete(note)

    await db.commit()
    return {"ok": True}


@router.get("/scan/{subnet_id}")
async def get_scan_result(subnet_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).where(NetworkSubnet.id == subnet_id))
    subnet = result.scalar_one_or_none()
    if not subnet:
        raise HTTPException(status_code=404, detail="Not found")

    cached = network_scanner.get_scan_cache(subnet.cidr)
    if cached:
        srv_result = await db.execute(select(Server))
        server_map = {}
        for s in srv_result.scalars().all():
            server_map[s.host] = {"id": s.id, "name": s.name}

        return {
            "subnet": {"id": subnet.id, "name": subnet.name, "cidr": subnet.cidr, "color": subnet.color},
            "alive": cached["alive"],
            "total": cached["total"],
            "alive_count": cached["alive_count"],
            "dead_count": cached["dead_count"],
            "updated_at": cached["updated_at"],
            "server_map": server_map,
        }

    return {
        "subnet": {"id": subnet.id, "name": subnet.name, "cidr": subnet.cidr, "color": subnet.color},
        "alive": [],
        "total": 0,
        "alive_count": 0,
        "dead_count": 0,
        "updated_at": None,
        "server_map": {},
    }


@router.post("/scan/{subnet_id}/now")
async def scan_now(subnet_id: int, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(NetworkSubnet).where(NetworkSubnet.id == subnet_id))
    subnet = result.scalar_one_or_none()
    if not subnet:
        raise HTTPException(status_code=404, detail="Not found")

    data = await network_scanner.scan_subnet(subnet.cidr)
    return {"ok": True, "alive_count": data["alive_count"]}
