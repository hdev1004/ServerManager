// Network IP scan page
var networkRefreshTimer = null;
var networkViewMode = {}; // { subnetId: 'grid' | 'list' }
var networkFilter = {};   // { subnetId: 'all' | 'alive' | 'dead' }
var networkSearch = {};   // { subnetId: '' }
var networkPage = {};     // { subnetId: 1 }
var networkPageSize = {}; // { subnetId: 15 }
var PAGE_SIZE_DEFAULT = 15;
var PAGE_SIZE_OPTIONS = [15, 30, 50, 100];
var _currentIpNotes = {};
var _lastNetworkData = null;

function renderNetwork() {
    if (networkRefreshTimer) { clearInterval(networkRefreshTimer); networkRefreshTimer = null; }

    var content = document.getElementById('content');
    var isAdmin = currentUser && currentUser.role === 'admin';
    content.innerHTML = ''
        + '<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">'
        + '  <div>'
        + '    <h1 class="page-title">IP 스캔</h1>'
        + '    <p class="page-desc">네트워크 대역의 IP 사용 현황을 확인합니다</p>'
        + '  </div>'
        + (isAdmin ? '  <button class="btn btn-primary" onclick="showSubnetForm()">+ 대역 추가</button>' : '')
        + '</div>'
        + '<div id="network-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>';

    loadNetworkScans();
    networkRefreshTimer = setInterval(loadNetworkScans, 30000);
}

