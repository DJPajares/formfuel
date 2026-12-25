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

time.sleep(4); print("RESULT",state())
tap("Coach view"); shot("coach-open"); print("RESULT nodes",[(n,b) for n,b in nodes() if n][:20])
tap("Client, Your"); shot("client"); print("RESULT",state())
swipe(W//2,1500,W//2,1420,400); time.sleep(1.5)
tap("Client view"); shot("scrolled-open")
adb(f"input tap {W//2} 1800"); time.sleep(1); print("RESULT outside",[n for n,_ in nodes() if n][:8])
tap("Client view"); adb("input keyevent 4"); time.sleep(1); print("RESULT back",[n for n,_ in nodes() if n][:8])
