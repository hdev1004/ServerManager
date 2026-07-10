import asyncio
import re
import logging
import ipaddress
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
import subprocess

logger = logging.getLogger(__name__)
executor = ThreadPoolExecutor(max_workers=4)

# 스캔 결과 캐시
# { subnet_cidr: { "alive": ["1.2.3.4", ...], "all": ["1.2.3.1",...,"1.2.3.254"], "updated_at": "..." } }
scan_cache = {}


def _run_nmap_scan(cidr: str) -> list:
    """nmap -sn 실행하여 alive IP 목록 반환"""
    try:
        result = subprocess.run(
            ["nmap", "-sn", cidr],
            capture_output=True, text=True, timeout=120,
        )
        output = result.stdout
        # "Nmap scan report for 172.16.250.1" 패턴 추출
        ips = re.findall(r'Nmap scan report for (?:\S+ \()?(\d+\.\d+\.\d+\.\d+)\)?', output)
        return ips
    except subprocess.TimeoutExpired:
        logger.warning("[NetworkScanner] nmap timeout for %s", cidr)
        return []
    except Exception as e:
        logger.error("[NetworkScanner] nmap error for %s: %s", cidr, e)
        return []


def _get_all_ips(cidr: str) -> list:
    """CIDR에서 모든 호스트 IP 생성 (.0, .255 제외)"""
    try:
        network = ipaddress.IPv4Network(cidr, strict=False)
        return [str(ip) for ip in network.hosts()]
    except Exception:
        return []


async def scan_subnet(cidr: str) -> dict:
    """서브넷 스캔 실행"""
    loop = asyncio.get_event_loop()
    alive = await loop.run_in_executor(executor, _run_nmap_scan, cidr)
    all_ips = _get_all_ips(cidr)

    result = {
        "alive": sorted(alive, key=lambda ip: [int(x) for x in ip.split('.')]),
        "all": all_ips,
        "total": len(all_ips),
        "alive_count": len(alive),
        "dead_count": len(all_ips) - len(alive),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    scan_cache[cidr] = result
    return result


def get_scan_cache(cidr: str = None):
    if cidr:
        return scan_cache.get(cidr)
    return scan_cache


async def scan_loop(get_subnets_fn):
    """백그라운드 스캔 루프"""
    await asyncio.sleep(10)
    logger.info("[NetworkScanner] Background scan loop started")

    while True:
        try:
            subnets = await get_subnets_fn()
            for subnet in subnets:
                cidr = subnet["cidr"]
                interval = subnet.get("scan_interval", 300)

                # 캐시가 있으면 interval 확인
                cached = scan_cache.get(cidr)
                if cached:
                    elapsed = (datetime.now(timezone.utc) - datetime.fromisoformat(cached["updated_at"])).total_seconds()
                    if elapsed < interval:
                        continue

                logger.info("[NetworkScanner] Scanning %s", cidr)
                await scan_subnet(cidr)

        except Exception as e:
            logger.error("[NetworkScanner] Loop error: %s", e)

        await asyncio.sleep(30)  # 30초마다 체크
