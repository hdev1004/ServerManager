// Terminal system - floating windows with taskbar
let terminals = {}; // { id: { instance, socket, fitAddon, minimized } }
let termIdCounter = 0;
let termTomSelect = null;
let termDrag = null;

var TERMINAL_THEMES = {
    default: { background: '#1a1b2e', foreground: '#e0e0e0', cursor: '#3182f6', selectionBackground: 'rgba(49,130,246,0.3)', _header: '#252640', _border: 'rgba(255,255,255,0.06)' },
    white:   { background: '#ffffff', foreground: '#1a1a1a', cursor: '#3182f6', selectionBackground: 'rgba(49,130,246,0.15)', _header: '#f5f6f8', _border: '#e5e8eb' },
    green:   { background: '#0a1a0a', foreground: '#00ff00', cursor: '#00ff00', selectionBackground: 'rgba(0,255,0,0.2)', _header: '#0d200d', _border: 'rgba(0,255,0,0.15)' },
    amber:   { background: '#1a1200', foreground: '#ffb000', cursor: '#ffb000', selectionBackground: 'rgba(255,176,0,0.2)', _header: '#201800', _border: 'rgba(255,176,0,0.15)' },
    blue:    { background: '#0a0a1a', foreground: '#6699ff', cursor: '#6699ff', selectionBackground: 'rgba(102,153,255,0.2)', _header: '#0d0d22', _border: 'rgba(102,153,255,0.15)' },
};

var TERMINAL_BORDERS = [
    { value: 'default', label: '기본' },
    { value: 'rounded', label: '둥근' },
    { value: 'sharp', label: '각진' },
    { value: 'none', label: '없음' },
];

function getTerminalTheme() {
    var themeName = (currentUser && currentUser.terminal_theme) || 'default';
    return TERMINAL_THEMES[themeName] || TERMINAL_THEMES.default;
}

var TERMINAL_FONTS = {
    default: "'SF Mono','Consolas','Monaco',monospace",
    consolas: "'Consolas',monospace",
    courier: "'Courier New',monospace",
    firacode: "'Fira Code','Consolas',monospace",
    d2coding: "'D2Coding','Consolas',monospace",
};

function getTerminalFont() {
    var fontName = (currentUser && currentUser.terminal_font) || 'default';
    return TERMINAL_FONTS[fontName] || TERMINAL_FONTS.default;
}

function sendTermSize(t) {
    if (t.socket && t.socket.readyState === WebSocket.OPEN && t.instance) {
        t.socket.send(JSON.stringify({
            type: 'resize',
            cols: t.instance.cols,
            rows: t.instance.rows,
        }));
    }
}

var taskbarCollapsed = false;

// 오른쪽 패널 생성 (한 번만)
function ensureTaskbar() {
    if (document.getElementById('term-taskbar')) return;
    var bar = document.createElement('div');
    bar.id = 'term-taskbar';
    bar.className = 'term-taskbar';
    document.body.appendChild(bar);

    // 열기 탭 버튼
    var tab = document.createElement('div');
    tab.id = 'term-taskbar-tab';
    tab.className = 'term-taskbar-tab';
    tab.onclick = function() { toggleTaskbar(); };
    tab.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg><span id="term-tab-count">0</span>';
    document.body.appendChild(tab);
}

