
import os
import httpx

from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

url = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SECRET_KEY"]

db = create_client(url, key)

result = db.table("profiles").select("id", count="exact").execute()

print("Database OK. profiles rows:", result.count)

jwks = httpx.get(
    f"{url}/auth/v1/.well-known/jwks.json",
    timeout=10
).json()

print("Signing keys found:", len(jwks.get("keys", [])))
