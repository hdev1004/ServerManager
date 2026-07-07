import os
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY", "default-secret-key")
DATABASE_URL = "sqlite+aiosqlite:///./data/servers.db"