function toggleTaskbar() {
    var bar = document.getElementById('term-taskbar');
    var tab = document.getElementById('term-taskbar-tab');
    var content = document.getElementById('content');
    var count = Object.keys(terminals).length;

    if (count === 0) return;

    if (!taskbarCollapsed) {
        // 닫기: 슬라이드 아웃 애니메이션
        taskbarCollapsed = true;
        if (bar) bar.classList.add('sliding-out');
        if (content) content.style.transition = 'margin-right 0.25s ease';
        if (content) content.style.marginRight = '0';
        setTimeout(function() {
            if (bar) bar.style.display = 'none';
            if (bar) bar.classList.remove('sliding-out');
            if (tab) tab.style.display = 'flex';
            if (content) content.style.transition = '';
        }, 250);
    } else {
        // 열기: 슬라이드 인 애니메이션
        taskbarCollapsed = false;
        if (tab) tab.style.display = 'none';
        if (bar) {
            bar.classList.add('sliding-out');
            bar.style.display = 'flex';
            // force reflow
            bar.offsetHeight;
            bar.classList.remove('sliding-out');
        }
        if (content) content.style.transition = 'margin-right 0.25s ease';
        if (content) content.style.marginRight = '260px';
        setTimeout(function() {
            if (content) content.style.transition = '';
        }, 250);
    }
}

function updateTaskbar() {
    var bar = document.getElementById('term-taskbar');
    if (!bar) return;
    var count = Object.keys(terminals).length;
    var items = '<div class="term-taskbar-header">'
        + '<div class="term-taskbar-title">'
        + '  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'
        + '  <span>터미널</span>'
        + '  <span class="term-taskbar-count">' + count + '</span>'
        + '</div>'
        + '<button class="term-taskbar-toggle" onclick="toggleTaskbar()" title="패널 닫기">'
        + '  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9,18 15,12 9,6"/></svg>'
        + '</button>'
        + '</div><div class="term-taskbar-list">';
    for (var id in terminals) {
        var t = terminals[id];
        items += '<div class="term-taskbar-item' + (t.minimized ? ' minimized' : ' active') + '" onclick="' + (t.minimized ? 'restoreTerminal(' + id + ')' : 'focusTerminal(' + id + ')') + '">'
            + '<div class="term-taskbar-item-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></div>'
            + '<div class="term-taskbar-item-info">'
            + '  <div class="term-taskbar-item-name">' + t.name + '</div>'
            + '  <div class="term-taskbar-item-host">' + t.host + '</div>'
            + '</div>'
            + '<button class="term-taskbar-close" onclick="event.stopPropagation();closeTerminal(' + id + ')">&times;</button>'
            + '</div>';
    }
    items += '</div>';
    bar.innerHTML = items;

    var tab = document.getElementById('term-taskbar-tab');
    var content = document.getElementById('content');
    var tabCount = document.getElementById('term-tab-count');
    if (tabCount) tabCount.textContent = count;

    if (count === 0) {
        bar.style.display = 'none';
        bar.classList.remove('sliding-out');
        if (tab) tab.style.display = 'none';
        if (content) content.style.marginRight = '0';
        taskbarCollapsed = false;
    } else if (taskbarCollapsed) {
        bar.style.display = 'none';
        if (tab) tab.style.display = 'flex';
        if (content) content.style.marginRight = '0';
    } else {
        bar.classList.remove('sliding-out');
        bar.style.display = 'flex';
        if (tab) tab.style.display = 'none';
        if (content) content.style.marginRight = '260px';
    }
}

