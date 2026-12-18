from pathlib import Path
from shutil import which
import os, sys
import subprocess

root = Path(__file__).resolve().parents[1]
mac_app = Path("/Applications/Blender.app/Contents/MacOS/Blender")
blender = os.getenv("BLENDER_BIN") or which("blender") or (str(mac_app) if mac_app.is_file() else None)
if not blender:
    # glob 只搜索当前项目的便携版目录，next 取首个匹配，缺省返回 None。
    blender = next((str(p) for p in (root / ".blender").glob("*/blender.exe")), None)
if not blender:
    raise SystemExit("请安装 Blender，或用 BLENDER_BIN 指定 Blender 可执行文件。")
targets = {"adult": ["adult_blender.py"], "props": ["life_props_blender.py"],
           "house": ["house_blender.py"], "walls": ["walls_house_blender.py"],
           "original": ["house_blender.py", "resident_blender.py"]}
for script in targets[sys.argv[1] if len(sys.argv) > 1 else "original"]:
    subprocess.run([blender,"--background","--python-exit-code","1","--python",str(root/"scripts"/script)],check=True)
