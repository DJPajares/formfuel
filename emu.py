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
time.sleep(4); shot("start"); print(state())
D=int(H*.35)
def case(kind,name,where,dist,ms,pre=None,mid=False):
    if "Sheet" in state().split("main")[0]: adb("input keyevent 4"); time.sleep(1)
    tap("open "+kind)
    ns=nodes(); p=find(where,ns)
    if not p: print("RESULT",kind,name,"no target",state()); return
    if pre: swipe(W//2,int(H*.8),W//2,int(H*.5),400); time.sleep(1.5)
    y=p[1]; 
    if mid:
        t=threading.Thread(target=swipe,args=(p[0],y,p[0],y+dist,3000)); t.start(); time.sleep(2); shot(f"{kind}-{name}".replace(" ","-")); t.join()
    else: swipe(p[0],y,p[0],min(H-60,y+dist),ms)
    time.sleep(1.3); print("RESULT",kind,name,state(),flush=True)
case("old","title drag","Sheet",D,400)
case("short","title drag","Sheet",D,400,mid=True)
case("short","title quick","Sheet",D,120)
case("short","body slow","Row 0",D,500)
case("short","small pull stays","Sheet",90,500)
for ms in (100,200,350,700): case("long",f"body top {ms}","Row 1",D,ms)
case("long","body scrolled then pull (scrolls, stays)","Row 3",D//2,500,pre=True)
for ms in (100,250,600): case("list",f"body top {ms}","Row 2",D,ms)
case("list","up scroll","Row 8",-D,400)
tap("Row 12"); print("RESULT tap row",state())
adb("input keyevent 4"); time.sleep(1.5); print("RESULT back",state())
t=threading.Thread(target=swipe,args=(W//2,int(H*.8),W//2,int(H*.4),2500)); t.start(); time.sleep(1.8); shot("scrolling"); t.join(); time.sleep(2.5); shot("after")
