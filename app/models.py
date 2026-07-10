from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, ForeignKey, func
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    username = Column(String, unique=True, nullable=False)
    password_hash = Column(String, nullable=False)
    display_name = Column(String, nullable=False)
    role = Column(String, default="user")  # admin, user
    is_active = Column(Boolean, default=True)
    # 사용자 설정
    theme = Column(String, default="light")  # light, dark
    terminal_theme = Column(String, default="default")  # default, white, green, amber, blue
    terminal_font = Column(String, default="default")  # default, consolas, courier, firacode, d2coding
    terminal_border = Column(String, default="default")  # default, rounded, sharp, none
    created_at = Column(DateTime, server_default=func.now())


class UserServerAccess(Base):
    __tablename__ = "user_server_access"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="CASCADE"), nullable=False)


class ServerGroup(Base):
    __tablename__ = "server_groups"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    color = Column(String, default="#6b7684")
    sort_order = Column(Integer, default=0)
    collapsed = Column(Boolean, default=False)
    created_at = Column(DateTime, server_default=func.now())


class Server(Base):
    __tablename__ = "servers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    host = Column(String, nullable=False)
    port = Column(Integer, default=22)
    username = Column(String, nullable=False)
    password = Column(String, nullable=True)
    os_type = Column(String, default="linux")
    mac_address = Column(String, nullable=True)
    description = Column(String, nullable=True)
    is_vm = Column(Boolean, default=False)
    vm_name = Column(String, nullable=True)
    esxi_host_name = Column(String, nullable=True)
    group_id = Column(Integer, ForeignKey("server_groups.id"), nullable=True)
    sort_order = Column(Integer, default=0)
    status = Column(String, default="unknown")
    status_checked_at = Column(DateTime, nullable=True)
    agent_installed = Column(Boolean, default=False)
    agent_key = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class SavedScript(Base):
    __tablename__ = "saved_scripts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    name = Column(String, nullable=False)
    command = Column(String, nullable=False)
    description = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class CommandWhitelist(Base):
    __tablename__ = "command_whitelist"

    id = Column(Integer, primary_key=True, autoincrement=True)
    command = Column(String, nullable=False)
    description = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class IpNote(Base):
    __tablename__ = "ip_notes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ip = Column(String, unique=True, nullable=False)
    description = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class NetworkSubnet(Base):
    __tablename__ = "network_subnets"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    cidr = Column(String, nullable=False)  # e.g. 172.16.250.0/24
    color = Column(String, default="#3182f6")
    scan_interval = Column(Integer, default=300)  # 초 (기본 5분)
    created_at = Column(DateTime, server_default=func.now())


class ESXiHost(Base):
    __tablename__ = "esxi_hosts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    host = Column(String, nullable=False)
    port = Column(Integer, default=443)
    username = Column(String, nullable=False)
    password = Column(String, nullable=False)
    color = Column(String, default="#3182f6")
    description = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
