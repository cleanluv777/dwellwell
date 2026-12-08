from pathlib import Path
from shutil import which
import os
import subprocess

root = Path(__file__).resolve().parents[1]
mac_app = Path("/Applications/Blender.app/Contents/MacOS/Blender")
blender = os.getenv("BLENDER_BIN") or which("blender") or (str(mac_app) if mac_app.is_file() else None)
if not blender:
    raise SystemExit("请安装 Blender，或用 BLENDER_BIN 指定 Blender 可执行文件。")
for script in ("house_blender.py", "resident_blender.py"):
    subprocess.run([blender,"--background","--python-exit-code","1","--python",str(root/"scripts"/script)],check=True)