// 서버 목록에서 호출
function openTerminalModal(serverId, serverName, serverHost) {
    if (!canAccessServer(serverId)) {
        toast('이 서버에 접근할 권한이 없습니다', 'error');
        return;
    }
    ensureTaskbar();
    termIdCounter++;
    var tid = termIdCounter;

    var win = document.createElement('div');
    win.className = 'term-window';
    win.id = 'term-win-' + tid;
    win.style.top = (80 + (Object.keys(terminals).length % 5) * 30) + 'px';
    win.style.left = (200 + (Object.keys(terminals).length % 5) * 30) + 'px';

    // 테마 스타일 적용
    var theme = getTerminalTheme();
    var borderStyle = (currentUser && currentUser.terminal_border) || 'default';
    var headerBg = theme._header || '#252640';
    var borderColor = theme._border || 'rgba(255,255,255,0.06)';
    win.style.background = theme.background;

    if (borderStyle === 'rounded') win.style.borderRadius = '16px';
    else if (borderStyle === 'sharp') win.style.borderRadius = '0';
    else if (borderStyle === 'none') { win.style.borderRadius = '0'; win.style.boxShadow = 'none'; }

    var nameColor = theme.foreground || '#e0e0e0';
    var hostColor = theme._border ? theme.foreground : '#6b7084';

    win.innerHTML = ''
        + '<div class="term-window-header" style="background:' + headerBg + ';border-bottom:1px solid ' + borderColor + '" onmousedown="startDragTerminal(event,' + tid + ')">'
        + '  <div class="term-window-left">'
        + '    <div class="terminal-dots">'
        + '      <div class="terminal-dot" style="background:#f04452;cursor:pointer" onclick="closeTerminal(' + tid + ')"></div>'
        + '      <div class="terminal-dot" style="background:#f59e0b;cursor:pointer" onclick="minimizeTerminal(' + tid + ')"></div>'
        + '      <div class="terminal-dot" style="background:#00c471"></div>'
        + '    </div>'
        + '    <span class="term-window-name" style="color:' + nameColor + '">' + serverName + '</span>'
        + '    <span class="term-window-host" style="color:' + hostColor + ';opacity:0.5">' + serverHost + '</span>'
        + '  </div>'
        + '  <div class="term-window-right">'
        + '    <span class="term-window-status" id="term-status-' + tid + '">연결 중...</span>'
        + '  </div>'
        + '</div>'
        + '<div class="term-window-body" id="term-body-' + tid + '"></div>'
        + '<div class="term-window-resize" onmousedown="startResizeTerminal(event,' + tid + ')"></div>';

    document.body.appendChild(win);

    terminals[tid] = {
        name: serverName,
        host: serverHost,
        serverId: serverId,
        instance: null,
        socket: null,
        fitAddon: null,
        minimized: false,
        el: win,
    };

    // 포커스
    bringToFront(tid);
    win.addEventListener('mousedown', function() { bringToFront(tid); });

    // 터미널 초기화
    setTimeout(function() {
        initTerminalConnection(tid, serverId);
    }, 50);

    updateTaskbar();
    renderActiveTerminals();
}

function initTerminalConnection(tid, serverId) {
    var t = terminals[tid];
    if (!t) return;

    var el = document.getElementById('term-body-' + tid);
    var status = document.getElementById('term-status-' + tid);
    if (!el) return;

    var termTheme = getTerminalTheme();
    var termFont = getTerminalFont();
    t.instance = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: termFont,
        theme: termTheme,
        scrollback: 5000,
    });

    t.fitAddon = new FitAddon.FitAddon();
    t.instance.loadAddon(t.fitAddon);
    t.instance.open(el);
    t.fitAddon.fit();

    var proto = location.protocol === 'https:' ? 'wss' : 'ws';
    t.socket = new WebSocket(proto + '://' + location.host + '/ws/terminal/' + serverId);

    t.socket.onopen = function() {
        if (status) status.textContent = '연결됨';
        setTimeout(function() {
            if (t.fitAddon) t.fitAddon.fit();
            sendTermSize(t);
        }, 200);
    };

    t.socket.onmessage = function(event) {
        try {
            var data = JSON.parse(event.data);
            if (data.error) {
                t.instance.write('\r\n\x1b[31mError: ' + data.error + '\x1b[0m\r\n');
                if (status) status.textContent = '연결 실패';
                return;
            }
        } catch(e) {}
        t.instance.write(event.data);
    };

    t.socket.onclose = function() {
        if (status) status.textContent = '연결 종료';
        if (t.instance) t.instance.write('\r\n\x1b[33m연결이 종료되었습니다.\x1b[0m\r\n');
    };

    t.socket.onerror = function() {
        if (status) status.textContent = '연결 오류';
    };

    // 리사이즈 시 서버에 크기 전달
    t.instance.onResize(function(size) {
        sendTermSize(t);
    });

    t.instance.onData(function(data) {
        if (t.socket && t.socket.readyState === WebSocket.OPEN) {
            t.socket.send(data);
        }
    });
}

