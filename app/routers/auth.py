from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models import User, UserServerAccess, Server
from app.services.auth_service import (
    hash_password, verify_password, create_access_token,
    get_current_user, require_admin,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
async def login(data: dict, db: AsyncSession = Depends(get_db)):
    username = data.get("username", "")
    password = data.get("password", "")

    result = await db.execute(select(User).where(User.username == username))
    user = result.scalar_one_or_none()

    if not user or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="아이디 또는 비밀번호가 올바르지 않습니다")

    if not user.is_active:
        raise HTTPException(status_code=401, detail="비활성화된 계정입니다")

    token = create_access_token(user.id, user.username, user.role)

    response = JSONResponse({
        "token": token,
        "user": {
            "id": user.id,
            "username": user.username,
            "display_name": user.display_name,
            "role": user.role,
            "theme": user.theme,
            "terminal_theme": user.terminal_theme,
            "terminal_font": user.terminal_font or "default",
            "terminal_border": user.terminal_border or "default",
        }
    })
    response.set_cookie("token", token, httponly=False, samesite="lax", max_age=86400)
    return response


@router.post("/logout")
async def logout():
    response = JSONResponse({"ok": True})
    response.delete_cookie("token")
    return response


@router.get("/me")
async def get_me(user: User = Depends(get_current_user)):
    # 현재 로그인한 사용자 정보
    return {
        "id": user.id,
        "username": user.username,
        "display_name": user.display_name,
        "role": user.role,
        "theme": user.theme,
        "terminal_theme": user.terminal_theme,
        "terminal_font": user.terminal_font or "default",
        "terminal_border": user.terminal_border or "default",
    }


@router.put("/me/settings")
async def update_my_settings(data: dict, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    if "theme" in data:
        user.theme = data["theme"]
    if "terminal_theme" in data:
        user.terminal_theme = data["terminal_theme"]
    if "terminal_font" in data:
        user.terminal_font = data["terminal_font"]
    if "terminal_border" in data:
        user.terminal_border = data["terminal_border"]
    if "display_name" in data and data["display_name"]:
        user.display_name = data["display_name"]
    if "password" in data and data["password"]:
        user.password_hash = hash_password(data["password"])
    await db.commit()
    return {"ok": True}


# ── Admin: 사용자 관리 ──

@router.get("/users")
async def list_users(admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).order_by(User.id))
    users = result.scalars().all()
    items = []
    for u in users:
        # 접근 가능 서버 목록
        access_result = await db.execute(select(UserServerAccess).where(UserServerAccess.user_id == u.id))
        server_ids = [a.server_id for a in access_result.scalars().all()]
        items.append({
            "id": u.id,
            "username": u.username,
            "display_name": u.display_name,
            "role": u.role,
            "is_active": u.is_active,
            "theme": u.theme,
            "terminal_theme": u.terminal_theme,
            "server_ids": server_ids,
            "created_at": u.created_at.isoformat() if u.created_at else None,
        })
    return items


@router.post("/users")
async def create_user(data: dict, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    username = data.get("username", "").strip()
    password = data.get("password", "")
    display_name = data.get("display_name", "").strip() or username
    role = data.get("role", "user")

    if not username or not password:
        raise HTTPException(status_code=400, detail="아이디와 비밀번호는 필수입니다")

    existing = await db.execute(select(User).where(User.username == username))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="이미 존재하는 아이디입니다")

    user = User(
        username=username,
        password_hash=hash_password(password),
        display_name=display_name,
        role=role,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    # 서버 접근 권한 설정
    server_ids = data.get("server_ids", [])
    for sid in server_ids:
        db.add(UserServerAccess(user_id=user.id, server_id=sid))
    if server_ids:
        await db.commit()

    return {"id": user.id, "username": user.username}


@router.put("/users/{user_id}")
async def update_user(user_id: int, data: dict, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if "display_name" in data:
        user.display_name = data["display_name"]
    if "role" in data:
        user.role = data["role"]
    if "is_active" in data:
        user.is_active = data["is_active"]
    if "password" in data and data["password"]:
        user.password_hash = hash_password(data["password"])

    # 서버 접근 권한 업데이트
    if "server_ids" in data:
        # 기존 삭제
        old = await db.execute(select(UserServerAccess).where(UserServerAccess.user_id == user_id))
        for a in old.scalars().all():
            await db.delete(a)
        # 새로 추가
        for sid in data["server_ids"]:
            db.add(UserServerAccess(user_id=user_id, server_id=sid))

    await db.commit()
    return {"ok": True}


@router.delete("/users/{user_id}")
async def delete_user(user_id: int, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "admin":
        # 마지막 admin 삭제 방지
        admin_count = await db.execute(select(User).where(User.role == "admin"))
        if len(admin_count.scalars().all()) <= 1:
            raise HTTPException(status_code=400, detail="마지막 관리자는 삭제할 수 없습니다")
    await db.delete(user)
    await db.commit()
    return {"ok": True}


# ── 사용자의 접근 가능 서버 목록 ──

@router.get("/my-servers")
async def my_servers(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    if user.role == "admin":
        # 관리자는 전체
        result = await db.execute(select(Server).order_by(Server.sort_order, Server.id))
        return [s.id for s in result.scalars().all()]
    else:
        result = await db.execute(select(UserServerAccess).where(UserServerAccess.user_id == user.id))
        return [a.server_id for a in result.scalars().all()]
