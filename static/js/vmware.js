// VMware ESXi & VM pages

function formatBootTime(isoStr) {
    if (!isoStr) return '-';
    try {
        var d = new Date(isoStr);
        var now = new Date();
        var diff = Math.floor((now - d) / 1000);
        var timeStr = d.getFullYear() + '-'
            + String(d.getMonth() + 1).padStart(2, '0') + '-'
            + String(d.getDate()).padStart(2, '0') + ' '
            + String(d.getHours()).padStart(2, '0') + ':'
            + String(d.getMinutes()).padStart(2, '0');
        var ago = '';
        if (diff < 3600) ago = Math.floor(diff / 60) + '분 전';
        else if (diff < 86400) ago = Math.floor(diff / 3600) + '시간 전';
        else ago = Math.floor(diff / 86400) + '일 전';
        return timeStr + '<br><span style="color:var(--text-tertiary)">' + ago + '</span>';
    } catch(e) { return '-'; }
}

function renderESXi() {
    const content = document.getElementById('content');
    content.innerHTML = `
        <div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
                <h1 class="page-title">ESXi 호스트</h1>
                <p class="page-desc">VMware ESXi 호스트를 관리합니다</p>
            </div>
            <button class="btn btn-primary" onclick="showESXiForm()">+ 호스트 추가</button>
        </div>
        <div id="esxi-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>
    `;
    loadESXiHosts();
}

async function loadESXiHosts() {
    try {
        const hosts = await api('/api/esxi/hosts');
        const el = document.getElementById('esxi-list');

        if (hosts.length === 0) {
            el.innerHTML = `<div class="card"><div class="empty-state">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>
                <p>등록된 ESXi 호스트가 없습니다</p>
                <button class="btn btn-primary" onclick="showESXiForm()">호스트 추가</button>
            </div></div>`;
            return;
        }

        let html = '';
        for (const h of hosts) {
            html += `
                <div class="card">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
                        <div style="display:flex;align-items:center;gap:10px">
                            <span style="width:10px;height:10px;border-radius:50%;background:${h.color || '#3182f6'};flex-shrink:0"></span>
                            <div>
                                <div style="font-size:16px;font-weight:700">${h.name}</div>
                                <div style="color:var(--text-secondary);font-size:13px">${h.host}:${h.port} ${h.description ? '· ' + h.description : ''}</div>
                            </div>
                        </div>
                        <div class="btn-group">
                            <button class="btn btn-sm btn-secondary" onclick="showESXiForm(${JSON.stringify(h).replace(/"/g,'&quot;')})">수정</button>
                            <button class="btn btn-sm btn-danger" onclick="deleteESXiHost(${h.id},'${h.name}')">삭제</button>
                        </div>
                    </div>
                    <div id="esxi-info-${h.id}"><div class="loading"><div class="spinner"></div>정보 조회 중...</div></div>
                </div>
            `;
        }
        el.innerHTML = html;

        // 각 호스트 상세정보 자동 로드
        for (const h of hosts) {
            loadESXiInfo(h.id);
        }
    } catch(e) { console.error('loadESXiHosts error:', e); }
}

async function loadESXiInfo(hostId) {
    const el = document.getElementById(`esxi-info-${hostId}`);
    el.innerHTML = '<div class="loading"><div class="spinner"></div>정보 조회 중...</div>';

    try {
        const info = await api(`/api/esxi/hosts/${hostId}/info`);
        if (info.error) {
            el.innerHTML = `<div style="color:var(--red);padding:12px">${info.error}</div>`;
            return;
        }

        const memTotal = info.memory_bytes || 0;
        const memUsed = (info.memory_usage_mb || 0) * 1024 * 1024;
        const memPercent = memTotal > 0 ? ((memUsed / memTotal) * 100).toFixed(1) : 0;

        el.innerHTML = `
            <div class="grid grid-4" style="margin-top:8px">
                <div class="stat-card">
                    <div class="stat-label">버전</div>
                    <div style="font-size:13px;font-weight:600">${info.version || 'N/A'}</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">CPU</div>
                    <div style="font-size:13px;font-weight:600">${info.cpu_cores || 0}코어 / ${info.cpu_threads || 0}스레드</div>
                    <div class="stat-sub">${info.cpu_model || ''}</div>
                    <div style="margin-top:4px;font-size:12px;color:var(--blue)">사용: ${info.cpu_usage_mhz || 0} MHz</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">메모리</div>
                    <div style="font-size:13px;font-weight:600">${formatBytes(memTotal)}</div>
                    <div class="progress-bar"><div class="progress-fill ${memPercent > 80 ? 'red' : 'blue'}" style="width:${memPercent}%"></div></div>
                    <div class="stat-sub">${memPercent}% 사용 (${info.memory_usage_mb || 0} MB)</div>
                </div>
                <div class="stat-card">
                    <div class="stat-label">하드웨어</div>
                    <div style="font-size:13px;font-weight:600">${info.vendor || ''}</div>
                    <div class="stat-sub">${info.model || ''}</div>
                </div>
            </div>
        `;
    } catch {
        el.innerHTML = '<div style="color:var(--red);padding:12px">정보를 불러올 수 없습니다</div>';
    }
}

