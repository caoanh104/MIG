#!/usr/bin/env python3
"""MIG video voiceover via the public Edge Read Aloud endpoint.

Creates narration *assets*, not a production deploy. No API key or account
credentials are stored. Free availability/service terms can change. Use only
for internal demonstration until rights are verified independently.
"""
import asyncio
import json
import shutil
from pathlib import Path
import edge_tts
from mutagen.mp3 import MP3

ROOT=Path(__file__).resolve().parent
DATA=ROOT/"voice_scripts.json"
OUT=ROOT/"voices"
VOICE="vi-VN-HoaiMyNeural"

async def synthesize(text: str, destination: Path):
    for attempt in range(3):
        try:
            await edge_tts.Communicate(text,VOICE,rate="-2%").save(str(destination))
            if destination.stat().st_size < 2048:
                raise ValueError("MP3 unexpectedly small")
            return
        except Exception:
            destination.unlink(missing_ok=True)
            if attempt==2: raise
            await asyncio.sleep((attempt+1)*2)

async def main():
    data=json.loads(DATA.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    scenes={}
    for chapter,lines in data["scripts"].items():
        scenes[chapter]=[]
        for i,line in enumerate(lines,1):
            dest=OUT/f"MIG_{chapter}_{i:02d}_HoaiMy.mp3"
            await synthesize(line,dest)
            duration=round(float(MP3(str(dest)).info.length),3)
            entry={"index":i,"file":dest.name,"seconds":duration,"text":line}
            scenes[chapter].append(entry)
            print(f"TTS_OK|MIG_{chapter}_{i:02d}|seconds={duration}|bytes={dest.stat().st_size}",flush=True)
            await asyncio.sleep(0.25)
    manifest={"voice":VOICE,"locale":"vi-VN","source":"MIG video narration; fictional demo only","scenes":scenes}
    (OUT/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    total=sum(len(v) for v in scenes.values())
    print(f"TTS_SUMMARY|scenes={total}|chapters={len(scenes)}",flush=True)

if __name__=="__main__":
    asyncio.run(main())
