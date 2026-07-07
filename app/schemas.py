from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class ServerCreate(BaseModel):
    name: str
    host: str
    port: int = 22
    username: str
    password: Optional[str] = None
    os_type: str = "linux"
    mac_address: Optional[str] = None
    description: Optional[str] = None
    group_id: Optional[int] = None
    is_vm: bool = False
    vm_name: Optional[str] = None
    esxi_host_name: Optional[str] = None


class ServerResponse(BaseModel):
    id: int
    name: str
    host: str
    port: int
    username: str
    os_type: str
    mac_address: Optional[str]
    description: Optional[str]
    is_vm: bool = False
    vm_name: Optional[str] = None
    esxi_host_name: Optional[str] = None
    group_id: Optional[int] = None
    sort_order: int = 0
    created_at: Optional[datetime]
    status: Optional[str] = None

    class Config:
        from_attributes = True


class ServerGroupCreate(BaseModel):
    name: str
    color: str = "#6b7684"


class ServerGroupResponse(BaseModel):
    id: int
    name: str
    color: str
    sort_order: int
    collapsed: bool

    class Config:
        from_attributes = True


class SortUpdateRequest(BaseModel):
    items: list[dict]  # [{"id": 1, "sort_order": 0, "group_id": null}, ...]


class ESXiHostCreate(BaseModel):
    name: str
    host: str
    port: int = 443
    username: str
    password: Optional[str] = None
    color: str = "#3182f6"
    description: Optional[str] = None


class ESXiHostResponse(BaseModel):
    id: int
    name: str
    host: str
    color: Optional[str] = "#3182f6"
    port: int
    username: str
    description: Optional[str]
    created_at: Optional[datetime]

    class Config:
        from_attributes = True


class CommandRequest(BaseModel):
    server_ids: list[int]
    command: str
