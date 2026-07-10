// Global state & utilities
let currentPage = 'dashboard';
let pageVersion = 0;
var currentUser = null;
var myServerIds = null;

// 인증 체크
function checkAuth() {
    var userStr = localStorage.getItem('user');
    if (!userStr || !document.cookie.includes('token=')) {
        window.location.href = '/login';
        return false;
    }
    currentUser = JSON.parse(userStr);
    applyUserRole();
    applyTheme();
    return true;
}

function applyUserRole() {
    if (!currentUser) return;
    // admin 전용 메뉴 표시/숨김
    document.querySelectorAll('[data-admin]').forEach(function(el) {
        el.style.display = currentUser.role === 'admin' ? '' : 'none';
    });
    // 사용자 이름 표시
    var nameEl = document.getElementById('sidebar-user-name');
    if (nameEl) nameEl.textContent = currentUser.display_name;
    var roleEl = document.getElementById('sidebar-user-role');
    if (roleEl) roleEl.textContent = currentUser.role === 'admin' ? '관리자' : '사용자';
}

function applyTheme() {
    if (!currentUser) return;
    if (currentUser.theme === 'dark') {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
}

function logout() {
    fetch('/api/auth/logout', { method: 'POST' });
    localStorage.removeItem('user');
    document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    window.location.href = '/login';
}

async function loadMyServers() {
    try {
        myServerIds = await api('/api/auth/my-servers');
    } catch(e) {
        myServerIds = null;
    }
}

function canAccessServer(serverId) {
    if (!myServerIds) return true;
    if (currentUser && currentUser.role === 'admin') return true;
    return myServerIds.indexOf(serverId) !== -1;
}

function navigate(page) {
    currentPage = page;
    pageVersion++;
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.page === page);
    });
    renderPage(page);
}

function renderPage(page) {
    const content = document.getElementById('content');
    switch (page) {
        case 'dashboard': renderDashboard(); break;
        case 'servers': renderServers(); break;
        case 'terminal': renderTerminal(); break;
        case 'monitoring': renderMonitoring(); break;
        case 'commands': renderCommands(); break;
        case 'esxi': renderESXi(); break;
        case 'vms': renderVMs(); break;
        case 'agent': renderAgent(); break;
        case 'network': renderNetwork(); break;
        case 'users': renderUsers(); break;
        case 'settings': renderSettings(); break;
    }
}

async function api(url, options = {}) {
    try {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json', ...options.headers },
            ...options,
        });
        if (res.status === 401) {
            logout();
            return;
        }
        if (!res.ok) {
            const err = await res.json().catch(() => ({ detail: res.statusText }));
            throw new Error(err.detail || 'Request failed');
        }
        return await res.json();
    } catch (e) {
        toast(e.message, 'error');
        throw e;
    }
}

function toast(message, type = 'info') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    if (type === 'error') el.style.background = '#f04452';
    else if (type === 'success') el.style.background = '#00c471';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3000);
}

function formatBytes(bytes) {
    if (!bytes || isNaN(bytes)) return '0 B';
    bytes = Number(bytes);
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + sizes[i];
}

function showModal(title, bodyHtml, footerHtml) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
    overlay.innerHTML = `
        <div class="modal">
            <div class="modal-header">
                <div class="modal-title">${title}</div>
                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>
            </div>
            <div class="modal-body">${bodyHtml}</div>
            ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
        </div>
    `;
    document.body.appendChild(overlay);
    return overlay;
}

function closeModal() {
    document.querySelector('.modal-overlay')?.remove();
}

