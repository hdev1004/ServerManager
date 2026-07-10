import ssl
import asyncio
from concurrent.futures import ThreadPoolExecutor
from pyVim.connect import SmartConnect, Disconnect
from pyVmomi import vim

executor = ThreadPoolExecutor(max_workers=5)


def _connect(host: str, port: int, username: str, password: str):
    context = ssl._create_unverified_context()
    si = SmartConnect(host=host, user=username, pwd=password, port=port, sslContext=context)
    return si


def _get_all_vms(si):
    content = si.RetrieveContent()
    container = content.viewManager.CreateContainerView(content.rootFolder, [vim.VirtualMachine], True)
    vms = container.view
    container.Destroy()
    return vms


def _get_vm_list(host: str, port: int, username: str, password: str) -> list:
    try:
        si = _connect(host, port, username, password)
        vms = _get_all_vms(si)
        result = []
        for vm in vms:
            summary = vm.summary
            config = summary.config
            runtime = summary.runtime
            guest = summary.guest

            boot_time = runtime.bootTime
            vm_info = {
                "name": config.name,
                "power_state": str(runtime.powerState),
                "cpu": config.numCpu,
                "memory_mb": config.memorySizeMB,
                "guest_os": config.guestFullName or "",
                "ip_address": guest.ipAddress or "",
                "host_name": guest.hostName or "",
                "vmtools_status": str(guest.toolsStatus) if guest.toolsStatus else "",
                "uuid": config.uuid or "",
                "boot_time": boot_time.isoformat() if boot_time else None,
            }

            # 추가 성능 정보
            if runtime.powerState == vim.VirtualMachinePowerState.poweredOn:
                quick_stats = summary.quickStats
                vm_info["cpu_usage_mhz"] = quick_stats.overallCpuUsage or 0
                vm_info["memory_usage_mb"] = quick_stats.guestMemoryUsage or 0
                vm_info["host_memory_usage_mb"] = quick_stats.hostMemoryUsage or 0
            else:
                vm_info["cpu_usage_mhz"] = 0
                vm_info["memory_usage_mb"] = 0
                vm_info["host_memory_usage_mb"] = 0

            result.append(vm_info)
        Disconnect(si)
        return result
    except Exception as e:
        return [{"error": str(e)}]


def _vm_power_action(host: str, port: int, username: str, password: str, vm_name: str, action: str) -> dict:
    try:
        si = _connect(host, port, username, password)
        vms = _get_all_vms(si)
        target = None
        for vm in vms:
            if vm.summary.config.name == vm_name:
                target = vm
                break
        if not target:
            Disconnect(si)
            return {"success": False, "error": f"VM '{vm_name}' not found"}

        task = None
        if action == "poweron":
            task = target.PowerOnVM_Task()
        elif action == "poweroff":
            task = target.PowerOffVM_Task()
        elif action == "reset":
            task = target.ResetVM_Task()
        elif action == "suspend":
            task = target.SuspendVM_Task()
        elif action == "shutdown":
            target.ShutdownGuest()
            Disconnect(si)
            return {"success": True, "message": f"Shutdown guest command sent to '{vm_name}'"}
        elif action == "reboot":
            target.RebootGuest()
            Disconnect(si)
            return {"success": True, "message": f"Reboot guest command sent to '{vm_name}'"}
        else:
            Disconnect(si)
            return {"success": False, "error": f"Unknown action: {action}"}

        if task:
            while task.info.state not in [vim.TaskInfo.State.success, vim.TaskInfo.State.error]:
                pass
            if task.info.state == vim.TaskInfo.State.error:
                Disconnect(si)
                return {"success": False, "error": str(task.info.error)}

        Disconnect(si)
        return {"success": True, "message": f"'{action}' executed on '{vm_name}'"}
    except Exception as e:
        return {"success": False, "error": str(e)}


def _get_esxi_info(host: str, port: int, username: str, password: str) -> dict:
    try:
        si = _connect(host, port, username, password)
        content = si.RetrieveContent()
        host_view = content.viewManager.CreateContainerView(content.rootFolder, [vim.HostSystem], True)
        hosts = host_view.view
        host_view.Destroy()

        info = {}
        if hosts:
            h = hosts[0]
            hw = h.summary.hardware
            stats = h.summary.quickStats
            info = {
                "name": h.name,
                "model": hw.model,
                "vendor": hw.vendor,
                "cpu_model": hw.cpuModel,
                "cpu_cores": hw.numCpuCores,
                "cpu_threads": hw.numCpuThreads,
                "memory_bytes": hw.memorySize,
                "cpu_usage_mhz": stats.overallCpuUsage or 0,
                "memory_usage_mb": stats.overallMemoryUsage or 0,
                "uptime": stats.uptime or 0,
                "version": si.content.about.fullName,
            }
        Disconnect(si)
        return info
    except Exception as e:
        return {"error": str(e)}


async def get_vm_list(host: str, port: int, username: str, password: str) -> list:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _get_vm_list, host, port, username, password)


async def vm_power_action(host: str, port: int, username: str, password: str, vm_name: str, action: str) -> dict:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _vm_power_action, host, port, username, password, vm_name, action)


async def get_esxi_info(host: str, port: int, username: str, password: str) -> dict:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _get_esxi_info, host, port, username, password)


def _get_console_ticket(host: str, port: int, username: str, password: str, vm_name: str) -> dict:
    """VM 콘솔 접속용 WebMKS 티켓 발급"""
    try:
        si = _connect(host, port, username, password)
        vms = _get_all_vms(si)
        target = None
        for vm in vms:
            if vm.summary.config.name == vm_name:
                target = vm
                break
        if not target:
            Disconnect(si)
            return {"success": False, "error": f"VM '{vm_name}' not found"}

        if target.summary.runtime.powerState != vim.VirtualMachinePowerState.poweredOn:
            Disconnect(si)
            return {"success": False, "error": "VM이 꺼져 있습니다"}

        ticket = target.AcquireTicket("webmks")
        result = {
            "success": True,
            "host": ticket.host or host,
            "port": ticket.port or 443,
            "ticket": ticket.ticket,
            "ssl_thumbprint": ticket.sslThumbprint or "",
            "url": f"wss://{ticket.host or host}:{ticket.port or 443}/ticket/{ticket.ticket}",
        }
        Disconnect(si)
        return result
    except Exception as e:
        return {"success": False, "error": str(e)}


async def get_console_ticket(host: str, port: int, username: str, password: str, vm_name: str) -> dict:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(executor, _get_console_ticket, host, port, username, password, vm_name)
