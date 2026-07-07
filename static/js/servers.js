// Server management with groups & drag-and-drop
var serverCache = [];
var groupCache = [];

var GROUP_COLORS = [
    { value: '#3182f6', label: '파랑' },
    { value: '#00c471', label: '초록' },
    { value: '#f59e0b', label: '주황' },
    { value: '#f04452', label: '빨강' },
    { value: '#8b5cf6', label: '보라' },
    { value: '#06b6d4', label: '하늘' },
    { value: '#6b7684', label: '회색' },
];

function renderServers() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">'
        + '  <div>'
        + '    <h1 class="page-title">서버 목록</h1>'
        + '    <p class="page-desc">드래그하여 순서를 변경하거나 그룹으로 분류할 수 있습니다</p>'
        + '  </div>'
        + '  <div class="btn-group">'
        + '    <button class="btn btn-secondary" onclick="showGroupForm()">+ 그룹 추가</button>'
        + '    <button class="btn btn-primary" onclick="showServerForm()">+ 서버 추가</button>'
        + '  </div>'
        + '</div>'
        + '<div id="server-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>';
    loadServers();
}

async function loadServers() {
    try {
        var results = await Promise.all([
            api('/api/servers/status'),
            api('/api/servers/groups'),
        ]);
        serverCache = results[0];
        groupCache = results[1];
        renderServerList();
    } catch(e) { console.error(e); }
}

