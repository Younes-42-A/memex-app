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
    ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
    BREVO_API_KEY = os.getenv("BREVO_API_KEY")  

    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")  
    GDRIVE_FOLDER_ID = os.getenv("GDRIVE_FOLDER_ID")
    GDRIVE_CREDENTIALS_FILE = os.getenv("GDRIVE_CREDENTIALS_FILE")



for name in ("DATABASE_URL", "SECRET_KEY"):
    if not getattr(Config, name):
        raise RuntimeError(f"{name} is missing from your .env file")