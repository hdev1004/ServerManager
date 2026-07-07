// User management page (admin only)

function renderUsers() {
    var content = document.getElementById('content');
    content.innerHTML = ''
        + '<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-start">'
        + '  <div>'
        + '    <h1 class="page-title">사용자 관리</h1>'
        + '    <p class="page-desc">사용자 계정을 생성하고 서버 접근 권한을 관리합니다</p>'
        + '  </div>'
        + '  <button class="btn btn-primary" onclick="showUserForm()">+ 사용자 추가</button>'
        + '</div>'
        + '<div class="card" id="user-list"><div class="loading"><div class="spinner"></div>불러오는 중...</div></div>';
    loadUsers();
}

async function loadUsers() {
    try {
        var users = await api('/api/auth/users');
        var el = document.getElementById('user-list');
        if (!el) return;

        if (users.length === 0) {
            el.innerHTML = '<div class="empty-state"><p>등록된 사용자가 없습니다</p></div>';
            return;
        }

        el.innerHTML = '<table><thead><tr><th>이름</th><th>아이디</th><th>역할</th><th>상태</th><th>접근 서버</th><th></th></tr></thead><tbody>'
            + users.map(function(u) {
                return '<tr>'
                    + '<td style="font-weight:600">' + u.display_name + '</td>'
                    + '<td style="color:var(--text-secondary)">' + u.username + '</td>'
                    + '<td><span class="badge ' + (u.role === 'admin' ? 'badge-blue' : 'badge-green') + '">' + (u.role === 'admin' ? '관리자' : '사용자') + '</span></td>'
                    + '<td><span class="badge ' + (u.is_active ? 'badge-green' : 'badge-red') + '"><span class="badge-dot"></span>' + (u.is_active ? '활성' : '비활성') + '</span></td>'
                    + '<td style="color:var(--text-secondary);font-size:13px">' + (u.role === 'admin' ? '전체' : (u.server_ids.length + '대')) + '</td>'
                    + '<td><div class="row-actions">'
                    + '  <button class="btn-icon btn-icon-gray" onclick="showUserForm(' + JSON.stringify(u).replace(/"/g, '&quot;') + ')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>'
                    + '  <button class="btn-icon btn-icon-red" onclick="deleteUser(' + u.id + ',\'' + u.display_name + '\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3,6 5,6 21,6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>'
                    + '</div></td>'
                    + '</tr>';
            }).join('')
            + '</tbody></table>';
    } catch(e) {}
}

async function showUserForm(user) {
    user = user || null;
    var isEdit = !!user;

    // 서버 목록 가져오기
    var servers = [];
    try { servers = await api('/api/servers'); } catch(e) {}

    var serverChecks = servers.map(function(s) {
        var checked = user && user.server_ids && user.server_ids.indexOf(s.id) !== -1;
        return '<label class="checkbox-wrap" style="cursor:pointer;padding:6px 12px;border:1px solid var(--border);border-radius:var(--radius-sm)">'
            + '<input type="checkbox" class="uf-server-cb" value="' + s.id + '"' + (checked ? ' checked' : '') + '>'
            + '<span style="font-size:13px">' + s.name + ' <span style="color:var(--text-tertiary)">(' + s.host + ')</span></span>'
            + '</label>';
    }).join('');

    var body = ''
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">아이디' + (isEdit ? ' <span style="font-size:11px;color:var(--text-tertiary);font-weight:400">변경 불가</span>' : '') + '</label>'
        + '    <input class="form-input" id="uf-username" placeholder="영문, 숫자" value="' + (user ? user.username : '') + '"' + (isEdit ? ' disabled style="background:var(--bg)"' : '') + '>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">표시 이름</label>'
        + '    <input class="form-input" id="uf-display" placeholder="예: 홍길동" value="' + (user ? user.display_name : '') + '">'
        + '  </div>'
        + '</div>'
        + '<div class="form-row">'
        + '  <div class="form-group">'
        + '    <label class="form-label">비밀번호' + (isEdit ? ' <span style="font-size:11px;color:var(--text-tertiary);font-weight:400">비우면 기존 유지</span>' : '') + '</label>'
        + '    <input class="form-input" id="uf-password" type="password" placeholder="' + (isEdit ? '변경 시에만 입력' : '••••••••') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">역할</label>'
        + '    <select class="form-select" id="uf-role">'
        + '      <option value="user"' + (user && user.role === 'user' ? ' selected' : '') + '>사용자</option>'
        + '      <option value="admin"' + (user && user.role === 'admin' ? ' selected' : '') + '>관리자</option>'
        + '    </select>'
        + '  </div>'
        + '</div>'
        + '<div class="form-group" id="uf-servers-wrap">'
        + '  <label class="form-label">접근 가능 서버 <span style="font-size:11px;color:var(--text-tertiary);font-weight:400">관리자는 전체 접근</span></label>'
        + '  <div style="display:flex;gap:6px;flex-wrap:wrap;max-height:200px;overflow-y:auto">'
        +      serverChecks
        + '  </div>'
        + '</div>';

    var footer = '<button class="btn btn-secondary" onclick="closeModal()">취소</button>'
        + '<button class="btn btn-primary" onclick="saveUser(' + (user ? user.id : 'null') + ')">' + (isEdit ? '수정' : '추가') + '</button>';

    showModal(isEdit ? '사용자 수정' : '사용자 추가', body, footer);
}

async function saveUser(id) {
    var data = {
        username: document.getElementById('uf-username').value.trim(),
        display_name: document.getElementById('uf-display').value.trim(),
        password: document.getElementById('uf-password').value,
        role: document.getElementById('uf-role').value,
        server_ids: Array.from(document.querySelectorAll('.uf-server-cb:checked')).map(function(cb) { return parseInt(cb.value); }),
    };

    if (!id && (!data.username || !data.password)) {
        toast('아이디와 비밀번호는 필수입니다', 'error');
        return;
    }

    try {
        if (id) {
            await api('/api/auth/users/' + id, { method: 'PUT', body: JSON.stringify(data) });
            toast('사용자가 수정되었습니다', 'success');
        } else {
            await api('/api/auth/users', { method: 'POST', body: JSON.stringify(data) });
            toast('사용자가 추가되었습니다', 'success');
        }
        closeModal();
        loadUsers();
    } catch(e) {}
}

async function deleteUser(id, name) {
    if (!confirm('\'' + name + '\' 사용자를 삭제하시겠습니까?')) return;
    try {
        await api('/api/auth/users/' + id, { method: 'DELETE' });
        toast('사용자가 삭제되었습니다', 'success');
        loadUsers();
    } catch(e) {}
}

// 내 설정 페이지
function renderSettings() {
    var content = document.getElementById('content');
    var u = currentUser || {};

    var termThemes = [
        { value: 'default', label: '기본', bg: '#1a1b2e', fg: '#e0e0e0' },
        { value: 'white', label: '화이트', bg: '#ffffff', fg: '#1a1a1a', border: '1px solid #e5e8eb' },
        { value: 'green', label: '그린', bg: '#0a1a0a', fg: '#00ff00' },
        { value: 'amber', label: '앰버', bg: '#1a1200', fg: '#ffb000' },
        { value: 'blue', label: '블루', bg: '#0a0a1a', fg: '#6699ff' },
    ];

    var termFonts = [
        { value: 'default', label: '기본', family: "'SF Mono','Consolas','Monaco',monospace" },
        { value: 'consolas', label: 'Consolas', family: "'Consolas',monospace" },
        { value: 'courier', label: 'Courier New', family: "'Courier New',monospace" },
        { value: 'firacode', label: 'Fira Code', family: "'Fira Code','Consolas',monospace" },
        { value: 'd2coding', label: 'D2Coding', family: "'D2Coding','Consolas',monospace" },
    ];

    content.innerHTML = ''
        + '<div class="page-header">'
        + '  <h1 class="page-title">내 설정</h1>'
        + '  <p class="page-desc">개인 환경을 설정합니다</p>'
        + '</div>'
        + '<div class="grid grid-2">'
        + '<div class="card">'
        + '  <div class="card-title">프로필</div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">표시 이름</label>'
        + '    <input class="form-input" id="set-display" value="' + (u.display_name || '') + '">'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">비밀번호 변경</label>'
        + '    <input class="form-input" id="set-password" type="password" placeholder="변경 시에만 입력">'
        + '  </div>'
        + '  <button class="btn btn-primary btn-sm" onclick="saveMySettings()">저장</button>'
        + '</div>'
        + '<div class="card">'
        + '  <div class="card-title">테마</div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">화면 모드</label>'
        + '    <div style="display:flex;gap:8px">'
        + '      <div class="theme-option' + (u.theme !== 'dark' ? ' active' : '') + '" onclick="setTheme(\'light\')">'
        + '        <div style="width:40px;height:28px;background:#f5f6f8;border:1px solid #e5e8eb;border-radius:4px"></div>'
        + '        <span>라이트</span>'
        + '      </div>'
        + '      <div class="theme-option' + (u.theme === 'dark' ? ' active' : '') + '" onclick="setTheme(\'dark\')">'
        + '        <div style="width:40px;height:28px;background:#1a1b2e;border:1px solid #333;border-radius:4px"></div>'
        + '        <span>다크</span>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">터미널 테마</label>'
        + '    <div style="display:flex;gap:8px;flex-wrap:wrap">'
        +      termThemes.map(function(t) {
                return '<div class="theme-option' + (u.terminal_theme === t.value || (!u.terminal_theme && t.value === 'default') ? ' active' : '') + '" onclick="setTermTheme(\'' + t.value + '\')">'
                    + '<div style="width:50px;height:28px;background:' + t.bg + ';border-radius:4px;display:flex;align-items:center;justify-content:center;' + (t.border ? 'border:' + t.border : '') + '"><span style="color:' + t.fg + ';font-size:10px;font-family:monospace">$_</span></div>'
                    + '<span>' + t.label + '</span>'
                    + '</div>';
               }).join('')
        + '    </div>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">터미널 폰트</label>'
        + '    <div style="display:flex;gap:8px;flex-wrap:wrap">'
        +      termFonts.map(function(f) {
                return '<div class="theme-option' + (u.terminal_font === f.value || (!u.terminal_font && f.value === 'default') ? ' active' : '') + '" onclick="setTermFont(\'' + f.value + '\')">'
                    + '<div style="width:60px;height:28px;background:var(--bg);border-radius:4px;display:flex;align-items:center;justify-content:center;border:1px solid var(--border)"><span style="font-size:11px;font-family:' + f.family + '">Aa</span></div>'
                    + '<span>' + f.label + '</span>'
                    + '</div>';
               }).join('')
        + '    </div>'
        + '  </div>'
        + '  <div class="form-group">'
        + '    <label class="form-label">터미널 테두리</label>'
        + '    <div style="display:flex;gap:8px;flex-wrap:wrap">'
        +      TERMINAL_BORDERS.map(function(b) {
                var radius = b.value === 'rounded' ? '12px' : b.value === 'sharp' ? '0' : b.value === 'none' ? '0' : '8px';
                var shadow = b.value === 'none' ? 'none' : '0 2px 6px rgba(0,0,0,0.15)';
                return '<div class="theme-option' + (u.terminal_border === b.value || (!u.terminal_border && b.value === 'default') ? ' active' : '') + '" onclick="setTermBorder(\'' + b.value + '\')">'
                    + '<div style="width:50px;height:28px;background:#1a1b2e;border-radius:' + radius + ';box-shadow:' + shadow + ';border:1px solid #333"></div>'
                    + '<span>' + b.label + '</span>'
                    + '</div>';
               }).join('')
        + '    </div>'
        + '  </div>'
        + '</div>'
        + '</div>';
}

async function saveMySettings() {
    var data = {};
    var display = document.getElementById('set-display').value.trim();
    var password = document.getElementById('set-password').value;
    if (display) data.display_name = display;
    if (password) data.password = password;

    try {
        await api('/api/auth/me/settings', { method: 'PUT', body: JSON.stringify(data) });
        if (display) {
            currentUser.display_name = display;
            localStorage.setItem('user', JSON.stringify(currentUser));
            applyUserRole();
        }
        toast('설정이 저장되었습니다', 'success');
    } catch(e) {}
}

async function setTheme(theme) {
    currentUser.theme = theme;
    localStorage.setItem('user', JSON.stringify(currentUser));
    applyTheme();
    await api('/api/auth/me/settings', { method: 'PUT', body: JSON.stringify({ theme: theme }) });
    renderSettings();
}

async function setTermTheme(theme) {
    currentUser.terminal_theme = theme;
    localStorage.setItem('user', JSON.stringify(currentUser));
    await api('/api/auth/me/settings', { method: 'PUT', body: JSON.stringify({ terminal_theme: theme }) });
    renderSettings();
}

async function setTermFont(font) {
    currentUser.terminal_font = font;
    localStorage.setItem('user', JSON.stringify(currentUser));
    await api('/api/auth/me/settings', { method: 'PUT', body: JSON.stringify({ terminal_font: font }) });
    renderSettings();
}

async function setTermBorder(border) {
    currentUser.terminal_border = border;
    localStorage.setItem('user', JSON.stringify(currentUser));
    await api('/api/auth/me/settings', { method: 'PUT', body: JSON.stringify({ terminal_border: border }) });
    renderSettings();
}