async function loadNetworkScans() {
    try {
        var data = await api('/api/network/scan/all');
        _lastNetworkData = data;
        var el = document.getElementById('network-list');
        if (!el) return;

        if (data.subnets.length === 0) {
            el.innerHTML = '<div class="card"><div class="empty-state">'
                + '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.3;margin-bottom:12px"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/></svg>'
                + '<p>등록된 네트워크 대역이 없습니다</p>'
                + (currentUser && currentUser.role === 'admin' ? '<button class="btn btn-primary" onclick="showSubnetForm()" style="margin-top:8px">대역 추가</button>' : '')
                + '</div></div>';
            return;
        }

        var serverMap = data.server_map || {};
        var ipNotes = data.ip_notes || {};
        _currentIpNotes = ipNotes;
        var isAdmin = currentUser && currentUser.role === 'admin';

        el.innerHTML = data.subnets.map(function(item) {
            var s = item.subnet;
            var alive = item.alive || [];
            var usagePercent = item.total > 0 ? ((item.alive_count / item.total) * 100).toFixed(0) : 0;
            var updatedText = item.updated_at ? formatScanTime(item.updated_at) : '스캔 대기 중';

            // 기본값 설정
            if (!networkViewMode[s.id]) networkViewMode[s.id] = 'list';
            if (!networkFilter[s.id]) networkFilter[s.id] = 'all';
            if (!networkSearch[s.id]) networkSearch[s.id] = '';
            if (!networkPage[s.id]) networkPage[s.id] = 1;

            var viewMode = networkViewMode[s.id];

            return '<div class="card" style="margin-bottom:16px">'
                // 헤더
                + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">'
                + '  <div style="display:flex;align-items:center;gap:10px">'
                + '    <span style="width:10px;height:10px;border-radius:50%;background:' + s.color + ';flex-shrink:0"></span>'
                + '    <div>'
                + '      <div style="font-size:16px;font-weight:700">' + s.name + '</div>'
                + '      <div style="font-size:13px;color:var(--text-secondary)">' + s.cidr + ' · ' + updatedText + '</div>'
                + '    </div>'
                + '  </div>'
                + '  <div class="btn-group">'
                + (isAdmin ? '<button class="btn btn-sm btn-primary" onclick="scanNow(' + s.id + ')">즉시 스캔</button>' : '')
                + (isAdmin ? '<button class="btn btn-sm btn-secondary" onclick="showSubnetForm(' + JSON.stringify(s).replace(/"/g, '&quot;') + ')">수정</button>' : '')
                + (isAdmin ? '<button class="btn btn-sm btn-danger" onclick="deleteSubnet(' + s.id + ',\'' + s.name + '\')">삭제</button>' : '')
                + '  </div>'
                + '</div>'
                // 통계
                + '<div class="grid grid-3" style="margin-bottom:16px">'
                + '  <div class="stat-card"><div class="stat-label">전체 IP</div><div class="stat-value" style="font-size:20px">' + item.total + '</div></div>'
                + '  <div class="stat-card"><div class="stat-label">사용 중</div><div class="stat-value" style="font-size:20px;color:var(--green)">' + item.alive_count + '</div></div>'
                + '  <div class="stat-card"><div class="stat-label">미사용</div><div class="stat-value" style="font-size:20px;color:var(--text-tertiary)">' + item.dead_count + '</div></div>'
                + '</div>'
                // 사용률
                + '<div style="margin-bottom:16px">'
                + '  <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);margin-bottom:4px"><span>사용률</span><span style="font-weight:700">' + usagePercent + '%</span></div>'
                + '  <div class="progress-bar" style="height:6px"><div class="progress-fill ' + (usagePercent > 80 ? 'red' : usagePercent > 50 ? 'orange' : 'blue') + '" style="width:' + usagePercent + '%"></div></div>'
                + '</div>'
                // 툴바: 탭 + 필터 + 검색
                + '<div class="ip-toolbar">'
                + '  <div class="ip-tabs">'
                + '    <button class="ip-tab' + (viewMode === 'list' ? ' active' : '') + '" onclick="setNetworkView(' + s.id + ',\'list\')">'
                + '      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>리스트'
                + '    </button>'
                + '    <button class="ip-tab' + (viewMode === 'grid' ? ' active' : '') + '" onclick="setNetworkView(' + s.id + ',\'grid\')">'
                + '      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>그리드'
                + '    </button>'
                + '  </div>'
                + (viewMode === 'list' ? ''
                    + '  <div class="ip-filters">'
                    + '    <button class="ip-filter-btn' + (networkFilter[s.id] === 'all' ? ' active' : '') + '" onclick="setNetworkFilter(' + s.id + ',\'all\')">전체</button>'
                    + '    <button class="ip-filter-btn' + (networkFilter[s.id] === 'alive' ? ' active' : '') + '" onclick="setNetworkFilter(' + s.id + ',\'alive\')">사용 중</button>'
                    + '    <button class="ip-filter-btn' + (networkFilter[s.id] === 'dead' ? ' active' : '') + '" onclick="setNetworkFilter(' + s.id + ',\'dead\')">미사용</button>'
                    + '  </div>'
                    + '  <div class="ip-search">'
                    + '    <input class="form-input" placeholder="IP 또는 메모 검색" value="' + networkSearch[s.id] + '" oninput="setNetworkSearch(' + s.id + ',this.value)" style="padding:6px 10px;font-size:12px;width:180px">'
                    + '  </div>'
                    : ''
                )
                + '</div>'
                // 뷰
                + '<div id="ip-view-' + s.id + '">'
                + (viewMode === 'list'
                    ? renderIpList(s, alive, item.total, serverMap, ipNotes)
                    : '<div class="ip-grid">' + renderIpGrid(s, alive, item.total, serverMap, ipNotes) + '</div>')
                + '</div>'
                + '</div>';
        }).join('');

    } catch(e) { console.error(e); }
}

function setNetworkView(subnetId, mode) {
    networkViewMode[subnetId] = mode;
    networkPage[subnetId] = 1;
    loadNetworkScans();
}

function setNetworkFilter(subnetId, filter) {
    networkFilter[subnetId] = filter;
    networkPage[subnetId] = 1;
    loadNetworkScans();
}

var _searchTimer = null;
function setNetworkSearch(subnetId, val) {
    networkSearch[subnetId] = val;
    networkPage[subnetId] = 1;
    if (_searchTimer) clearTimeout(_searchTimer);
    _searchTimer = setTimeout(function() { loadNetworkScans(); }, 300);
}

function setNetworkPage(subnetId, page) {
    networkPage[subnetId] = page;
    loadNetworkScans();
}

function setNetworkPageSize(subnetId, size) {
    networkPageSize[subnetId] = size;
    networkPage[subnetId] = 1;
    loadNetworkScans();
}

function renderIpList(subnet, alive, total, serverMap, ipNotes) {
    var base = subnet.cidr.split('/')[0].split('.');
    base.pop();
    var prefix = base.join('.') + '.';

    var filter = networkFilter[subnet.id] || 'all';
    var search = (networkSearch[subnet.id] || '').toLowerCase();
    var page = networkPage[subnet.id] || 1;
    var pageSize = networkPageSize[subnet.id] || PAGE_SIZE_DEFAULT;

    // 전체 IP 생성
    var allItems = [];
    for (var i = 1; i < 255; i++) {
        var ip = prefix + i;
        var isAlive = alive.indexOf(ip) !== -1;
        var server = serverMap[ip];
        var note = ipNotes[ip] || '';

        // 필터
        if (filter === 'alive' && !isAlive) continue;
        if (filter === 'dead' && isAlive) continue;

        // 검색
        if (search) {
            var searchTarget = ip + ' ' + (server ? server.name : '') + ' ' + note;
            if (searchTarget.toLowerCase().indexOf(search) === -1) continue;
        }

        allItems.push({ ip: ip, isAlive: isAlive, server: server, note: note, num: i });
    }

    var totalItems = allItems.length;
    var totalPages = Math.ceil(totalItems / pageSize) || 1;
    if (page > totalPages) page = totalPages;
    var start = (page - 1) * pageSize;
    var pageItems = allItems.slice(start, start + pageSize);

    if (totalItems === 0) {
        return '<div style="text-align:center;padding:20px;color:var(--text-tertiary)">조건에 맞는 IP가 없습니다</div>';
    }

    var rows = pageItems.map(function(item) {
        return '<tr>'
            + '<td style="font-weight:600;width:140px">'
            + '  <span style="cursor:pointer" onclick="copyIp(\'' + item.ip + '\')">' + item.ip + '</span>'
            + '</td>'
            + '<td style="width:120px">'
            + (item.server
                ? '<span class="badge badge-blue" style="font-size:11px">' + item.server.name + '</span>'
                : item.isAlive
                    ? '<span class="badge badge-green" style="font-size:11px"><span class="badge-dot"></span>사용 중</span>'
                    : '<span class="badge" style="font-size:11px;background:var(--bg);color:var(--text-tertiary)">미사용</span>')
            + '</td>'
            + '<td style="color:var(--text-secondary);font-size:13px">'
            + (item.note || '<span style="color:var(--text-tertiary)">-</span>')
            + '</td>'
            + '<td style="width:50px;text-align:right">'
            + '  <button class="btn-icon btn-icon-gray" onclick="showIpPopover(event,\'' + item.ip + '\')" title="메모 편집" style="padding:3px 5px">'
            + '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'
            + '  </button>'
            + '</td>'
            + '</tr>';
    }).join('');

    var pagination = '<div class="ip-pagination">'
        + '<span style="font-size:12px;color:var(--text-tertiary)">' + totalItems + '개 중 ' + (totalItems > 0 ? (start + 1) : 0) + '-' + Math.min(start + pageSize, totalItems) + '</span>'
        + '<div style="display:flex;align-items:center;gap:10px">'
        + '  <select class="ip-pagesize-select" onchange="setNetworkPageSize(' + subnet.id + ',parseInt(this.value))">'
        +    PAGE_SIZE_OPTIONS.map(function(opt) {
                return '<option value="' + opt + '"' + (opt === pageSize ? ' selected' : '') + '>' + opt + '개씩</option>';
             }).join('')
        + '  </select>';
    if (totalPages > 1) {
        pagination += '<div class="ip-page-btns">';
        if (page > 1) {
            pagination += '<button class="ip-page-btn" onclick="setNetworkPage(' + subnet.id + ',' + (page - 1) + ')">이전</button>';
        }
        for (var p = 1; p <= totalPages; p++) {
            if (totalPages > 7 && Math.abs(p - page) > 2 && p !== 1 && p !== totalPages) {
                if (p === 2 || p === totalPages - 1) pagination += '<span style="color:var(--text-tertiary);padding:0 4px">...</span>';
                continue;
            }
            pagination += '<button class="ip-page-btn' + (p === page ? ' active' : '') + '" onclick="setNetworkPage(' + subnet.id + ',' + p + ')">' + p + '</button>';
        }
        if (page < totalPages) {
            pagination += '<button class="ip-page-btn" onclick="setNetworkPage(' + subnet.id + ',' + (page + 1) + ')">다음</button>';
        }
        pagination += '</div>';
    }
    pagination += '</div></div>';

    return '<div class="table-wrap"><table>'
        + '<thead><tr><th>IP</th><th>상태</th><th>메모</th><th></th></tr></thead>'
        + '<tbody>' + rows + '</tbody>'
        + '</table></div>'
        + pagination;
}

function renderIpGrid(subnet, alive, total, serverMap, ipNotes) {
    if (total === 0) return '<div style="color:var(--text-tertiary);font-size:13px">스캔 데이터가 없습니다</div>';

    var base = subnet.cidr.split('/')[0].split('.');
    base.pop();
    var prefix = base.join('.') + '.';

    var html = '';
    for (var i = 1; i < 255; i++) {
        var ip = prefix + i;
        var isAlive = alive.indexOf(ip) !== -1;
        var server = serverMap[ip];
        var note = ipNotes[ip];

        var cls = 'ip-cell';
        if (isAlive && server) cls += ' registered';
        else if (isAlive) cls += ' alive';
        else cls += ' dead';
        if (note) cls += ' has-note';

        var noteHtml = note ? '<span class="ip-cell-note">' + note.replace(/</g, '&lt;') + '</span>' : '';
        html += '<div class="' + cls + '" onclick="showIpPopover(event,\'' + ip + '\')" style="cursor:pointer">'
            + '<span class="ip-cell-num">' + i + '</span>'
            + noteHtml
            + '</div>';
    }
    return html;
}

function formatScanTime(isoStr) {
    if (!isoStr) return '';
    var d = new Date(isoStr);
    var now = new Date();
    var diff = Math.floor((now - d) / 1000);
    if (diff < 60) return diff + '초 전 스캔';
    if (diff < 3600) return Math.floor(diff / 60) + '분 전 스캔';
    return Math.floor(diff / 3600) + '시간 전 스캔';
}

async function scanNow(subnetId) {
    toast('스캔 중...', 'info');
    try {
        var res = await api('/api/network/scan/' + subnetId + '/now', { method: 'POST' });
        toast(res.alive_count + '개 호스트 발견', 'success');
        loadNetworkScans();
    } catch(e) {}
}

function showIpPopover(event, ip) {
    event.stopPropagation();
    closeIpPopover();

    var cell = event.currentTarget;
    var rect = cell.getBoundingClientRect();
    var note = _currentIpNotes[ip] || '';

    var serverName = '';
    var isAlive = cell.classList.contains('alive') || cell.classList.contains('registered');
    var isRegistered = cell.classList.contains('registered');
    if (cell.title) {
        var match = cell.title.match(/\(([^)]+)\)/);
        if (match) serverName = match[1];
    }

    var popover = document.createElement('div');
    popover.className = 'ip-popover';
    popover.innerHTML = ''
        + '<div class="ip-popover-header">'
        + '  <div style="display:flex;align-items:center;gap:8px">'
        + '    <span class="ip-popover-dot ' + (isRegistered ? 'registered' : isAlive ? 'alive' : 'dead') + '"></span>'
        + '    <span style="font-weight:700;font-size:14px">' + ip + '</span>'
        + '  </div>'
        + '  <button class="ip-popover-close" onclick="closeIpPopover()">&times;</button>'
        + '</div>'
        + '<div class="ip-popover-body">'
        + '  <div style="display:flex;gap:8px;margin-bottom:10px">'
        + '    <span class="badge ' + (isAlive ? 'badge-green' : 'badge-red') + '" style="font-size:11px"><span class="badge-dot"></span>' + (isAlive ? '사용 중' : '미사용') + '</span>'
        + (isRegistered ? '<span class="badge badge-blue" style="font-size:11px">' + serverName + '</span>' : '')
        + '  </div>'
        + '  <div style="margin-bottom:8px">'
        + '    <label style="font-size:12px;font-weight:600;color:var(--text-secondary);display:block;margin-bottom:4px">메모</label>'
        + '    <textarea class="form-input" id="ip-note-input" rows="2" placeholder="이 IP에 대한 메모를 입력하세요" style="font-size:13px;resize:none">' + (note || '') + '</textarea>'
        + '  </div>'
        + '  <div style="display:flex;gap:6px;justify-content:flex-end">'
        + '    <button class="btn btn-sm btn-secondary" onclick="copyIp(\'' + ip + '\');closeIpPopover()">IP 복사</button>'
        + '    <button class="btn btn-sm btn-primary" onclick="saveIpNote(\'' + ip + '\')">저장</button>'
        + '  </div>'
        + '</div>';

    document.body.appendChild(popover);

    var popW = 280;
    var left = rect.left + rect.width / 2 - popW / 2;
    var top = rect.top - popover.offsetHeight - 8;
    if (top < 10) top = rect.bottom + 8;
    if (left < 10) left = 10;
    if (left + popW > window.innerWidth - 10) left = window.innerWidth - popW - 10;
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';

    setTimeout(function() { document.addEventListener('click', _closeIpPopoverOnClick); }, 10);
}

function _closeIpPopoverOnClick(e) {
    var pop = document.querySelector('.ip-popover');
    if (pop && !pop.contains(e.target)) closeIpPopover();
}

function closeIpPopover() {
    var pop = document.querySelector('.ip-popover');
    if (pop) pop.remove();
    document.removeEventListener('click', _closeIpPopoverOnClick);
}

async function saveIpNote(ip) {
    var desc = document.getElementById('ip-note-input').value.trim();
    try {
        await api('/api/network/ip-note', { method: 'PUT', body: JSON.stringify({ ip: ip, description: desc }) });
        if (desc) _currentIpNotes[ip] = desc;
        else delete _currentIpNotes[ip];
        toast('메모가 저장되었습니다', 'success');
        closeIpPopover();
        loadNetworkScans();
    } catch(e) {}
}

function copyIp(ip) {
    var ta = document.createElement('textarea');
    ta.value = ip;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    toast(ip + ' 복사됨', 'success');
}

function showSubnetForm(subnet) {
    subnet = subnet || null;
    var isEdit = !!subnet;

    var COLORS = ['#3182f6','#00c471','#f59e0b','#f04452','#8b5cf6','#06b6d4','#6b7684'];
    var currentColor = (subnet && subnet.color) || '#3182f6';

    var body = ''
        + '<div class="form-group">'
        + '  <label class="form-label">이름</label>'
        + '  <input class="form-input" id="sn-name" placeholder="예: 개발 서버 대역" value="' + (subnet ? subnet.name : '') + '">'
        + '</div>'
        + '<div class="form-group">'
        + '  <label class="form-label">CIDR</label>'
        + '  <input class="form-input" id="sn-cidr" placeholder="예: 172.16.250.0/24" value="' + (subnet ? subnet.cidr : '') + '">'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">스캔 주기 (초)</label>'
        + '    <input class="form-input" id="sn-interval" type="number" value="' + (subnet ? subnet.scan_interval : 300) + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">색상</label>'
        + '    <div class="color-picker">'
        +       COLORS.map(function(c) {
                    return '<label class="color-option' + (c === currentColor ? ' active' : '') + '">'
                        + '<input type="radio" name="sn-color" value="' + c + '"' + (c === currentColor ? ' checked' : '') + ' onchange="document.querySelectorAll(\'.color-option\').forEach(function(el){el.classList.remove(\'active\')});this.closest(\'.color-option\').classList.add(\'active\')">'
                        + '<span class="color-dot" style="background:' + c + '"></span></label>';
                }).join('')
        + '    </div>'
        + '  </div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveSubnet(' + (subnet ? subnet.id : 'null') + ')">' + (isEdit ? '수정' : '추가') + '</button>';

    showModal(isEdit ? '대역 수정' : '대역 추가', body, footer);
}

async function saveSubnet(id) {
    var colorEl = document.querySelector('input[name="sn-color"]:checked');
    var data = {
        name: document.getElementById('sn-name').value.trim(),
        cidr: document.getElementById('sn-cidr').value.trim(),
        scan_interval: parseInt(document.getElementById('sn-interval').value) || 300,
        color: colorEl ? colorEl.value : '#3182f6',
    };
    if (!data.name || !data.cidr) { toast('이름과 CIDR은 필수입니다', 'error'); return; }

    try {
        if (id) {
            await api('/api/network/subnets/' + id, { method: 'PUT', body: JSON.stringify(data) });
            toast('대역이 수정되었습니다', 'success');
        } else {
            await api('/api/network/subnets', { method: 'POST', body: JSON.stringify(data) });
            toast('대역이 추가되었습니다', 'success');
        }
        closeModal();
        loadNetworkScans();
    } catch(e) {}
}

async function deleteSubnet(id, name) {
    if (!confirm('\'' + name + '\' 대역을 삭제하시겠습니까?')) return;
    try {
        await api('/api/network/subnets/' + id, { method: 'DELETE' });
        toast('삭제되었습니다', 'success');
        loadNetworkScans();
    } catch(e) {}
}
