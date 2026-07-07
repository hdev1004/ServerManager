// Command center page
var whitelistCache = [];

function renderCommands() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">'
        + '  <div>'
        + '    <h1 class="page-title">명령어 실행</h1>'
        + '    <p class="page-desc">여러 서버에 동시에 명령어를 전송합니다</p>'
        + '  </div>'
        + (currentUser && currentUser.role === 'admin' ? '  <button class="btn btn-secondary" onclick="showWhitelistModal()">허용 명령어 관리</button>' : '')
        + '</div>'
        + '<div class="card">'
        + '  <div class="card-title">서버 선택</div>'
        + '  <div id="cmd-servers"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>'
        + '</div>'
        + '<div class="card">'
        + '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">'
        + '    <div class="card-title" style="margin-bottom:0">명령어 입력</div>'
        + '    <div class="btn-group">'
        + '      <button class="btn btn-sm btn-secondary" onclick="showSaveScriptForm()">저장</button>'
        + '      <button class="btn btn-sm btn-secondary" onclick="showLoadScriptModal()">불러오기</button>'
        + '    </div>'
        + '  </div>'
        + '  <textarea class="form-input" id="cmd-input" rows="5" placeholder="명령어를 입력하세요 (여러 줄 가능)&#10;&#10;예:&#10;echo \'=== 디스크 ==='
        + '\'&#10;df -h&#10;echo \'=== 메모리 ===\'&#10;free -h" style="font-family:Pretendard,-apple-system,sans-serif;font-size:13px;resize:vertical;line-height:1.6" oninput="checkWhitelistLive()"></textarea>'
        + '  <div id="cmd-whitelist-warn" style="margin-top:4px"></div>'
        + '  <div id="cmd-whitelist-tags" style="margin-top:8px"></div>'
        + '  <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center">'
        + '    <div style="display:flex;gap:6px;flex-wrap:wrap" id="cmd-quick-btns"></div>'
        + '    <button class="btn btn-primary" onclick="executeCommand()" style="white-space:nowrap">실행</button>'
        + '  </div>'
        + '</div>'
        + '<div id="cmd-results"></div>';

    loadWhitelistTags();
    loadCommandServers();
}

async function loadCommandServers() {
    try {
        var results = await Promise.all([
            api('/api/servers/status'),
            api('/api/servers/groups'),
        ]);
        var servers = results[0];
        var groups = results[1];
        var el = document.getElementById('cmd-servers');

        if (servers.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>등록된 서버가 없습니다</p></div>';
            return;
        }

        var grouped = {};
        groups.forEach(function(g) { grouped[g.id] = { group: g, servers: [] }; });
        var ungrouped = [];
        servers.forEach(function(s) {
            if (s.group_id && grouped[s.group_id]) {
                grouped[s.group_id].servers.push(s);
            } else {
                ungrouped.push(s);
            }
        });

        function renderServerCard(s) {
            var isOnline = s.status === 'online';
            return '<div class="cmd-chip' + (isOnline ? '' : ' disabled') + '" data-server-id="' + s.id + '" '
                + (isOnline ? 'onclick="toggleServerChip(this)"' : '')
                + '>'
                + '<div class="cmd-chip-dot" style="background:' + (isOnline ? 'var(--green)' : 'var(--red)') + '"></div>'
                + '<div class="cmd-chip-info">'
                + '  <div class="cmd-chip-name">' + s.name
                +      (s.is_vm ? ' <span class="badge badge-blue" style="font-size:9px;padding:0 5px">VM</span>' : '')
                + '  </div>'
                + '  <div class="cmd-chip-host">' + s.host + '</div>'
                + '</div>'
                + '</div>';
        }

        var html = '<div style="margin-bottom:10px;display:flex;gap:6px">'
            + '<button class="btn btn-sm btn-secondary" onclick="toggleAllServerChips(true)">전체 선택</button>'
            + '<button class="btn btn-sm btn-secondary" onclick="toggleAllServerChips(false)">전체 해제</button>'
            + '</div>';

        groups.forEach(function(g) {
            var srvs = grouped[g.id].servers;
            if (srvs.length === 0) return;
            html += '<div style="margin-bottom:14px">'
                + '<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">'
                + '<span style="width:8px;height:8px;border-radius:50%;background:' + g.color + '"></span>'
                + '<span style="font-size:12px;font-weight:700;color:var(--text-secondary)">' + g.name + '</span>'
                + '<span style="font-size:11px;color:var(--text-tertiary)">(' + srvs.length + ')</span>'
                + '<button class="btn-icon btn-icon-gray" style="padding:2px 6px;font-size:11px;margin-left:4px" onclick="toggleGroupChips(' + g.id + ')">전체</button>'
                + '</div>'
                + '<div class="term-server-grid" data-cmd-group="' + g.id + '">'
                + srvs.map(renderServerCard).join('')
                + '</div></div>';
        });

        if (ungrouped.length > 0) {
            html += '<div style="margin-bottom:14px">'
                + '<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">'
                + '<span style="width:8px;height:8px;border-radius:50%;background:var(--text-tertiary)"></span>'
                + '<span style="font-size:12px;font-weight:700;color:var(--text-secondary)">미분류</span>'
                + '<span style="font-size:11px;color:var(--text-tertiary)">(' + ungrouped.length + ')</span>'
                + '</div>'
                + '<div class="term-server-grid">'
                + ungrouped.map(renderServerCard).join('')
                + '</div></div>';
        }

        el.innerHTML = html;
    } catch(e) {}
}

