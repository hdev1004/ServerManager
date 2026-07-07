// Monitoring modal
var monitorIntervals = {};

function openMonitoringModal(serverId, serverName, serverHost) {
    // 이미 열려있으면 포커스
    var existing = document.getElementById('mon-win-' + serverId);
    if (existing) {
        existing.style.zIndex = ++termZIndex;
        return;
    }

    var win = document.createElement('div');
    win.className = 'mon-window';
    win.id = 'mon-win-' + serverId;
    win.style.top = (60 + (Object.keys(monitorIntervals).length % 4) * 30) + 'px';
    win.style.right = (40 + (Object.keys(monitorIntervals).length % 4) * 30) + 'px';
    win.style.zIndex = ++termZIndex;
    win.innerHTML = ''
        + '<div class="mon-window-header" onmousedown="startDragMon(event,this.parentElement)">'
        + '  <div style="display:flex;align-items:center;gap:8px">'
        + '    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" stroke-width="2"><polyline points="22,12 18,12 15,21 9,3 6,12 2,12"/></svg>'
        + '    <span style="font-weight:600;font-size:13px">' + serverName + '</span>'
        + '    <span style="font-size:12px;color:var(--text-tertiary)">' + serverHost + '</span>'
        + '  </div>'
        + '  <button class="mon-close" onclick="closeMonitoringModal(' + serverId + ')">&times;</button>'
        + '</div>'
        + '<div class="mon-window-body" id="mon-body-' + serverId + '">'
        + '  <div class="loading"><div class="spinner"></div>데이터 수집 중...</div>'
        + '</div>';

    document.body.appendChild(win);
    win.addEventListener('mousedown', function() { win.style.zIndex = ++termZIndex; });

    // ESC로 닫기
    win._escHandler = function(e) {
        if (e.key === 'Escape') closeMonitoringModal(serverId);
    };
    document.addEventListener('keydown', win._escHandler);

    fetchMonitorData(serverId);
    monitorIntervals[serverId] = setInterval(function() { fetchMonitorData(serverId); }, 15000);
}

function closeMonitoringModal(serverId) {
    var win = document.getElementById('mon-win-' + serverId);
    if (win) {
        if (win._escHandler) document.removeEventListener('keydown', win._escHandler);
        win.remove();
    }
    if (monitorIntervals[serverId]) {
        clearInterval(monitorIntervals[serverId]);
        delete monitorIntervals[serverId];
    }
}



function startDragMon(e, win) {
    e.preventDefault();
    var rect = win.getBoundingClientRect();
    var ox = e.clientX - rect.left;
    var oy = e.clientY - rect.top;
    function onMove(e) {
        win.style.left = (e.clientX - ox) + 'px';
        win.style.top = (e.clientY - oy) + 'px';
        win.style.right = 'auto';
    }
    function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

async function fetchMonitorData(serverId) {
    try {
        var data = await api('/api/servers/' + serverId + '/monitoring');
        renderMonitorModal(serverId, data);
    } catch(e) {
        var el = document.getElementById('mon-body-' + serverId);
        if (el) el.innerHTML = '<div style="padding:20px;color:var(--red);text-align:center">데이터를 가져올 수 없습니다</div>';
    }
}

function renderMonitorModal(serverId, data) {
    var el = document.getElementById('mon-body-' + serverId);
    if (!el) return;

    function parseField(val) {
        if (!val) return {};
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch(e) { return {}; }
    }

    var memInfo = parseField(data.memory);
    var diskInfo = parseField(data.disk);
    var loadInfo = parseField(data.load);

    var cpuUsage = parseFloat(data.cpu_usage) || 0;
    var cpuCores = parseInt(data.cpu_cores) || 1;
    var memPercent = memInfo.total > 0 ? ((memInfo.used / memInfo.total) * 100).toFixed(1) : 0;
    var diskPercent = parseFloat(String(diskInfo.percent || '0').replace('%', '')) || 0;

    function barColor(val) { val = parseFloat(val) || 0; return val > 80 ? 'red' : val > 50 ? 'orange' : 'blue'; }

    el.innerHTML = ''
        + '<div class="mon-grid">'
        + '  <div class="mon-stat"><div class="mon-stat-label">호스트</div><div class="mon-stat-val">' + (data.hostname || 'N/A') + '</div><div class="mon-stat-sub">' + (data.os_info || '') + '</div></div>'
        + '  <div class="mon-stat"><div class="mon-stat-label">업타임</div><div class="mon-stat-val">' + (data.uptime || 'N/A') + '</div></div>'
        + '  <div class="mon-stat"><div class="mon-stat-label">CPU</div><div class="mon-stat-val">' + cpuCores + '코어</div><div class="mon-stat-sub">Load ' + loadInfo['1min'] + ' / ' + loadInfo['5min'] + ' / ' + loadInfo['15min'] + '</div></div>'
        + '</div>'
        + '<div class="mon-metrics">'
        + '  <div class="mon-metric">'
        + '    <div class="mon-metric-row"><span>CPU</span><span style="font-weight:700">' + cpuUsage + '%</span></div>'
        + '    <div class="progress-bar"><div class="progress-fill ' + barColor(cpuUsage) + '" style="width:' + cpuUsage + '%"></div></div>'
        + '  </div>'
        + '  <div class="mon-metric">'
        + '    <div class="mon-metric-row"><span>메모리 ' + formatBytes(memInfo.used) + ' / ' + formatBytes(memInfo.total) + '</span><span style="font-weight:700">' + memPercent + '%</span></div>'
        + '    <div class="progress-bar"><div class="progress-fill ' + barColor(memPercent) + '" style="width:' + memPercent + '%"></div></div>'
        + '  </div>'
        + '  <div class="mon-metric">'
        + '    <div class="mon-metric-row"><span>디스크 ' + formatBytes(diskInfo.used) + ' / ' + formatBytes(diskInfo.total) + '</span><span style="font-weight:700">' + diskPercent + '%</span></div>'
        + '    <div class="progress-bar"><div class="progress-fill ' + barColor(diskPercent) + '" style="width:' + diskPercent + '%"></div></div>'
        + '  </div>'
        + '</div>'
        + '<div style="margin-top:12px">'
        + '  <div style="font-size:11px;font-weight:600;color:var(--text-tertiary);text-transform:uppercase;margin-bottom:6px">열린 포트</div>'
        + '  <div style="display:flex;flex-wrap:wrap;gap:4px">'
        +     (data.open_ports && data.open_ports !== 'N/A'
              ? data.open_ports.split(',').map(function(p) {
                  p = p.trim();
                  if (!p) return '';
                  return '<span style="background:var(--bg);padding:2px 8px;border-radius:4px;font-size:12px;font-weight:500;color:var(--text-secondary)">' + p + '</span>';
                }).join('')
              : '<span style="font-size:12px;color:var(--text-tertiary)">정보 없음</span>')
        + '  </div>'
        + '</div>'
        + '<div style="text-align:center;font-size:11px;color:var(--text-tertiary);padding-top:8px">15초마다 자동 갱신</div>';
}

// 기존 호환
function renderMonitoring() {
    var content = document.getElementById('content');
    content.innerHTML = '<div class="page-header"><h1 class="page-title">모니터링</h1><p class="page-desc">서버 목록에서 모니터링 버튼을 눌러주세요</p></div>';
}
function selectMonitorServer(id) {
    // 서버 정보 가져와서 모달 열기
    api('/api/servers/' + id).then(function(s) {
        openMonitoringModal(s.id, s.name, s.host);
    }).catch(function() {});
}