var ESXI_COLORS = [
    { value: '#3182f6', label: '파랑' },
    { value: '#00c471', label: '초록' },
    { value: '#f59e0b', label: '주황' },
    { value: '#f04452', label: '빨강' },
    { value: '#8b5cf6', label: '보라' },
    { value: '#06b6d4', label: '하늘' },
    { value: '#6b7684', label: '회색' },
];

function showESXiForm(host) {
    host = host || null;
    var isEdit = !!host;
    var currentColor = (host && host.color) || '#3182f6';
    var colorOptions = ESXI_COLORS.map(function(c) {
        return '<label class="color-option' + (c.value === currentColor ? ' active' : '') + '">'
            + '<input type="radio" name="ef-color" value="' + c.value + '" ' + (c.value === currentColor ? 'checked' : '') + ' onchange="document.querySelectorAll(\'.color-option\').forEach(function(el){el.classList.remove(\'active\')});this.closest(\'.color-option\').classList.add(\'active\')">'
            + '<span class="color-dot" style="background:' + c.value + '"></span>'
            + '</label>';
    }).join('');

    var body = ''
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">호스트 이름</label>'
        + '    <input class="form-input" id="ef-name" placeholder="예: ESXi-01" value="' + (host ? host.name : '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">포트</label>'
        + '    <input class="form-input" id="ef-port" type="number" value="' + (host ? host.port : 443) + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">호스트 주소 (IP)</label>'
        + '  <input class="form-input" id="ef-host" placeholder="172.16.250.110" value="' + (host ? host.host : '') + '">'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">사용자명</label>'
        + '    <input class="form-input" id="ef-user" placeholder="root" value="' + (host ? host.username : '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">비밀번호' + (isEdit ? ' <span style="font-size:11px;color:var(--text-tertiary);font-weight:400">비우면 기존 유지</span>' : '') + '</label>'
        + '    <input class="form-input" id="ef-pass" type="password" placeholder="' + (isEdit ? '변경 시에만 입력' : '••••••••') + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">태그 색상</label>'
        + '  <div class="color-picker">' + colorOptions + '</div>'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">설명 (선택)</label>'
        + '  <input class="form-input" id="ef-desc" placeholder="용도 등" value="' + (host && host.description ? host.description : '') + '">'
        + '</div>';
    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveESXiHost(' + (host ? host.id : 'null') + ')">' + (isEdit ? '수정' : '추가') + '</button>';
    showModal(isEdit ? 'ESXi 호스트 수정' : 'ESXi 호스트 추가', body, footer);
}

async function saveESXiHost(id) {
    var colorEl = document.querySelector('input[name="ef-color"]:checked');
    var data = {
        name: document.getElementById('ef-name').value,
        host: document.getElementById('ef-host').value,
        port: parseInt(document.getElementById('ef-port').value) || 443,
        username: document.getElementById('ef-user').value,
        password: document.getElementById('ef-pass').value,
        color: colorEl ? colorEl.value : '#3182f6',
        description: document.getElementById('ef-desc').value || null,
    };

    if (!data.name || !data.host || !data.username || !data.password) {
        toast('이름, 호스트, 사용자명, 비밀번호는 필수입니다', 'error');
        return;
    }

    try {
        if (id) {
            await api(`/api/esxi/hosts/${id}`, { method: 'PUT', body: JSON.stringify(data) });
            toast('호스트가 수정되었습니다', 'success');
        } else {
            await api('/api/esxi/hosts', { method: 'POST', body: JSON.stringify(data) });
            toast('호스트가 추가되었습니다', 'success');
        }
        closeModal();
        loadESXiHosts();
    } catch {}
}

async function deleteESXiHost(id, name) {
    if (!confirm(`'${name}' 호스트를 삭제하시겠습니까?`)) return;
    try {
        await api(`/api/esxi/hosts/${id}`, { method: 'DELETE' });
        toast('호스트가 삭제되었습니다', 'success');
        loadESXiHosts();
    } catch {}
}

// VM page - grouped by ESXi host
var vmCollapsed = {};

function renderVMs() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">'
        + '  <div>'
        + '    <h1 class="page-title">가상 머신</h1>'
        + '    <p class="page-desc">ESXi 호스트별 가상 머신 현황</p>'
        + '  </div>'
        + '  <button class="btn btn-sm btn-secondary" onclick="loadAllVMs()">새로고침</button>'
        + '</div>'
        + '<div id="vm-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>';
    loadAllVMs();
}

async function loadAllVMs() {
    try {
        var results = await Promise.all([
            api('/api/esxi/vms/cached'),
            api('/api/esxi/hosts'),
            api('/api/servers'),
        ]);
        var allVms = results[0].vms || [];
        var hosts = results[1] || [];
        var servers = results[2] || [];
        var el = document.getElementById('vm-list');
        if (!el) return;

        // 서버 매핑
        var vmServerMap = {};
        servers.forEach(function(s) {
            if (s.is_vm && s.vm_name) vmServerMap[s.vm_name] = s;
        });

        // 호스트별 색상 매핑
        var hostColorMap = {};
        hosts.forEach(function(h) { hostColorMap[h.name] = h.color || '#3182f6'; });

        // 호스트별 그룹핑
        var grouped = {};
        allVms.forEach(function(v) {
            var hostName = v.esxi_host || 'Unknown';
            if (!grouped[hostName]) grouped[hostName] = [];
            grouped[hostName].push(v);
        });

        if (allVms.length === 0) {
            el.innerHTML = '<div class="card"><div class="empty-state"><p>' + (results[0].updated_at ? 'VM이 없습니다' : '데이터 수집 중... 잠시 후 새로고침 해주세요') + '</p></div></div>';
            return;
        }

        var html = '';
        var hostNames = Object.keys(grouped);

        hostNames.forEach(function(hostName) {
            var vms = grouped[hostName];
            var color = hostColorMap[hostName] || '#3182f6';
            var host = hosts.find(function(h) { return h.name === hostName; });
            var hostId = host ? host.id : 0;
            var isCollapsed = vmCollapsed[hostName] || false;
            var onCount = vms.filter(function(v) { return v.power_state === 'poweredOn'; }).length;

            html += '<div class="server-group" style="margin-bottom:12px">'
                + '<div class="server-group-header" onclick="toggleVmGroup(\'' + hostName.replace(/'/g, "\\'") + '\')">'
                + '  <div class="server-group-left">'
                + '    <span class="server-group-arrow' + (isCollapsed ? ' collapsed' : '') + '" id="vm-arrow-' + hostName.replace(/\s/g, '_') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6,9 12,15 18,9"/></svg></span>'
                + '    <span class="server-group-dot" style="background:' + color + '"></span>'
                + '    <span class="server-group-name">' + hostName + '</span>'
                + '    <span class="server-group-count">' + onCount + ' / ' + vms.length + '</span>'
                + '  </div>'
                + '</div>'
                + '<div class="server-group-body' + (isCollapsed ? ' collapsed' : '') + '" id="vm-body-' + hostName.replace(/\s/g, '_') + '">'
                + '<div class="table-wrap"><table>'
                + '<thead><tr><th>이름</th><th>상태</th><th>CPU</th><th>메모리</th><th>CPU 사용</th><th>메모리 사용</th><th>IP</th><th>마지막 부팅</th><th></th></tr></thead>'
                + '<tbody>';

            vms.forEach(function(v) {
                var isOn = v.power_state === 'poweredOn';
                var memPercent = v.memory_mb > 0 ? ((v.memory_usage_mb / v.memory_mb) * 100).toFixed(0) : 0;
                var linked = vmServerMap[v.name];

                var actionBtns = '';
                if (isOn && linked) {
                    actionBtns += '<button class="btn-icon btn-icon-blue" onclick="openTerminalModal(' + linked.id + ',\'' + linked.name + '\',\'' + linked.host + '\')" title="터미널"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></button>'
                        + '<button class="btn-icon btn-icon-blue" onclick="openMonitoringModal(' + linked.id + ',\'' + linked.name + '\',\'' + linked.host + '\')" title="모니터링"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/></svg></button>'
                        + '<span class="action-divider"></span>';
                } else if (isOn) {
                    actionBtns += '<button class="btn-icon btn-icon-blue" onclick="showQuickConnect(\'' + (v.ip_address || '') + '\',\'' + v.name.replace(/'/g, "\\'") + '\')" title="SSH 접속"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></button>'
                        + '<span class="action-divider"></span>';
                }
                if (isOn) {
                    actionBtns += '<button class="btn-icon btn-icon-red" onclick="vmPower(' + hostId + ',\'' + v.name + '\',\'shutdown\')" title="종료"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg></button>'
                        + '<button class="btn-icon btn-icon-orange" onclick="vmPower(' + hostId + ',\'' + v.name + '\',\'reset\')" title="리셋"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23,4 23,10 17,10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg></button>'
                        + '<button class="btn-icon btn-icon-gray" onclick="vmPower(' + hostId + ',\'' + v.name + '\',\'suspend\')" title="일시정지"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg></button>';
                } else {
                    actionBtns += '<button class="btn-icon btn-icon-green" onclick="vmPower(' + hostId + ',\'' + v.name + '\',\'poweron\')" title="시작"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5,3 19,12 5,21 5,3"/></svg></button>';
                }

                html += '<tr>'
                    + '<td style="font-weight:600">' + v.name + (linked ? ' <span class="badge badge-blue" style="font-size:10px;padding:1px 6px">연결됨</span>' : '') + '</td>'
                    + '<td><span class="badge ' + (isOn ? 'badge-green' : 'badge-red') + '"><span class="badge-dot"></span>' + (isOn ? '실행 중' : '꺼짐') + '</span></td>'
                    + '<td>' + (v.cpu || '-') + '코어</td>'
                    + '<td>' + (v.memory_mb || '-') + ' MB</td>'
                    + '<td>' + (isOn ? (v.cpu_usage_mhz || 0) + ' MHz' : '-') + '</td>'
                    + '<td>' + (isOn ? (v.memory_usage_mb || 0) + ' MB (' + memPercent + '%)' : '-') + '</td>'
                    + '<td style="color:var(--text-secondary)">' + (v.ip_address || '-') + '</td>'
                    + '<td style="color:var(--text-tertiary);font-size:12px;white-space:nowrap">' + formatBootTime(v.boot_time) + '</td>'
                    + '<td><div class="row-actions">' + actionBtns + '</div></td>'
                    + '</tr>';
            });

            html += '</tbody></table></div></div></div>';
        });

        el.innerHTML = html;
    } catch(e) {
        console.error(e);
        var el = document.getElementById('vm-list');
        if (el) el.innerHTML = '<div class="card"><div class="empty-state"><p>VM 목록을 불러올 수 없습니다</p></div></div>';
    }
}

function toggleVmGroup(hostName) {
    var key = hostName.replace(/\s/g, '_');
    var body = document.getElementById('vm-body-' + key);
    var arrow = document.getElementById('vm-arrow-' + key);

    if (!body) return;
    vmCollapsed[hostName] = !vmCollapsed[hostName];

    if (arrow) arrow.classList.toggle('collapsed');

    if (body.classList.contains('collapsed')) {
        body.classList.remove('collapsed');
        body.style.maxHeight = '0';
        body.style.opacity = '0';
        body.style.overflow = 'hidden';
        body.offsetHeight;
        body.style.transition = 'max-height 0.3s ease, opacity 0.25s ease';
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.opacity = '1';
        setTimeout(function() { body.style.transition = ''; body.style.maxHeight = ''; body.style.opacity = ''; body.style.overflow = ''; }, 300);
    } else {
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.overflow = 'hidden';
        body.offsetHeight;
        body.style.transition = 'max-height 0.3s ease, opacity 0.25s ease';
        body.style.maxHeight = '0';
        body.style.opacity = '0';
        setTimeout(function() { body.classList.add('collapsed'); body.style.transition = ''; body.style.maxHeight = ''; body.style.opacity = ''; body.style.overflow = ''; }, 300);
    }
}

async function vmPower(hostId, vmName, action) {
    var actionNames = { poweron: '시작', poweroff: '강제종료', shutdown: '종료', reset: '리셋', suspend: '일시정지', reboot: '재부팅' };
    if (!confirm('\'' + vmName + '\'을(를) ' + (actionNames[action] || action) + '하시겠습니까?')) return;

    try {
        var res = await api('/api/esxi/hosts/' + hostId + '/vms/' + encodeURIComponent(vmName) + '/power/' + action, { method: 'POST' });
        toast(res.message || '명령이 전송되었습니다', 'success');
        setTimeout(loadAllVMs, 3000);
    } catch(e) {}
}