function toggleServerChip(el) {
    el.classList.toggle('selected');
}

function toggleAllServerChips(select) {
    document.querySelectorAll('.cmd-chip').forEach(function(el) {
        if (select) el.classList.add('selected');
        else el.classList.remove('selected');
    });
}

function toggleGroupChips(groupId) {
    var container = document.querySelector('[data-cmd-group="' + groupId + '"]');
    if (!container) return;
    var chips = container.querySelectorAll('.cmd-chip');
    var allSelected = Array.from(chips).every(function(el) { return el.classList.contains('selected'); });
    chips.forEach(function(el) {
        if (allSelected) el.classList.remove('selected');
        else el.classList.add('selected');
    });
}

function insertCmd(cmd) {
    var el = document.getElementById('cmd-input');
    if (!el) return;
    if (el.value && !el.value.endsWith('\n')) el.value += '\n';
    el.value += cmd;
    el.focus();
}

async function executeCommand() {
    var command = document.getElementById('cmd-input').value.trim();
    if (!command) {
        toast('명령어를 입력해주세요', 'error');
        return;
    }

    var selectedChips = document.querySelectorAll('.cmd-chip.selected');
    var serverIds = Array.from(selectedChips).map(function(el) { return parseInt(el.dataset.serverId); });
    if (serverIds.length === 0) {
        toast('서버를 선택해주세요', 'error');
        return;
    }

    // 선택된 서버 정보 수집
    var serverInfos = Array.from(selectedChips).map(function(el) {
        var nameEl = el.querySelector('.cmd-chip-name');
        var hostEl = el.querySelector('.cmd-chip-host');
        return {
            id: parseInt(el.dataset.serverId),
            name: nameEl ? nameEl.textContent.trim() : 'Server ' + el.dataset.serverId,
            host: hostEl ? hostEl.textContent.trim() : '',
        };
    });

    var resultsEl = document.getElementById('cmd-results');

    // 실행 전: 각 서버별 대기 카드 렌더
    resultsEl.innerHTML = '<div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">'
        + serverInfos.map(function(s) {
            return '<div class="cmd-result-card" id="cmd-result-' + s.id + '">'
                + '<div class="cmd-result-header">'
                + '  <div class="cmd-result-server">'
                + '    <div class="cmd-result-icon pending"><div class="spinner" style="width:14px;height:14px;border-width:2px;margin:0"></div></div>'
                + '    <div>'
                + '      <div class="cmd-result-name">' + s.name + '</div>'
                + '      <div class="cmd-result-host">' + s.host + '</div>'
                + '    </div>'
                + '  </div>'
                + '  <span class="badge badge-orange" style="font-size:11px"><span class="badge-dot"></span>실행 중</span>'
                + '</div>'
                + '</div>';
        }).join('')
        + '</div>';

    // 각 서버별로 개별 실행 (병렬)
    var promises = serverInfos.map(function(s) {
        return api('/api/servers/command', {
            method: 'POST',
            body: JSON.stringify({ server_ids: [s.id], command: command }),
        }).then(function(results) {
            var r = results[0];
            var card = document.getElementById('cmd-result-' + s.id);
            if (!card) return;

            var iconClass = r.success ? 'success' : 'error';
            var iconSvg = r.success
                ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20,6 9,17 4,12"/></svg>'
                : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

            card.innerHTML = '<div class="cmd-result-header">'
                + '  <div class="cmd-result-server">'
                + '    <div class="cmd-result-icon ' + iconClass + '">' + iconSvg + '</div>'
                + '    <div>'
                + '      <div class="cmd-result-name">' + r.server_name + '</div>'
                + '      <div class="cmd-result-host">' + r.host + '</div>'
                + '    </div>'
                + '  </div>'
                + '  <span class="badge ' + (r.success ? 'badge-green' : 'badge-red') + '" style="font-size:11px">'
                + (r.success ? '성공' : '실패') + ' (exit: ' + r.exit_code + ')</span>'
                + '</div>'
                + (r.output ? '<div class="cmd-result-output">' + escapeHtml(r.output) + '</div>' : '')
                + (r.error ? '<div class="cmd-result-output error">' + escapeHtml(r.error) + '</div>' : '');

            card.classList.add('done');
        }).catch(function(e) {
            var card = document.getElementById('cmd-result-' + s.id);
            if (!card) return;
            card.innerHTML = '<div class="cmd-result-header">'
                + '  <div class="cmd-result-server">'
                + '    <div class="cmd-result-icon error"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></div>'
                + '    <div><div class="cmd-result-name">' + s.name + '</div><div class="cmd-result-host">' + s.host + '</div></div>'
                + '  </div>'
                + '  <span class="badge badge-red" style="font-size:11px">오류</span>'
                + '</div>';
            card.classList.add('done');
        });
    });

    await Promise.all(promises);
}