function renderServerList() {
    var el = document.getElementById('server-list');
    if (!el) return;

    // 그룹별로 서버 분류
    var ungrouped = serverCache.filter(function(s) { return !s.group_id; });
    var grouped = {};
    groupCache.forEach(function(g) { grouped[g.id] = []; });
    serverCache.forEach(function(s) {
        if (s.group_id && grouped[s.group_id]) {
            grouped[s.group_id].push(s);
        }
    });

    var html = '<div id="group-sortable">';

    // 그룹들
    groupCache.forEach(function(g) {
        var servers = grouped[g.id] || [];
        html += '<div class="server-group" data-group-id="' + g.id + '">'
            + '<div class="server-group-header" onclick="toggleGroup(' + g.id + ')">'
            + '  <div class="server-group-left">'
            + '    <span class="group-drag-handle" onclick="event.stopPropagation()" style="cursor:grab;padding:2px 4px;margin-right:2px;display:flex;align-items:center">'
            + '      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity="0.25"><circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/></svg>'
            + '    </span>'
            + '    <span class="server-group-arrow ' + (g.collapsed ? 'collapsed' : '') + '" id="group-arrow-' + g.id + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="6,9 12,15 18,9"/></svg></span>'
            + '    <span class="server-group-dot" style="background:' + g.color + '"></span>'
            + '    <span class="server-group-name">' + g.name + '</span>'
            + '    <span class="server-group-count">' + servers.length + '</span>'
            + '  </div>'
            + '  <div class="server-group-actions" onclick="event.stopPropagation()">'
            + '    <button class="btn-icon btn-icon-gray" onclick="showGroupForm(' + JSON.stringify(g).replace(/"/g, '&quot;') + ')" title="그룹 수정">'
            + '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'
            + '    </button>'
            + '    <button class="btn-icon btn-icon-red" onclick="deleteGroup(' + g.id + ',\'' + g.name + '\')" title="그룹 삭제">'
            + '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
            + '    </button>'
            + '  </div>'
            + '</div>'
            + '<div class="server-group-body' + (g.collapsed ? ' collapsed' : '') + '" id="group-body-' + g.id + '" data-group-id="' + g.id + '">';
        servers.forEach(function(s) { html += renderServerCard(s); });
        html += '</div></div>';
    });

    html += '</div>'; // close group-sortable

    // 미분류 서버 (드래그 대상 아님)
    html += '<div class="server-group">'
        + '<div class="server-group-header ungrouped">'
        + '  <div class="server-group-left">'
        + '    <span class="server-group-dot" style="background:var(--text-tertiary)"></span>'
        + '    <span class="server-group-name">미분류</span>'
        + '    <span class="server-group-count">' + ungrouped.length + '</span>'
        + '  </div>'
        + '</div>'
        + '<div class="server-group-body" id="group-body-ungrouped" data-group-id="">';
    ungrouped.forEach(function(s) { html += renderServerCard(s); });
    html += '</div></div>';

    el.innerHTML = html;

    // SortableJS 초기화
    initSortable();
}

function renderServerCard(s) {
    return '<div class="server-card" data-id="' + s.id + '" ondblclick="if(\'' + s.status + '\'===\'online\')openTerminalModal(' + s.id + ',\'' + s.name + '\',\'' + s.host + '\')"' + (s.status === 'online' ? ' style="cursor:pointer"' : '') + '>'
        + '<div class="server-card-drag">'
        + '  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity="0.3"><circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/></svg>'
        + '</div>'
        + '<div class="server-card-info">'
        + '  <div class="server-card-name">'
        +      s.name
        +      (s.is_vm ? ' <span class="badge badge-blue" style="font-size:10px;padding:1px 7px">VM</span>' : '')
        + '  </div>'
        + '  <div class="server-card-meta">'
        +      s.host
        +      (s.is_vm && s.vm_name ? ' · ' + s.vm_name : '')
        +      (s.description ? ' · ' + s.description : '')
        + '  </div>'
        + '</div>'
        + '<div class="server-card-type">'
        +   (s.is_vm
            ? '<span style="font-size:12px;color:var(--text-tertiary)">' + (s.esxi_host_name || '') + '</span>'
            : '<span style="font-size:12px;color:var(--text-tertiary)">' + s.os_type + '</span>')
        + '</div>'
        + '<div class="server-card-status">'
        + '  <span class="badge ' + (s.status === 'online' ? 'badge-green' : s.status === 'unknown' ? 'badge-orange' : 'badge-red') + '"><span class="badge-dot"></span>' + (s.status === 'online' ? '온라인' : s.status === 'unknown' ? '확인 중' : '오프라인') + '</span>'
        + '</div>'
        + '<div class="server-card-actions">'
        +   (s.status === 'online'
            ? '<button class="btn-icon btn-icon-blue" onclick="openTerminalModal(' + s.id + ',\'' + s.name + '\',\'' + s.host + '\')" title="터미널"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></button>'
              + '<button class="btn-icon btn-icon-blue" onclick="openMonitoringModal(' + s.id + ',\'' + s.name + '\',\'' + s.host + '\')" title="모니터링"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/></svg></button>'
              + '<span class="action-divider"></span>'
              + '<button class="btn-icon btn-icon-orange" onclick="confirmPower(' + s.id + ',\'' + s.name + '\',\'reboot\')" title="재시작"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23,4 23,10 17,10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg></button>'
              + '<button class="btn-icon btn-icon-red" onclick="confirmPower(' + s.id + ',\'' + s.name + '\',\'shutdown\')" title="종료"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg></button>'
            : '')
        +   (s.status === 'offline' && s.mac_address
            ? '<button class="btn-icon btn-icon-green" onclick="serverPower(' + s.id + ',\'wol\')" title="WOL"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5,3 19,12 5,21 5,3"/></svg></button>'
            : '')
        + '  <span class="action-divider"></span>'
        + '  <button class="btn-icon btn-icon-gray" onclick="showServerForm(' + JSON.stringify(s).replace(/"/g, '&quot;') + ')" title="수정"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>'
        + '  <button class="btn-icon btn-icon-red" onclick="deleteServer(' + s.id + ',\'' + s.name + '\')" title="삭제"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>'
        + '</div>'
        + '</div>';
}

function initSortable() {
    // 그룹 순서 소팅
    var groupContainer = document.getElementById('group-sortable');
    if (groupContainer) {
        new Sortable(groupContainer, {
            animation: 200,
            handle: '.group-drag-handle',
            ghostClass: 'server-group-ghost',
            chosenClass: 'server-group-chosen',
            onEnd: saveGroupSortOrder,
        });
    }

    // 각 그룹 body 내 서버 소팅
    document.querySelectorAll('.server-group-body').forEach(function(el) {
        new Sortable(el, {
            group: 'servers',
            animation: 150,
            handle: '.server-card-drag',
            ghostClass: 'server-card-ghost',
            chosenClass: 'server-card-chosen',
            dragClass: 'server-card-drag-active',
            onEnd: saveSortOrder,
        });
    });
}

function saveGroupSortOrder() {
    var items = [];
    document.querySelectorAll('#group-sortable > .server-group').forEach(function(group, idx) {
        var groupId = group.dataset.groupId;
        if (groupId) {
            items.push({ id: parseInt(groupId), sort_order: idx });
        }
    });
    api('/api/servers/groups/sort', { method: 'PUT', body: JSON.stringify({ items: items }) });
}

function saveSortOrder() {
    var items = [];
    document.querySelectorAll('.server-group-body').forEach(function(body) {
        var groupId = body.dataset.groupId || null;
        body.querySelectorAll('.server-card').forEach(function(card, idx) {
            items.push({
                id: parseInt(card.dataset.id),
                sort_order: idx,
                group_id: groupId ? parseInt(groupId) : null,
            });
        });
    });
    api('/api/servers/sort', { method: 'PUT', body: JSON.stringify({ items: items }) });
}

async function toggleGroup(groupId) {
    var body = document.getElementById('group-body-' + groupId);
    var arrow = document.getElementById('group-arrow-' + groupId);
    if (!body) return;

    if (arrow) arrow.classList.toggle('collapsed');

    if (body.classList.contains('collapsed')) {
        // 펼치기
        body.classList.remove('collapsed');
        body.style.maxHeight = '0';
        body.style.opacity = '0';
        body.style.overflow = 'hidden';
        // force reflow
        body.offsetHeight;
        body.style.transition = 'max-height 0.3s ease, opacity 0.25s ease';
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.opacity = '1';
        setTimeout(function() {
            body.style.transition = '';
            body.style.maxHeight = '';
            body.style.opacity = '';
            body.style.overflow = '';
        }, 300);
    } else {
        // 접기
        body.style.maxHeight = body.scrollHeight + 'px';
        body.style.overflow = 'hidden';
        // force reflow
        body.offsetHeight;
        body.style.transition = 'max-height 0.3s ease, opacity 0.25s ease';
        body.style.maxHeight = '0';
        body.style.opacity = '0';
        setTimeout(function() {
            body.classList.add('collapsed');
            body.style.transition = '';
            body.style.maxHeight = '';
            body.style.opacity = '';
            body.style.overflow = '';
        }, 300);
    }

    api('/api/servers/groups/' + groupId + '/toggle', { method: 'POST' });
}

// ── Group form ──
function showGroupForm(group) {
    var isEdit = !!group;
    var currentColor = (group && group.color) || '#3182f6';
    var colorOptions = GROUP_COLORS.map(function(c) {
        return '<label class="color-option' + (c.value === currentColor ? ' active' : '') + '">'
            + '<input type="radio" name="gf-color" value="' + c.value + '" ' + (c.value === currentColor ? 'checked' : '') + ' onchange="document.querySelectorAll(\'.color-option\').forEach(function(el){el.classList.remove(\'active\')});this.closest(\'.color-option\').classList.add(\'active\')">'
            + '<span class="color-dot" style="background:' + c.value + '"></span>'
            + '</label>';
    }).join('');

    var body = '<div class="form-group">'
        + '<label class="form-label">그룹 이름</label>'
        + '<input class="form-input" id="gf-name" placeholder="예: Production, Staging" value="' + (group ? group.name : '') + '">'
        + '</div>'
        + '<div class="form-group">'
        + '<label class="form-label">색상</label>'
        + '<div class="color-picker">' + colorOptions + '</div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveGroup(' + (group ? group.id : 'null') + ')">' + (isEdit ? '수정' : '추가') + '</button>';

    showModal(isEdit ? '그룹 수정' : '그룹 추가', body, footer);
}

async function saveGroup(id) {
    var name = document.getElementById('gf-name').value;
    var colorEl = document.querySelector('input[name="gf-color"]:checked');
    var color = colorEl ? colorEl.value : '#6b7684';

    if (!name) { toast('그룹 이름을 입력해주세요', 'error'); return; }

    try {
        if (id) {
            await api('/api/servers/groups/' + id, { method: 'PUT', body: JSON.stringify({ name: name, color: color }) });
            toast('그룹이 수정되었습니다', 'success');
        } else {
            await api('/api/servers/groups', { method: 'POST', body: JSON.stringify({ name: name, color: color }) });
            toast('그룹이 추가되었습니다', 'success');
        }
        closeModal();
        loadServers();
    } catch(e) {}
}

async function deleteGroup(id, name) {
    if (!confirm('\'' + name + '\' 그룹을 삭제하시겠습니까?\n그룹 내 서버는 미분류로 이동됩니다.')) return;
    try {
        await api('/api/servers/groups/' + id, { method: 'DELETE' });
        toast('그룹이 삭제되었습니다', 'success');
        loadServers();
    } catch(e) {}
}

// ── Server form ──
function showServerForm(server) {
    server = server || null;
    var isEdit = !!server;
    var body = ''
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">서버 이름</label>'
        + '    <input class="form-input" id="sf-name" placeholder="예: Web Server 01" value="' + (server ? server.name : '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">OS 유형</label>'
        + '    <select id="sf-os" placeholder="OS를 선택하세요">'
        + '      <option value="linux" ' + (server && server.os_type === 'linux' ? 'selected' : '') + '>Linux</option>'
        + '      <option value="windows" ' + (server && server.os_type === 'windows' ? 'selected' : '') + '>Windows</option>'
        + '    </select>'
        + '  </div>'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group" style="position:relative">'
        + '    <label class="form-label">호스트 (IP)</label>'
        + '    <input class="form-input" id="sf-host" placeholder="192.168.1.100" value="' + (server ? server.host : '') + '" onblur="checkVmIp(this.value)">'
        + '    <div id="sf-host-hint"></div>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">SSH 포트</label>'
        + '    <input class="form-input" id="sf-port" type="number" value="' + (server ? server.port : 22) + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">사용자명</label>'
        + '    <input class="form-input" id="sf-user" placeholder="root" value="' + (server ? server.username : '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">비밀번호' + (isEdit ? ' <span style="font-size:11px;color:var(--text-tertiary);font-weight:400">비우면 기존 유지</span>' : '') + '</label>'
        + '    <input class="form-input" id="sf-pass" type="password" placeholder="' + (isEdit ? '변경 시에만 입력' : '••••••••') + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">그룹</label>'
        + '    <select id="sf-group">'
        + '      <option value="">미분류</option>'
        +        groupCache.map(function(g) {
                    return '<option value="' + g.id + '" ' + (server && server.group_id === g.id ? 'selected' : '') + '>' + g.name + '</option>';
                 }).join('')
        + '    </select>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">MAC 주소 (WOL, 선택)</label>'
        + '    <input class="form-input" id="sf-mac" placeholder="AA:BB:CC:DD:EE:FF" value="' + (server && server.mac_address ? server.mac_address : '') + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">VM 연결 (선택)</label>'
        + '  <select id="sf-vm" placeholder="VM을 선택하면 VM 태그가 붙습니다">'
        + '    <option value="">연결 안함</option>'
        + '  </select>'
        + '  <div style="font-size:11px;color:var(--text-tertiary);margin-top:4px">ESXi에 등록된 가상머신과 연결하면 VM 태그가 표시됩니다</div>'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">설명 (선택)</label>'
        + '  <input class="form-input" id="sf-desc" placeholder="서버 용도 등" value="' + (server && server.description ? server.description : '') + '">'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveServer(' + (server ? server.id : 'null') + ')">' + (isEdit ? '수정' : '추가') + '</button>';

    showModal(isEdit ? '서버 수정' : '서버 추가', body, footer);

    // Tom Select
    if (typeof TomSelect !== 'undefined') {
        var osEl = document.getElementById('sf-os');
        if (osEl) {
            new TomSelect(osEl, {
                create: false,
                controlInput: null,
                render: {
                    option: function(data, escape) {
                        var color = data.value === 'linux' ? '#f59e0b' : '#3182f6';
                        return '<div class="option" style="display:flex;align-items:center;gap:8px">'
                            + '<span style="width:6px;height:6px;border-radius:50%;background:' + color + ';flex-shrink:0"></span>'
                            + '<span style="font-weight:500">' + escape(data.text) + '</span></div>';
                    },
                    item: function(data, escape) {
                        var color = data.value === 'linux' ? '#f59e0b' : '#3182f6';
                        return '<div style="display:flex;align-items:center;gap:8px">'
                            + '<span style="width:6px;height:6px;border-radius:50%;background:' + color + ';flex-shrink:0"></span>'
                            + '<span>' + escape(data.text) + '</span></div>';
                    },
                },
            });
        }
        var grpEl = document.getElementById('sf-group');
        if (grpEl) {
            new TomSelect(grpEl, {
                create: false,
                controlInput: null,
                render: {
                    option: function(data, escape) {
                        var g = groupCache.find(function(x) { return String(x.id) === data.value; });
                        var dot = g ? '<span style="width:6px;height:6px;border-radius:50%;background:' + g.color + ';flex-shrink:0"></span>' : '';
                        return '<div class="option" style="display:flex;align-items:center;gap:8px">' + dot + '<span>' + escape(data.text) + '</span></div>';
                    },
                    item: function(data, escape) {
                        var g = groupCache.find(function(x) { return String(x.id) === data.value; });
                        var dot = g ? '<span style="width:6px;height:6px;border-radius:50%;background:' + g.color + ';flex-shrink:0"></span>' : '';
                        return '<div style="display:flex;align-items:center;gap:8px">' + dot + '<span>' + escape(data.text) + '</span></div>';
                    },
                },
            });
        }
    }

    // VM 목록 로드 및 Tom Select 적용
    loadVmSelect(server);
}

async function loadVmSelect(server) {
    try {
        var vms = await api('/api/esxi/vms/list');
        var vmEl = document.getElementById('sf-vm');
        if (!vmEl) return;

        // 현재 서버에 연결된 VM의 value 만들기
        var currentVal = '';
        if (server && server.is_vm && server.vm_name) {
            currentVal = server.vm_name + '||' + (server.esxi_host_name || '');
        }

        if (typeof TomSelect !== 'undefined') {
            new TomSelect(vmEl, {
                options: [{ value: '', text: '연결 안함', esxi: '', state: '' }].concat(
                    vms.map(function(v) {
                        return {
                            value: v.vm_name + '||' + v.esxi_host_name,
                            text: v.vm_name,
                            esxi: v.esxi_host_name,
                            state: v.power_state,
                        };
                    })
                ),
                items: currentVal ? [currentVal] : [],
                placeholder: 'VM을 선택하면 VM 태그가 붙습니다',
                searchField: ['text', 'esxi'],
                render: {
                    option: function(data, escape) {
                        if (!data.value) return '<div class="option" style="color:var(--text-tertiary)">연결 안함</div>';
                        var isOn = data.state === 'poweredOn';
                        return '<div class="option" style="display:flex;align-items:center;gap:8px">'
                            + '<span style="width:6px;height:6px;border-radius:50%;background:' + (isOn ? '#00c471' : '#f04452') + ';flex-shrink:0"></span>'
                            + '<span style="font-weight:500">' + escape(data.text) + '</span>'
                            + '<span style="font-size:11px;color:var(--text-tertiary);margin-left:auto">' + escape(data.esxi) + '</span>'
                            + '</div>';
                    },
                    item: function(data, escape) {
                        if (!data.value) return '<div style="color:var(--text-tertiary)">연결 안함</div>';
                        return '<div style="display:flex;align-items:center;gap:8px">'
                            + '<span class="badge badge-blue" style="font-size:10px;padding:1px 6px">VM</span>'
                            + '<span>' + escape(data.text) + '</span>'
                            + '<span style="font-size:11px;color:var(--text-tertiary)">' + escape(data.esxi) + '</span>'
                            + '</div>';
                    },
                },
            });
        }
    } catch(e) { console.error('loadVmSelect error:', e); }
}

async function saveServer(id) {
    var vmVal = document.getElementById('sf-vm') ? document.getElementById('sf-vm').value : '';
    var vmParts = vmVal ? vmVal.split('||') : [];
    var data = {
        name: document.getElementById('sf-name').value,
        host: document.getElementById('sf-host').value,
        port: parseInt(document.getElementById('sf-port').value) || 22,
        username: document.getElementById('sf-user').value,
        password: document.getElementById('sf-pass').value || null,
        os_type: document.getElementById('sf-os').value,
        mac_address: document.getElementById('sf-mac').value || null,
        description: document.getElementById('sf-desc').value || null,
        group_id: document.getElementById('sf-group').value ? parseInt(document.getElementById('sf-group').value) : null,
        is_vm: vmParts.length === 2 && vmParts[0] !== '',
        vm_name: vmParts.length === 2 ? vmParts[0] : null,
        esxi_host_name: vmParts.length === 2 ? vmParts[1] : null,
    };

    if (!data.name || !data.host || !data.username) {
        toast('이름, 호스트, 사용자명은 필수입니다', 'error');
        return;
    }

    try {
        if (id) {
            await api('/api/servers/' + id, { method: 'PUT', body: JSON.stringify(data) });
            toast('서버가 수정되었습니다', 'success');
        } else {
            await api('/api/servers', { method: 'POST', body: JSON.stringify(data) });
            toast('서버가 추가되었습니다', 'success');
        }
        closeModal();
        loadServers();
    } catch(e) {}
}

async function deleteServer(id, name) {
    if (!confirm('\'' + name + '\' 서버를 삭제하시겠습니까?')) return;
    try {
        await api('/api/servers/' + id, { method: 'DELETE' });
        toast('서버가 삭제되었습니다', 'success');
        loadServers();
    } catch(e) {}
}

function confirmPower(id, name, action) {
    var msg = action === 'shutdown' ? '\'' + name + '\' 서버를 종료하시겠습니까?' : '\'' + name + '\' 서버를 재시작하시겠습니까?';
    if (!confirm(msg)) return;
    serverPower(id, action);
}

async function serverPower(id, action) {
    try {
        var res = await api('/api/servers/' + id + '/power/' + action, { method: 'POST' });
        toast(res.message || action + ' 명령을 전송했습니다', 'success');
        setTimeout(loadServers, 2000);
    } catch(e) {}
}

async function checkVmIp(ip) {
    var hint = document.getElementById('sf-host-hint');
    if (!hint) return;
    if (!ip || !ip.match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/)) { hint.innerHTML = ''; return; }
    hint.innerHTML = '<span style="font-size:12px;color:var(--text-tertiary)">VM 확인 중...</span>';
    try {
        var res = await fetch('/api/esxi/vms/check-ip/' + ip);
        var data = await res.json();
        if (data.found) {
            var vm = data.matches[0];
            hint.innerHTML = '<div style="margin-top:6px;padding:10px 14px;border-radius:8px;background:#e8f3ff;border:1px solid #c9e0ff;font-size:13px;display:flex;align-items:center;gap:8px">'
                + '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#3182f6" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
                + '<span style="color:#1b64da"><strong>' + vm.vm_name + '</strong> VM에 할당된 IP입니다'
                + ' <span style="color:#6b7684;font-size:12px">(' + vm.esxi_host + ' · ' + (vm.guest_os || '') + ')</span></span></div>';
        } else {
            hint.innerHTML = '';
        }
    } catch(e) { hint.innerHTML = ''; }
}
