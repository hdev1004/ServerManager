# Server Manager

서버 및 VMware ESXi 가상 머신을 통합 관리하는 웹 기반 도구

## 주요 기능

- **서버 관리**: 서버 등록/그룹 관리, 상태 모니터링, 전원 제어 (SSH/WOL)
- **웹 터미널**: 브라우저에서 SSH 터미널 접속 (다중 창, 드래그, 리사이즈)
- **명령어 실행**: 여러 서버에 동시 명령어 전송, 스크립트 저장/불러오기, 화이트리스트
- **VMware ESXi**: VM 목록 조회, 전원 제어, 호스트 모니터링
- **에이전트**: 서버에 모니터링 에이전트 원격 배포 (실시간 데이터 수집)
- **사용자 관리**: 로그인/권한 (관리자/사용자), 서버별 접근 제한
- **개인 설정**: 다크모드, 터미널 테마 (기본/그린/앰버/블루)

## 실행 방법

### 1. 패키지 설치

```bash
pip install -r requirements.txt
```

### 2. 환경 변수 설정

`.env` 파일을 프로젝트 루트에 생성:

```
SECRET_KEY=your-secret-key-change-this
```

### 3. 서버 실행

```bash
# 직접 실행
python main.py

# PM2로 실행
pm2 start ecosystem.config.js
pm2 save
```

서버가 `http://0.0.0.0:8090` 에서 시작됩니다.

PM2 명령어:
```bash
pm2 status           # 상태 확인
pm2 logs server-manager  # 로그 확인
pm2 restart server-manager  # 재시작
pm2 stop server-manager     # 중지
```

### 4. 접속

브라우저에서 `http://localhost:8090` 접속

초기 관리자 계정:
- 아이디: `admin`
- 비밀번호: `admin`

> 첫 로그인 후 반드시 비밀번호를 변경하세요.

## 기술 스택

- **Backend**: Python, FastAPI, SQLAlchemy (async), SQLite
- **Frontend**: HTML/CSS/JS (Vanilla), xterm.js, Tom Select, SortableJS, Chart.js
- **SSH**: Paramiko
- **VMware**: pyVmomi
- **인증**: JWT (python-jose), bcrypt
- **DB 마이그레이션**: Alembic

## 프로젝트 구조

```
serverManager/
├── main.py                    # 엔트리포인트
├── requirements.txt
├── alembic/                   # DB 마이그레이션
├── app/
│   ├── config.py              # 설정
│   ├── database.py            # DB 연결
│   ├── models.py              # SQLAlchemy 모델
│   ├── schemas.py             # Pydantic 스키마
│   ├── agent_script.sh        # 에이전트 스크립트 템플릿
│   ├── routers/
│   │   ├── auth.py            # 인증/사용자 관리
│   │   ├── servers.py         # 서버 CRUD/명령어/스크립트
│   │   ├── vmware.py          # ESXi/VM 관리
│   │   ├── ws.py              # WebSocket 터미널
│   │   └── agent.py           # 에이전트 배포/데이터 수신
│   └── services/
│       ├── auth_service.py    # JWT/비밀번호
│       ├── ssh_service.py     # SSH 명령어 실행
│       ├── vmware_service.py  # pyVmomi 연동
│       └── status_checker.py  # 백그라운드 상태 체크
├── static/
│   ├── index.html             # 메인 페이지
│   ├── login.html             # 로그인 페이지
│   ├── css/style.css
│   └── js/
│       ├── app.js             # 라우팅, 인증, 대시보드
│       ├── servers.js         # 서버 목록
│       ├── terminal.js        # 웹 터미널
│       ├── monitoring.js      # 모니터링 모달
│       ├── commands.js        # 명령어 실행
│       ├── vmware.js          # VM 관리
│       ├── agent.js           # 에이전트 관리
│       └── users.js           # 사용자 관리/설정
└── data/
    └── servers.db             # SQLite DB (자동 생성)
```

## Windows 방화벽

외부에서 접속하려면 방화벽에서 포트를 열어야 합니다:

```
netsh advfirewall firewall add rule name="ServerManager" dir=in action=allow protocol=TCP localport=8090
```