// ── 스크립트 저장/불러오기 ──

function showSaveScriptForm() {
    var command = document.getElementById('cmd-input').value.trim();
    if (!command) {
        toast('저장할 명령어를 먼저 입력해주세요', 'error');
        return;
    }

    var body = '<div class="form-group">'
        + '<label class="form-label">스크립트 이름</label>'
        + '<input class="form-input" id="script-name" placeholder="예: 서버 상태 점검">'
        + '</div>'
        + '<div class="form-group">'
        + '<label class="form-label">설명 (선택)</label>'
        + '<input class="form-input" id="script-desc" placeholder="용도 등">'
        + '</div>'
        + '<div class="form-group">'
        + '<label class="form-label">명령어 미리보기</label>'
        + '<div class="command-output" style="max-height:150px">' + escapeHtml(command) + '</div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveScript()">저장</button>';

    showModal('스크립트 저장', body, footer);
}

async function saveScript() {
    var name = document.getElementById('script-name').value.trim();
    var desc = document.getElementById('script-desc').value.trim();
    var command = document.getElementById('cmd-input').value.trim();

    if (!name) { toast('이름을 입력해주세요', 'error'); return; }

    try {
        await api('/api/servers/scripts', {
            method: 'POST',
            body: JSON.stringify({ name: name, command: command, description: desc || null }),
        });
        toast('스크립트가 저장되었습니다', 'success');
        closeModal();
    } catch(e) {}
}

