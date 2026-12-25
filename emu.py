import subprocess, time, re, base64, threading
def sh(c): return subprocess.run(c,shell=True,capture_output=True).stdout
adb=lambda c: sh("adb shell "+c)
def nodes():
    for _ in range(5):
        adb("uiautomator dump /sdcard/u.xml"); x=adb("cat /sdcard/u.xml").decode()
        if "<node" in x: break
        time.sleep(1)
    return [(m[1] or m[2],tuple(map(int,m[3:7]))) for m in [(n,)+n2 for n in [0] for n2 in re.findall(r'text="([^"]*)".*?content-desc="([^"]*)".*?bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"',x)]]
def find(t,ns=None):
    for n,b in ns or nodes():
        if n.startswith(t): return ((b[0]+b[2])//2,(b[1]+b[3])//2,b)
def tap(t):
    p=find(t); print("tap",t,p and p[:2]); 
    if p: adb(f"input tap {p[0]} {p[1]}")
    time.sleep(1.2)
def shot(name):
    open(name+".png","wb").write(sh("adb exec-out screencap -p"))
    sh(f"convert {name}.png -resize 270x -quality 60 {name}.jpg")
    print(f"IMG {name} "+base64.b64encode(open(name+".jpg","rb").read()).decode())
def state():
    ns=nodes(); s=[n for n,_ in ns if n.startswith("Sheet ")]; m=[n for n,_ in ns if n.startswith("state=")]; r=[n for n,_ in ns if n.startswith("Row ")]
    return f"sheet={s} main={m} first={r[:1]}"
def swipe(x1,y1,x2,y2,ms): adb(f"input swipe {x1} {y1} {x2} {y2} {ms}")
W,H=map(int,re.findall(r"(\d+)x(\d+)",adb("wm size").decode())[-1]); print(W,H,adb("wm density"))

time.sleep(5)
back=lambda:(adb("input keyevent 4"),time.sleep(1.2))
has=lambda t:bool(find(t))
tap("Open preview"); shot("preview")
ns=nodes(); p=[(n,b) for n,b in ns if "Back Squat" in n]; print("RESULT squat",p[:3]); n,b=p[0]; adb(f"input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}"); time.sleep(1.5); shot("guide"); print("RESULT guide",has("Back to Pull"))
back(); print("RESULT back to list",has("Superset A")or has("A1"),has("Start workout")); back(); print("RESULT closed",has("Open live"))
tap("Open live"); shot("overview"); tap("Start workout"); time.sleep(3); shot("live"); print("RESULT live",[n for n,_ in nodes() if n][:25])
back() if has("Allow") else None
swipe(W//2,int(H*.7),W//2,int(H*.25),400); time.sleep(1); shot("sets")
tap("Complete A1"); time.sleep(1.5); shot("logged"); print("RESULT logged",[n for n,_ in nodes() if n][:25])
tap("All exercises") if has("All exercises") else None
back(); shot("leave")
adb("am force-stop com.wndrhive.formfuel.trial"); adb("monkey -p com.wndrhive.formfuel.trial -c android.intent.category.LAUNCHER 1"); time.sleep(7)
tap("Open food"); shot("food"); tap("Fried rice"); shot("picked"); tap("Hand portions"); shot("hands")
