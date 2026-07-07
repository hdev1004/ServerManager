import json
import asyncio
import paramiko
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
                # 리사이즈 메시지 처리: {"type":"resize","cols":120,"rows":30}
                if raw.startswith('{"type":"resize"'):
                    try:
                        msg = json.loads(raw)
                        cols = int(msg.get("cols", 80))
                        rows = int(msg.get("rows", 24))
                        channel.resize_pty(width=cols, height=rows)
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

    except Exception as e:
        await websocket.send_json({"error": str(e)})
        await websocket.close()
