from pathlib import Path
from typing import Optional
import httpx

CACHE_ROOT = Path("image_cache")
ALLOWED_SIZES = {"w185", "w342", "w500", "w780", "original"}
TMDB_IMG_HOST = "https://image.tmdb.org/t/p"


class ImageCacheService:
    def build_local_url(self, path: Optional[str], size: str = "w342") -> Optional[str]:
        if not path:
            return None
        clean_path = path if path.startswith("/") else f"/{path}"
        chosen_size = size if size in ALLOWED_SIZES else "w342"
        return f"/api/images/{chosen_size}{clean_path}"

    async def get_or_fetch_image(self, size: str, file_path: str) -> Optional[Path]:
        if size not in ALLOWED_SIZES:
            return None

        safe_name = Path(file_path).name
        if not safe_name or safe_name != file_path.lstrip("/"):
            return None

        target_dir = CACHE_ROOT / size
        target_dir.mkdir(parents=True, exist_ok=True)
        local_file = target_dir / safe_name

        if local_file.exists() and local_file.stat().st_size > 0:
            return local_file

        remote_url = f"{TMDB_IMG_HOST}/{size}/{safe_name}"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(remote_url)
                if resp.status_code != 200 or not resp.content:
                    return None
                local_file.write_bytes(resp.content)
                return local_file
        except Exception:
            return None


image_cache_service = ImageCacheService()