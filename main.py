import os
import asyncio
import logging
from contextlib import asynccontextmanager

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy import select
from app.database import init_db, async_session
from app.models import User
from app.services.auth_service import hash_password
from app.routers import servers, vmware, ws, agent, auth, network
from app.services.status_checker import status_check_loop, vm_check_loop
from app.services.network_scanner import scan_loop

logger = logging.getLogger(__name__)


async def create_default_users():
    """DB에 유저가 하나도 없을 때만 초기 계정 부트스트랩"""
    defaults = [
        ("teddy", "0000", "테디", "admin"),
        ("tester", "0000", "테스터", "user"),
    ]
    async with async_session() as db:
        existing = await db.execute(select(User))
        if existing.scalars().first():
            return
        for username, password, display_name, role in defaults:
            db.add(User(
                username=username,
                password_hash=hash_password(password),
                display_name=display_name,
                role=role,
            ))
            logger.info("Bootstrap account created (%s/%s, %s)", username, password, role)
        await db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs("data", exist_ok=True)
    await init_db()
    await create_default_users()
    server_task = asyncio.create_task(status_check_loop())
    vm_task = asyncio.create_task(vm_check_loop())

    async def get_subnets():
        from app.models import NetworkSubnet
        async with async_session() as db:
            result = await db.execute(select(NetworkSubnet))
            return [{"cidr": s.cidr, "scan_interval": s.scan_interval} for s in result.scalars().all()]

    scan_task = asyncio.create_task(scan_loop(get_subnets))
    yield
    server_task.cancel()
    vm_task.cancel()
    scan_task.cancel()


app = FastAPI(title="Server Manager", lifespan=lifespan)

# Routers
app.include_router(auth.router)
app.include_router(servers.router)
app.include_router(vmware.router)
app.include_router(ws.router)
app.include_router(agent.router)
app.include_router(network.router)

# Static files
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
async def index():
    return FileResponse("static/index.html")


@app.get("/login")
async def login_page():
    return FileResponse("static/login.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8090, reload=True, reload_excludes=["data/*", "*.db"])
