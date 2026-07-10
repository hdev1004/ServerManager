import json
import ssl
import asyncio
import paramiko
import websockets
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from app.database import async_session
from app.models import Server

router = APIRouter()


@router.websocket("/ws/terminal/{server_id}")
async def terminal_ws(websocket: WebSocket, server_id: int):
    await websocket.accept()

    async with async_session() as db:
        result = await db.execute(select(Server).where(Server.id == server_id))
        server = result.scalar_one_or_none()

    if not server:
        await websocket.send_json({"error": "Server not found"})
        await websocket.close()
        return

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        ssh.connect(
            server.host, port=server.port,
            username=server.username, password=server.password or "",
            timeout=10,
        )
        await _run_ssh_shell(ssh, websocket)
    except Exception as e:
        await websocket.send_json({"error": str(e)})
        await websocket.close()


@router.websocket("/ws/terminal-direct")
async def terminal_direct_ws(websocket: WebSocket):
    await websocket.accept()

    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=30)
        conn = json.loads(raw)
        host = conn.get("host", "")
        port = int(conn.get("port", 22))
        username = conn.get("username", "")
        password = conn.get("password", "")

        if not host or not username:
            await websocket.send_json({"error": "host and username required"})
            await websocket.close()
            return
    except Exception as e:
        await websocket.send_json({"error": str(e)})
        await websocket.close()
        return

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())

    try:
        ssh.connect(host, port=port, username=username, password=password, timeout=10)
        await _run_ssh_shell(ssh, websocket)
    except Exception as e:
        await websocket.send_json({"error": str(e)})
        await websocket.close()


async def _run_ssh_shell(ssh, websocket):
    """SSH 셸 공통 로직"""
    channel = ssh.invoke_shell(term="xterm-256color", width=80, height=24)
    channel.setblocking(0)

    async def read_from_ssh():
        while True:
            await asyncio.sleep(0.02)
            try:
                if channel.recv_ready():
                    data = channel.recv(8192)
                    if data:
                        await websocket.send_text(data.decode("utf-8", errors="replace"))
                if channel.exit_status_ready():
                    break
            except Exception:
                break

    reader_task = asyncio.create_task(read_from_ssh())

    try:
        while True:
            raw = await websocket.receive_text()
            if raw.startswith('{"type":"resize"'):
                try:
                    msg = json.loads(raw)
                    channel.resize_pty(width=int(msg.get("cols", 80)), height=int(msg.get("rows", 24)))
                except Exception:
                    pass
            elif raw:
                channel.send(raw)
    except WebSocketDisconnect:
        pass
    finally:
        reader_task.cancel()
        channel.close()
        ssh.close()


@router.websocket("/ws/console-proxy")
async def console_proxy_ws(websocket: WebSocket):
    """WebMKS 콘솔 프록시: 브라우저 - 서버매니저 - ESXi"""
    await websocket.accept()

    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=10)
        conn = json.loads(raw)
        target_url = conn.get("url", "")

        if not target_url:
            await websocket.send_json({"error": "url required"})
            await websocket.close()
            return

        ssl_context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ssl_context.check_hostname = False
        ssl_context.verify_mode = ssl.CERT_NONE

        async with websockets.connect(target_url, ssl=ssl_context, subprotocols=["binary"]) as esxi_ws:
            await websocket.send_json({"status": "connected"})

            async def browser_to_esxi():
                try:
                    while True:
                        data = await websocket.receive_bytes()
                        await esxi_ws.send(data)
                except Exception:
                    pass

            async def esxi_to_browser():
                try:
                    async for msg in esxi_ws:
                        if isinstance(msg, bytes):
                            await websocket.send_bytes(msg)
                        else:
                            await websocket.send_text(msg)
                except Exception:
                    pass

            await asyncio.gather(browser_to_esxi(), esxi_to_browser())

    except Exception as e:
        try:
            await websocket.send_json({"error": str(e)})
            await websocket.close()
        except Exception:
            pass
