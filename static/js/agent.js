// Agent management page
var deployingServers = {}; // { serverId: true }

function renderAgent() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header">'
        + '  <h1 class="page-title">에이전트 관리</h1>'
        + '  <p class="page-desc">서버에 모니터링 에이전트를 설치하여 실시간 데이터를 수집합니다</p>'
        + '</div>'
        + '<div class="card" style="margin-bottom:16px">'
        + '  <div style="display:flex;align-items:flex-start;gap:12px">'
        + '    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="2" style="flex-shrink:0;margin-top:2px"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
        + '    <div style="font-size:13px;color:var(--text-secondary);line-height:1.6">'
        + '      에이전트는 각 서버에서 15초마다 CPU, 메모리, 디스크 등의 정보를 수집하여 서버 매니저로 전송합니다.<br>'
        + '      에이전트가 설치된 서버는 SSH 접속 없이 즉시 모니터링 데이터를 확인할 수 있습니다.'
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '<div class="card">'
        + '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">'
        + '    <div class="card-title" style="margin-bottom:0">서버 목록</div>'
        + '    <button class="btn btn-sm btn-primary" onclick="loadAgentStatus()">새로고침</button>'
        + '  </div>'
        + '  <div id="agent-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>'
        + '</div>';

    loadAgentStatus();
}

async function loadAgentStatus() {
    try {
        var items = await api('/api/agent/status');
        var el = document.getElementById('agent-list');
        if (!el) return;

        if (items.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>등록된 서버가 없습니다</p></div>';
            return;
        }

        el.innerHTML = '<table><thead><tr>'
            + '<th>서버</th><th>호스트</th><th>에이전트 상태</th><th>마지막 수신</th><th></th>'
            + '</tr></thead><tbody>'
            + items.map(function(s) {
                var isDeploying = !!deployingServers[s.id];
                var statusBadge = '';
                if (isDeploying) {
                    statusBadge = '<span class="badge badge-blue"><div class="spinner" style="width:12px;height:12px;margin-right:4px;border-width:1.5px"></div>설치 중</span>';
                } else if (!s.agent_installed) {
                    statusBadge = '<span class="badge" style="background:#f2f3f5;color:var(--text-tertiary)">미설치</span>';
                } else if (s.agent_active) {
                    statusBadge = '<span class="badge badge-green"><span class="badge-dot"></span>활성</span>';
                } else {
                    statusBadge = '<span class="badge badge-orange"><span class="badge-dot"></span>응답 없음</span>';
                }

                var lastSeen = '-';
                if (s.last_seen) {
                    var d = new Date(s.last_seen);
                    var now = new Date();
                    var diff = Math.floor((now - d) / 1000);
                    if (diff < 60) lastSeen = diff + '초 전';
                    else if (diff < 3600) lastSeen = Math.floor(diff / 60) + '분 전';
                    else lastSeen = Math.floor(diff / 3600) + '시간 전';
                }

                var actions = '';
                if (isDeploying) {
                    actions = '<span style="font-size:12px;color:var(--text-tertiary)">설치 진행 중...</span>';
                } else if (!s.agent_installed) {
                    actions = '<button class="btn-icon btn-icon-blue" onclick="deployAgent(' + s.id + ',\'' + s.name + '\')">'
                        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7,10 12,15 17,10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>설치'
                        + '</button>';
                } else {
                    actions = '<button class="btn-icon btn-icon-gray" onclick="updateAgentConfig(' + s.id + ',\'' + s.name + '\')">'
                        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>설정'
                        + '</button>'
                        + '<button class="btn-icon btn-icon-orange" onclick="deployAgent(' + s.id + ',\'' + s.name + '\')">'
                        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23,4 23,10 17,10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>재설치'
                        + '</button>'
                        + '<button class="btn-icon btn-icon-red" onclick="removeAgent(' + s.id + ',\'' + s.name + '\')">'
                        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>제거'
                        + '</button>';
                }

                return '<tr>'
                    + '<td style="font-weight:600">' + s.name + '</td>'
                    + '<td style="color:var(--text-secondary)">' + s.host + '</td>'
                    + '<td>' + statusBadge + '</td>'
                    + '<td style="color:var(--text-tertiary);font-size:13px">' + lastSeen + '</td>'
                    + '<td><div class="row-actions">' + actions + '</div></td>'
                    + '</tr>';
            }).join('')
            + '</tbody></table>';
    } catch(e) { console.error(e); }
}

