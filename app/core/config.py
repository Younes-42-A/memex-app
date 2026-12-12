import os
from dotenv import load_dotenv

load_dotenv()


class Config:
    DATABASE_URL = os.getenv("DATABASE_URL")
    SECRET_KEY = os.getenv("SECRET_KEY")
    ALGORITHM = os.getenv("ALGORITHM", "HS256")
    ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", 15))
    REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", 30))

    WEBSITE_URL = os.getenv("WEBSITE_URL")
    # comma separated, e.g. http://localhost:3000,http://localhost:5173
    ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
    BREVO_API_KEY = os.getenv("BREVO_API_KEY")  # for verification / reset emails
    BREVO_SENDER_EMAIL = os.getenv("BREVO_SENDER_EMAIL")  # must be a verified sender in brevo
    BREVO_SENDER_NAME = os.getenv("BREVO_SENDER_NAME", "Memex")

    # refresh cookie. locally (http) set COOKIE_SECURE=false in .env
    COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"
    COOKIE_SAMESITE = "none" if COOKIE_SECURE else "lax"

    # change this one line to move every route to a new version (e.g. /api/v2)
    API_PREFIX = "/api/v1"

    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")  # "continue with google"
    GDRIVE_FOLDER_ID = os.getenv("GDRIVE_FOLDER_ID")
    GDRIVE_CREDENTIALS_FILE = os.getenv("GDRIVE_CREDENTIALS_FILE")


# fail early with a clear message instead of a weird error later
for name in ("DATABASE_URL", "SECRET_KEY"):
    if not getattr(Config, name):
        raise RuntimeError(f"{name} is missing from your .env file")
