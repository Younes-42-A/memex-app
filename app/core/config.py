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
    BREVO_API_KEY = os.getenv("BREVO_API_KEY")  # for verification / reset emails

    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")  # "continue with google"
    GDRIVE_FOLDER_ID = os.getenv("GDRIVE_FOLDER_ID")
    GDRIVE_CREDENTIALS_FILE = os.getenv("GDRIVE_CREDENTIALS_FILE")


# fail early with a clear message instead of a weird error later
for name in ("DATABASE_URL", "SECRET_KEY"):
    if not getattr(Config, name):
        raise RuntimeError(f"{name} is missing from your .env file")