async function deployAgent(serverId, serverName) {
    var managerUrl = window.location.origin;

    var body = '<div class="form-group">'
        + '<label class="form-label">서버 매니저 주소</label>'
        + '<input class="form-input" id="agent-url" value="' + managerUrl + '">'
        + '<div style="font-size:11px;color:var(--text-tertiary);margin-top:4px">에이전트가 데이터를 전송할 주소입니다. 대상 서버에서 접근 가능한 IP로 변경하세요.</div>'
        + '</div>'
        + '<div style="margin-top:12px;padding:10px 14px;background:var(--bg);border-radius:8px;font-size:12px;color:var(--text-secondary);line-height:1.6">'
        + '<div style="font-weight:600;margin-bottom:4px">설치 경로</div>'
        + '스크립트: <code>/opt/server-manager-agent/agent.sh</code><br>'
        + '설정 파일: <code>/opt/server-manager-agent/agent.conf</code><br>'
        + '서비스: <code>/etc/systemd/system/sm-agent.service</code><br>'
        + '<div style="margin-top:4px;color:var(--text-tertiary)">systemd 서비스로 등록되어 서버 재부팅 시 자동 시작됩니다.</div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="confirmDeployAgent(' + serverId + ')">설치</button>';

    showModal(serverName + ' 에이전트 설치', body, footer);
}

async function confirmDeployAgent(serverId) {
    var url = document.getElementById('agent-url').value.trim();
    if (!url) { toast('주소를 입력해주세요', 'error'); return; }

    closeModal();
    deployingServers[serverId] = true;
    loadAgentStatus();

    try {
        var response = await fetch('/api/agent/deploy/' + serverId, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ manager_url: url }),
        });
        var text = await response.text();
        console.log('[Agent Deploy] Status:', response.status, 'Body:', text);
        delete deployingServers[serverId];
        if (!response.ok) {
            toast('설치 실패 (' + response.status + '): ' + text, 'error');
            loadAgentStatus();
            return;
        }
        var res = JSON.parse(text);
        if (res.success) {
            toast('에이전트가 설치되었습니다', 'success');
        } else {
            toast('설치 실패: ' + (res.error || ''), 'error');
        }
        loadAgentStatus();
    } catch(e) {
        delete deployingServers[serverId];
        console.error('[Agent Deploy] Error:', e);
        toast('설치 오류: ' + e.message, 'error');
        loadAgentStatus();
    }
}

async function updateAgentConfig(serverId, serverName) {
    var body = '<div class="form-group">'
        + '<label class="form-label">서버 매니저 주소</label>'
        + '<input class="form-input" id="agent-config-url" value="" placeholder="불러오는 중...">'
        + '<div style="font-size:11px;color:var(--text-tertiary);margin-top:4px">설정 파일만 변경하고 에이전트를 재시작합니다. 재설치 불필요.</div>'
        + '</div>'
        + '<div style="margin-top:12px;padding:10px 14px;background:var(--bg);border-radius:8px;font-size:12px;color:var(--text-secondary);line-height:1.6">'
        + '<div style="font-weight:600;margin-bottom:4px">설치 경로</div>'
        + '스크립트: <code>/opt/server-manager-agent/agent.sh</code><br>'
        + '설정 파일: <code>/opt/server-manager-agent/agent.conf</code><br>'
        + '서비스: <code>/etc/systemd/system/sm-agent.service</code>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="confirmUpdateConfig(' + serverId + ')">변경</button>';

    showModal(serverName + ' 에이전트 설정', body, footer);

    // 현재 설정 로드
    try {
        var conf = await api('/api/agent/config/' + serverId);
        var el = document.getElementById('agent-config-url');
        if (el) el.value = conf.manager_url || window.location.origin;
    } catch(e) {
        var el = document.getElementById('agent-config-url');
        if (el) el.value = window.location.origin;
    }
}

async function confirmUpdateConfig(serverId) {
    var url = document.getElementById('agent-config-url').value.trim();
    if (!url) { toast('주소를 입력해주세요', 'error'); return; }

    closeModal();
    toast('설정 변경 중...', 'info');

    try {
        var res = await api('/api/agent/update-config/' + serverId, { method: 'POST', body: JSON.stringify({ manager_url: url }) });
        if (res.success) {
            toast('설정이 변경되었습니다', 'success');
        } else {
            toast('변경 실패: ' + (res.error || ''), 'error');
        }
    } catch(e) {}
}

async function removeAgent(serverId, serverName) {
    if (!confirm('\'' + serverName + '\' 서버에서 에이전트를 제거하시겠습니까?')) return;

    toast('에이전트 제거 중...', 'info');
    try {
        var res = await api('/api/agent/remove/' + serverId, { method: 'POST' });
        toast(res.message || '에이전트가 제거되었습니다', 'success');
        loadAgentStatus();
    } catch(e) {}
}