function closeTerminal(tid) {
    var t = terminals[tid];
    if (!t) return;
    if (t.el) {
        t.el.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
        t.el.style.transform = 'scale(0.9)';
        t.el.style.opacity = '0';
        setTimeout(function() {
            if (t.socket) t.socket.close();
            if (t.instance) t.instance.dispose();
            if (t.el) t.el.remove();
            delete terminals[tid];
            updateTaskbar();
            renderActiveTerminals();
        }, 200);
    } else {
        if (t.socket) t.socket.close();
        if (t.instance) t.instance.dispose();
        delete terminals[tid];
        updateTaskbar();
        renderActiveTerminals();
    }
}

function minimizeTerminal(tid) {
    var t = terminals[tid];
    if (!t) return;
    t.minimized = true;
    if (t.el) {
        t.el.style.transition = 'transform 0.25s ease, opacity 0.25s ease';
        t.el.style.transform = 'scale(0.85) translateY(20px)';
        t.el.style.opacity = '0';
        setTimeout(function() {
            t.el.style.display = 'none';
            t.el.style.transition = '';
            t.el.style.transform = '';
            t.el.style.opacity = '';
            updateTaskbar();
            renderActiveTerminals();
        }, 250);
    } else {
        updateTaskbar();
        renderActiveTerminals();
    }
}

function restoreTerminal(tid) {
    var t = terminals[tid];
    if (!t) return;
    t.minimized = false;
    t.el.style.transform = 'scale(0.85) translateY(20px)';
    t.el.style.opacity = '0';
    t.el.style.display = '';
    bringToFront(tid);
    // force reflow
    t.el.offsetHeight;
    t.el.style.transition = 'transform 0.25s ease, opacity 0.25s ease';
    t.el.style.transform = '';
    t.el.style.opacity = '';
    setTimeout(function() {
        t.el.style.transition = '';
        if (t.fitAddon) t.fitAddon.fit();
    }, 250);
    updateTaskbar();
    renderActiveTerminals();
}

function focusTerminal(tid) {
    bringToFront(tid);
}

var termZIndex = 1000;
function bringToFront(tid) {
    var t = terminals[tid];
    if (!t || !t.el) return;
    termZIndex++;
    t.el.style.zIndex = termZIndex;
}