// Dashboard
async function renderDashboard() {
    const myVersion = pageVersion;
    const isStale = () => pageVersion !== myVersion;
    const content = document.getElementById('content');
    content.innerHTML = `
        <div class="page-header">
            <h1 class="page-title">대시보드</h1>
            <p class="page-desc">서버 및 가상 머신 현황을 한눈에 확인합니다</p>
        </div>
        <div class="grid grid-4" id="dash-stats">
            <div class="stat-card"><div class="stat-label">전체 서버</div><div class="stat-value" id="ds-total">-</div></div>
            <div class="stat-card"><div class="stat-label">온라인</div><div class="stat-value" id="ds-online" style="color:var(--green)">-</div></div>
            <div class="stat-card"><div class="stat-label">오프라인</div><div class="stat-value" id="ds-offline" style="color:var(--red)">-</div></div>
            <div class="stat-card"><div class="stat-label">ESXi 호스트</div><div class="stat-value" id="ds-esxi" style="color:var(--blue)">-</div></div>
        </div>
        <div class="grid grid-2" style="margin-top:8px;align-items:stretch">
            <div class="card" style="display:flex;flex-direction:column">
                <div class="card-title">서버 상태</div>
                <div id="dash-servers" style="flex:1;overflow-y:auto;max-height:500px"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>
            </div>
            <div class="card" style="display:flex;flex-direction:column">
                <div class="card-title">가상 머신 현황</div>
                <div id="dash-vms" style="flex:1;overflow-y:auto;max-height:500px"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>
            </div>
        </div>
    `;

    // Load servers
    api('/api/servers/status').then(servers => {
        if (isStale()) return;
        const online = servers.filter(s => s.status === 'online').length;
        document.getElementById('ds-total').textContent = servers.length;
        document.getElementById('ds-online').textContent = online;
        document.getElementById('ds-offline').textContent = servers.length - online;

        const el = document.getElementById('dash-servers');
        if (servers.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>등록된 서버가 없습니다</p></div>';
            return;
        }
        el.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px">'
            + servers.map(s => {
                var isOnline = s.status === 'online';
                return '<div class="dash-server-card" onclick="' + (isOnline ? "openMonitoringModal(" + s.id + ",'" + s.name + "','" + s.host + "')" : "navigate('servers')") + '">'
                    + '<div class="dash-server-header">'
                    + '  <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">'
                    + '    <span class="dash-server-dot" style="background:' + (isOnline ? 'var(--green)' : s.status === 'unknown' ? 'var(--orange)' : 'var(--red)') + '"></span>'
                    + '    <span class="dash-server-name">' + s.name + '</span>'
                    + (s.is_vm ? '<span class="badge badge-blue" style="font-size:9px;padding:0 5px">VM</span>' : '')
                    + '    <span class="dash-server-host">' + s.host + '</span>'
                    + '  </div>'
                    + (isOnline ? '<div class="dash-server-actions">'
                        + '<button class="btn-icon btn-icon-blue" onclick="event.stopPropagation();openTerminalModal(' + s.id + ',\'' + s.name + '\',\'' + s.host + '\')" style="padding:3px 6px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></button>'
                        + '</div>' : '')
                    + '</div>'
                    + (isOnline ? '<div class="dash-server-metrics" id="dash-metrics-' + s.id + '"><div style="color:var(--text-tertiary);font-size:11px">수집 중...</div></div>' : '')
                    + '</div>';
            }).join('')
            + '</div>';

        // 배치로 모든 서버 모니터링 데이터 한번에 로드
        api('/api/servers/quick-stats/all').then(statsMap => {
            if (isStale()) return;

            function miniBar(label, val, color) {
                return '<div class="dash-metric">'
                    + '<div class="dash-metric-top"><span>' + label + '</span><span style="font-weight:700">' + val + '%</span></div>'
                    + '<div class="progress-bar" style="height:4px;margin-top:3px"><div class="progress-fill ' + color + '" style="width:' + val + '%"></div></div>'
                    + '</div>';
            }

            for (var id in statsMap) {
                var el = document.getElementById('dash-metrics-' + id);
                if (!el) continue;
                var d = statsMap[id];
                if (d.cpu === null) {
                    el.innerHTML = '<div style="color:var(--text-tertiary);font-size:11px">에이전트 미설치</div>';
                    continue;
                }
                var cpu = parseFloat(d.cpu) || 0;
                var mem = parseFloat(d.mem) || 0;
                var disk = parseFloat(d.disk) || 0;
                el.innerHTML = ''
                    + miniBar('CPU', cpu.toFixed(0), cpu > 80 ? 'red' : cpu > 50 ? 'orange' : 'blue')
                    + miniBar('MEM', mem.toFixed(0), mem > 80 ? 'red' : mem > 50 ? 'orange' : 'green')
                    + miniBar('DISK', disk.toFixed(0), disk > 80 ? 'red' : disk > 50 ? 'orange' : 'blue');
            }
        }).catch(() => {});
    }).catch(() => {
        if (isStale()) return;
        document.getElementById('dash-servers').innerHTML = '<div class="empty-state"><p>서버 정보를 불러올 수 없습니다</p></div>';
    });

    // Load ESXi hosts count
    api('/api/esxi/hosts').then(hosts => {
        if (isStale()) return;
        document.getElementById('ds-esxi').textContent = hosts.length;
    }).catch(() => {});

    // Load VMs from cache
    api('/api/esxi/vms/cached').then(result => {
        if (isStale()) return;
        const el = document.getElementById('dash-vms');
        const allVms = result.vms || [];

        if (allVms.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>' + (result.updated_at ? '가상 머신이 없습니다' : '데이터 수집 중... 잠시 후 새로고침 해주세요') + '</p></div>';
            return;
        }

        const poweredOn = allVms.filter(v => v.power_state === 'poweredOn').length;
        el.innerHTML = `
            <div style="margin-bottom:12px;color:var(--text-secondary);font-size:13px">
                전체 ${allVms.length}대 중 <strong style="color:var(--green)">${poweredOn}대</strong> 가동 중
            </div>
            <div>
            <table><thead><tr><th>이름</th><th>상태</th><th>호스트</th></tr></thead><tbody>
            ${allVms.map(v => `<tr>
                <td style="font-weight:600">${v.name}</td>
                <td><span class="badge ${v.power_state === 'poweredOn' ? 'badge-green' : 'badge-red'}"><span class="badge-dot"></span>${v.power_state === 'poweredOn' ? '실행 중' : '꺼짐'}</span></td>
                <td style="color:var(--text-secondary)"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${v.esxi_color || '#3182f6'};margin-right:6px;vertical-align:middle"></span>${v.esxi_host || v.esxi || ''}</td>
            </tr>`).join('')}
        </tbody></table></div>`;
    }).catch(() => {
        if (isStale()) return;
        document.getElementById('dash-vms').innerHTML = '<div class="empty-state"><p>VM 정보를 불러올 수 없습니다</p></div>';
    });
}

// Init
document.addEventListener('DOMContentLoaded', () => {
    if (!checkAuth()) return;
    loadMyServers();
    renderDashboard();
});