async function showLoadScriptModal() {
    var body = '<div id="script-list-modal"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>';
    showModal('스크립트 불러오기', body, '');

    try {
        var scripts = await api('/api/servers/scripts/list');
        var el = document.getElementById('script-list-modal');

        if (scripts.length === 0) {
            el.innerHTML = '<div class="empty-state" style="padding:30px"><p>저장된 스크립트가 없습니다</p></div>';
            return;
        }

        el.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px">'
            + scripts.map(function(s) {
                var preview = s.command.length > 80 ? s.command.substring(0, 80) + '...' : s.command;
                return '<div class="script-item" style="padding:12px 14px;border:1px solid var(--border);border-radius:var(--radius-sm);cursor:pointer;transition:all 0.12s" onclick="loadScript(' + JSON.stringify(s.command).replace(/"/g, '&quot;') + ')" onmouseover="this.style.borderColor=\'var(--blue)\';this.style.background=\'var(--blue-light)\'" onmouseout="this.style.borderColor=\'var(--border)\';this.style.background=\'white\'">'
                    + '<div style="display:flex;justify-content:space-between;align-items:center">'
                    + '  <div style="font-weight:600;font-size:14px">' + s.name + '</div>'
                    + '  <button class="btn-icon btn-icon-red" onclick="event.stopPropagation();deleteScript(' + s.id + ')" title="삭제">'
                    + '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
                    + '  </button>'
                    + '</div>'
                    + (s.description ? '<div style="font-size:12px;color:var(--text-secondary);margin-top:2px">' + s.description + '</div>' : '')
                    + '<div style="font-size:12px;color:var(--text-tertiary);margin-top:6px;font-family:\'SF Mono\',Consolas,monospace;white-space:pre-wrap;max-height:60px;overflow:hidden">' + escapeHtml(preview) + '</div>'
                    + '</div>';
            }).join('')
            + '</div>';
    } catch(e) {}
}

function loadScript(command) {
    document.getElementById('cmd-input').value = command;
    closeModal();
    toast('스크립트를 불러왔습니다', 'success');
}

async function deleteScript(id) {
    if (!confirm('이 스크립트를 삭제하시겠습니까?')) return;
    try {
        await api('/api/servers/scripts/' + id, { method: 'DELETE' });
        toast('삭제되었습니다', 'success');
        showLoadScriptModal();
    } catch(e) {}
}

// ── 화이트리스트 ──

async function loadWhitelistTags() {
    try {
        var items = await api('/api/servers/whitelist');
        whitelistCache = items.map(function(w) { return w.command; });
        var tagsEl = document.getElementById('cmd-whitelist-tags');
        var btnsEl = document.getElementById('cmd-quick-btns');
        if (!tagsEl || !btnsEl) return;

        if (items.length === 0) {
            tagsEl.innerHTML = '<div style="font-size:12px;color:var(--text-tertiary)">허용 명령어가 없습니다. 제한 없이 모든 명령어를 실행할 수 있습니다.</div>';
            btnsEl.innerHTML = '';
            return;
        }

        tagsEl.innerHTML = '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
            + '<span style="font-size:11px;font-weight:600;color:var(--text-tertiary)">허용 명령어:</span>'
            + items.map(function(w) {
                return '<span style="background:var(--green-light);color:var(--green);padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600">' + w.command + '</span>';
            }).join('')
            + '</div>';

        btnsEl.innerHTML = items.map(function(w) {
            return '<button class="btn btn-sm btn-secondary" onclick="insertCmd(\'' + w.command.replace(/'/g, "\\'") + '\')">' + w.command + '</button>';
        }).join('');
    } catch(e) {}
}

async function showWhitelistModal() {
    var body = ''
        + '<div style="display:flex;gap:8px;margin-bottom:16px">'
        + '  <input class="form-input" id="wl-cmd" placeholder="명령어 입력 (예: df, free, docker)" style="flex:1" onkeydown="if(event.key===\'Enter\')addWhitelistItem()">'
        + '  <button class="btn btn-primary" onclick="addWhitelistItem()" style="white-space:nowrap">추가</button>'
        + '</div>'
        + '<div id="wl-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>'
        + '<div style="margin-top:16px;padding:10px 14px;background:var(--bg);border-radius:8px;font-size:12px;color:var(--text-tertiary);line-height:1.6">'
        + '  목록이 비어있으면 모든 명령어가 허용됩니다. 등록하면 등록된 명령어만 실행 가능합니다.'
        + '</div>';

    showModal('허용 명령어 관리', body, '');
    loadWhitelistModalList();
}

async function loadWhitelistModalList() {
    try {
        var items = await api('/api/servers/whitelist');
        var el = document.getElementById('wl-list');
        if (!el) return;

        if (items.length === 0) {
            el.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-tertiary)">'
                + '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.3;margin-bottom:8px"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
                + '<p style="font-size:13px">등록된 허용 명령어가 없습니다</p>'
                + '</div>';
            return;
        }

        el.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:8px">'
            + items.map(function(w) {
                return '<div class="wl-chip">'
                    + '<code>' + w.command + '</code>'
                    + '<button class="wl-chip-remove" onclick="deleteWhitelistItem(' + w.id + ')" title="삭제">&times;</button>'
                    + '</div>';
            }).join('')
            + '</div>';
    } catch(e) {}
}

async function addWhitelistItem() {
    var cmd = document.getElementById('wl-cmd').value.trim();
    if (!cmd) { toast('명령어를 입력해주세요', 'error'); return; }
    if (whitelistCache.indexOf(cmd) !== -1) { toast('이미 등록된 명령어입니다', 'error'); return; }

    try {
        await api('/api/servers/whitelist', {
            method: 'POST',
            body: JSON.stringify({ command: cmd }),
        });
        document.getElementById('wl-cmd').value = '';
        loadWhitelistModalList();
        loadWhitelistTags();
    } catch(e) {}
}

async function deleteWhitelistItem(id) {
    try {
        await api('/api/servers/whitelist/' + id, { method: 'DELETE' });
        loadWhitelistModalList();
        loadWhitelistTags();
    } catch(e) {}
}

var wlWarnTimer = null;
function checkWhitelistLive() {
    if (wlWarnTimer) clearTimeout(wlWarnTimer);
    wlWarnTimer = setTimeout(function() {
        var warnEl = document.getElementById('cmd-whitelist-warn');
        if (!warnEl) return;
        if (whitelistCache.length === 0) { warnEl.innerHTML = ''; return; }

        var text = (document.getElementById('cmd-input').value || '').trim();
        if (!text) { warnEl.innerHTML = ''; return; }

        var lines = text.split('\n').filter(function(l) { return l.trim(); });
        var blocked = [];
        lines.forEach(function(line) {
            var baseCmd = line.trim().split('|')[0].trim().split(/\s+/)[0];
            if (!baseCmd) return;
            var allowed = whitelistCache.some(function(w) {
                return baseCmd === w || baseCmd.startsWith(w + ' ') || line.trim().startsWith(w);
            });
            if (!allowed && blocked.indexOf(baseCmd) === -1) blocked.push(baseCmd);
        });

        if (blocked.length > 0) {
            warnEl.innerHTML = '<div style="display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--red-light);border-radius:6px;font-size:12px;color:var(--red)">'
                + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
                + '허용되지 않은 명령어: <strong>' + blocked.join(', ') + '</strong>'
                + '</div>';
        } else {
            warnEl.innerHTML = '';
        }
    }, 300);
}

function escapeHtml(str) {
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}