// 드래그
function startDragTerminal(e, tid) {
    if (e.target.classList.contains('terminal-dot')) return;
    e.preventDefault();
    var t = terminals[tid];
    if (!t) return;
    bringToFront(tid);

    var win = t.el;
    var rect = win.getBoundingClientRect();
    var offsetX = e.clientX - rect.left;
    var offsetY = e.clientY - rect.top;

    function onMove(e) {
        win.style.left = (e.clientX - offsetX) + 'px';
        win.style.top = (e.clientY - offsetY) + 'px';
    }
    function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

// 리사이즈
function startResizeTerminal(e, tid) {
    e.preventDefault();
    e.stopPropagation();
    var t = terminals[tid];
    if (!t) return;
    var win = t.el;
    var startW = win.offsetWidth;
    var startH = win.offsetHeight;
    var startX = e.clientX;
    var startY = e.clientY;

    function onMove(e) {
        var w = Math.max(400, startW + (e.clientX - startX));
        var h = Math.max(250, startH + (e.clientY - startY));
        win.style.width = w + 'px';
        win.style.height = h + 'px';
        if (t.fitAddon) { t.fitAddon.fit(); sendTermSize(t); }
    }
    function onUp() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (t.fitAddon) { t.fitAddon.fit(); sendTermSize(t); }
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

// 터미널 탭 페이지
async function renderTerminal() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header">'
        + '  <h1 class="page-title">터미널</h1>'
        + '  <p class="page-desc">서버를 클릭하면 터미널 창이 열립니다</p>'
        + '</div>'
        + '<div class="card" id="term-server-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>'
        + '<div class="card" id="term-active-list"></div>';

    if (myServerIds === null) await loadMyServers();
    loadTerminalServers();
    renderActiveTerminals();
}

async function loadTerminalServers() {
    try {
        var results = await Promise.all([
            api('/api/servers/status'),
            api('/api/servers/groups'),
        ]);
        var servers = results[0];
        var groups = results[1];
        var el = document.getElementById('term-server-list');
        if (!el) return;

        if (servers.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>등록된 서버가 없습니다</p></div>';
            return;
        }

        // 접근 권한 필터
        servers = servers.filter(function(s) { return canAccessServer(s.id); });
        if (servers.length === 0) {
            el.innerHTML = '<div class="empty-state" style="padding:40px 20px;text-align:center">'
                + '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-tertiary)" stroke-width="1.5" style="margin-bottom:12px"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
                + '<p style="font-weight:600;margin-bottom:4px">접근 가능한 서버가 없습니다</p>'
                + '<p style="font-size:13px;color:var(--text-tertiary)">관리자에게 서버 접근 권한을 요청하세요</p>'
                + '</div>';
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

        function renderServerBtn(s) {
            var isOnline = s.status === 'online';
            return '<div class="term-server-btn' + (isOnline ? '' : ' disabled') + '" '
                + (isOnline ? 'onclick="openTerminalModal(' + s.id + ',\'' + s.name + '\',\'' + s.host + '\')"' : '')
                + '>'
                + '<div class="term-server-btn-status" style="background:' + (isOnline ? 'var(--green)' : 'var(--red)') + '"></div>'
                + '<div class="term-server-btn-info">'
                + '  <div class="term-server-btn-name">' + s.name
                +      (s.is_vm ? ' <span class="badge badge-blue" style="font-size:9px;padding:0 5px">VM</span>' : '')
                + '  </div>'
                + '  <div class="term-server-btn-host">' + s.host + '</div>'
                + '</div>'
                + '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.3;flex-shrink:0"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'
                + '</div>';
        }

        var html = '<div class="card-title">서버 선택</div>';

        groups.forEach(function(g) {
            var srvs = grouped[g.id].servers;
            if (srvs.length === 0) return;
            html += '<div style="margin-bottom:14px">'
                + '<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px">'
                + '<span style="width:8px;height:8px;border-radius:50%;background:' + g.color + '"></span>'
                + '<span style="font-size:12px;font-weight:700;color:var(--text-secondary)">' + g.name + '</span>'
                + '<span style="font-size:11px;color:var(--text-tertiary)">(' + srvs.length + ')</span>'
                + '</div>'
                + '<div class="term-server-grid">'
                + srvs.map(renderServerBtn).join('')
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
                + ungrouped.map(renderServerBtn).join('')
                + '</div></div>';
        }

        el.innerHTML = html;
    } catch(e) { console.error('loadTerminalServers error:', e); }
}

function renderActiveTerminals() {
    var el = document.getElementById('term-active-list');
    if (!el) return;
    var keys = Object.keys(terminals);
    if (keys.length === 0) {
        el.innerHTML = '<div class="empty-state">'
            + '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>'
            + '<p>열린 터미널이 없습니다</p>'
            + '<p style="font-size:13px">서버를 선택하거나 서버 목록에서 터미널 버튼을 눌러주세요</p>'
            + '</div>';
        return;
    }
    el.innerHTML = '<div class="card-title" style="display:flex;align-items:center;gap:8px">'
        + '<span>활성 터미널</span>'
        + '<span class="term-taskbar-count">' + keys.length + '</span>'
        + '</div>'
        + '<div class="term-active-grid">'
        + keys.map(function(id) {
            var t = terminals[id];
            return '<div class="term-active-card' + (t.minimized ? ' minimized' : '') + '" onclick="' + (t.minimized ? 'restoreTerminal(' + id + ')' : 'focusTerminal(' + id + ')') + '">'
                + '<div class="term-active-card-top">'
                + '  <div class="term-active-card-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4,17 10,11 4,5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></div>'
                + '  <div class="term-active-card-info">'
                + '    <div class="term-active-card-name">' + t.name + '</div>'
                + '    <div class="term-active-card-host">' + t.host + '</div>'
                + '  </div>'
                + '  <button class="term-taskbar-close" onclick="event.stopPropagation();closeTerminal(' + id + ');renderActiveTerminals()">&times;</button>'
                + '</div>'
                + '<div class="term-active-card-bottom">'
                + '  <span class="badge ' + (t.minimized ? 'badge-orange' : 'badge-green') + '" style="font-size:11px"><span class="badge-dot"></span>' + (t.minimized ? '최소화' : '활성') + '</span>'
                + '  <span style="font-size:11px;color:var(--text-tertiary)">' + (t.minimized ? '클릭하여 복원' : '클릭하여 포커스') + '</span>'
                + '</div>'
                + '</div>';
        }).join('')
        + '</div>';
}

function selectTerminalServer(id) {
    // 서버 목록에서 호출 시 - 기존 호환
    if (termTomSelect) {
        termTomSelect.setValue(id);
    }
}

// 빠른 연결 (서버 등록 없이 직접 SSH)
function showQuickConnect(prefillIp, prefillName) {
    var body = ''
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">호스트 (IP)</label>'
        + '    <input class="form-input" id="qc-host" placeholder="172.16.250.100" value="' + (prefillIp || '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">포트</label>'
        + '    <input class="form-input" id="qc-port" type="number" value="22">'
        + '  </div>'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">사용자명</label>'
        + '    <input class="form-input" id="qc-user" placeholder="root">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">비밀번호</label>'
        + '    <input class="form-input" id="qc-pass" type="password" placeholder="••••••••" onkeydown="if(event.key===\'Enter\')doQuickConnect(\'' + (prefillName || '').replace(/'/g, "\\'") + '\')">'
        + '  </div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="doQuickConnect(\'' + (prefillName || '').replace(/'/g, "\\'") + '\')">접속</button>';

    showModal('빠른 연결', body, footer);
}

function doQuickConnect(name) {
    var host = document.getElementById('qc-host').value.trim();
    var port = parseInt(document.getElementById('qc-port').value) || 22;
    var username = document.getElementById('qc-user').value.trim();
    var password = document.getElementById('qc-pass').value;

    if (!host || !username) { toast('호스트와 사용자명은 필수입니다', 'error'); return; }

    closeModal();
    var displayName = name || host;
    openDirectTerminal(host, port, username, password, displayName);
}

function openDirectTerminal(host, port, username, password, displayName) {
    ensureTaskbar();
    termIdCounter++;
    var tid = termIdCounter;

    var win = document.createElement('div');
    win.className = 'term-window';
    win.id = 'term-win-' + tid;
    win.style.top = (80 + (Object.keys(terminals).length % 5) * 30) + 'px';
    win.style.left = (200 + (Object.keys(terminals).length % 5) * 30) + 'px';

    var theme = getTerminalTheme();
    var borderStyle = (currentUser && currentUser.terminal_border) || 'default';
    var headerBg = theme._header || '#252640';
    var borderColor = theme._border || 'rgba(255,255,255,0.06)';
    win.style.background = theme.background;
    if (borderStyle === 'rounded') win.style.borderRadius = '16px';
    else if (borderStyle === 'sharp') win.style.borderRadius = '0';
    else if (borderStyle === 'none') { win.style.borderRadius = '0'; win.style.boxShadow = 'none'; }

    var nameColor = theme.foreground || '#e0e0e0';

    win.innerHTML = ''
        + '<div class="term-window-header" style="background:' + headerBg + ';border-bottom:1px solid ' + borderColor + '" onmousedown="startDragTerminal(event,' + tid + ')">'
        + '  <div class="term-window-left">'
        + '    <div class="terminal-dots">'
        + '      <div class="terminal-dot" style="background:#f04452;cursor:pointer" onclick="closeTerminal(' + tid + ')"></div>'
        + '      <div class="terminal-dot" style="background:#f59e0b;cursor:pointer" onclick="minimizeTerminal(' + tid + ')"></div>'
        + '      <div class="terminal-dot" style="background:#00c471"></div>'
        + '    </div>'
        + '    <span class="term-window-name" style="color:' + nameColor + '">' + displayName + '</span>'
        + '    <span class="term-window-host" style="color:' + nameColor + ';opacity:0.5">' + host + '</span>'
        + '  </div>'
        + '  <div class="term-window-right">'
        + '    <span class="term-window-status" id="term-status-' + tid + '">연결 중...</span>'
        + '  </div>'
        + '</div>'
        + '<div class="term-window-body" id="term-body-' + tid + '"></div>'
        + '<div class="term-window-resize" onmousedown="startResizeTerminal(event,' + tid + ')"></div>';

    document.body.appendChild(win);

    terminals[tid] = {
        name: displayName,
        host: host,
        serverId: null,
        instance: null,
        socket: null,
        fitAddon: null,
        minimized: false,
        el: win,
    };

    bringToFront(tid);
    win.addEventListener('mousedown', function() { bringToFront(tid); });

    // 직접 연결 초기화
    setTimeout(function() {
        initDirectTerminalConnection(tid, host, port, username, password);
    }, 50);

    updateTaskbar();
    renderActiveTerminals();
}

function initDirectTerminalConnection(tid, host, port, username, password) {
    var t = terminals[tid];
    if (!t) return;

    var el = document.getElementById('term-body-' + tid);
    var status = document.getElementById('term-status-' + tid);
    if (!el) return;

    var termTheme = getTerminalTheme();
    var termFont = getTerminalFont();
    t.instance = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: termFont,
        theme: termTheme,
        scrollback: 5000,
    });

    t.fitAddon = new FitAddon.FitAddon();
    t.instance.loadAddon(t.fitAddon);
    t.instance.open(el);
    t.fitAddon.fit();

    var proto = location.protocol === 'https:' ? 'wss' : 'ws';
    t.socket = new WebSocket(proto + '://' + location.host + '/ws/terminal-direct');

    t.socket.onopen = function() {
        // 접속 정보 전송
        t.socket.send(JSON.stringify({
            host: host,
            port: port,
            username: username,
            password: password,
        }));
        if (status) status.textContent = '연결 중...';
        setTimeout(function() {
            if (t.fitAddon) t.fitAddon.fit();
            sendTermSize(t);
        }, 500);
    };

    t.socket.onmessage = function(event) {
        try {
            var data = JSON.parse(event.data);
            if (data.error) {
                t.instance.write('\r\n\x1b[31mError: ' + data.error + '\x1b[0m\r\n');
                if (status) status.textContent = '연결 실패';
                return;
            }
        } catch(e) {}
        if (status && status.textContent !== '연결됨') status.textContent = '연결됨';
        t.instance.write(event.data);
    };

    t.socket.onclose = function() {
        if (status) status.textContent = '연결 종료';
        if (t.instance) t.instance.write('\r\n\x1b[33m연결이 종료되었습니다.\x1b[0m\r\n');
    };

    t.socket.onerror = function() {
        if (status) status.textContent = '연결 오류';
    };

    t.instance.onResize(function() { sendTermSize(t); });
    t.instance.onData(function(data) {
        if (t.socket && t.socket.readyState === WebSocket.OPEN) t.socket.send(data);
    });
}

// 이전 코드 호환
function disconnectTerminal() {}
function connectTerminal() {}
