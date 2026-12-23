"""Les trois ciels du quartier (jour, couchant, nuit), depuis Poly Haven (CC0) : image visible
(.jpg, hautes lumières comprimées) et carte d'ambiance 256×128 (.hdr, soleil écrêté, sol coloré).
À lancer depuis la racine du dépôt : python tools/quartier/ciels.py (numpy, pillow)."""
import numpy as np,json,os
from PIL import Image
from urllib.request import Request, urlopen
get = lambda u: urlopen(Request(u, headers={'User-Agent': 'quartier-tools'})).read()
OUT = 'public/quartier/ciel/'; os.makedirs(OUT, exist_ok=True); os.makedirs('/tmp/ciels', exist_ok=True)
def rd(p):
    f=open(p,'rb')
    while f.readline().strip(): pass
    h=f.readline().split(); H,W=int(h[1]),int(h[3]); d=f.read(); o=np.zeros((H,W,4),np.uint8); i=0
    for y in range(H):
        i+=4; row=[]
        for c in range(4):
            x=0; b=bytearray()
            while x<W:
                n=d[i]; i+=1
                if n>128: b+=bytes([d[i]])*(n-128); i+=1; x+=n-128
                else: b+=d[i:i+n]; i+=n; x+=n
            o[y,:,c]=np.frombuffer(bytes(b),np.uint8)
    return o[...,:3]*np.where(o[...,3:]>0,2.0**(o[...,3:].astype(float)-136),0)

def wr(p,a):
    H,W,_=a.shape; m=a.max(2); e=np.where(m>1e-9,np.ceil(np.log2(np.maximum(m,1e-9))+1e-6),-128); s=np.where(m>1e-9,256*2.0**-e,0)
    o=np.zeros((H,W,4),np.uint8); o[...,:3]=np.clip(a*s[...,None],0,255); o[...,3]=np.where(m>1e-9,e+128,0)
    open(p,'wb').write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n'%(H,W)+o.tobytes())
for k,i,med in (('jour','evening_road_01_puresky',.42),('couchant','belfast_sunset_puresky',.42),('nuit','kloppenheim_02_puresky',.42)):
    p=f'/tmp/ciels/{i}_2k.hdr'
    if not os.path.exists(p): open(p,'wb').write(get(json.loads(get('https://api.polyhaven.com/files/'+i))['hdri']['2k']['hdr']['url']))
    a=rd(p); H,W,_=a.shape; up=a[:H//2]*med/np.median(a[:H//2])
    # visible : moitié haute, hautes lumières comprimées (le shader fait l'inverse) v/(1+v*0.4) → sRGB
    v=np.clip(up,0,12); c=v/(1+v*.4)/(12/(1+12*.4)); im=Image.fromarray(np.clip(c**(1/2.2)*255+np.random.rand(*c.shape)-.0,0,255).astype(np.uint8))
    im.save(OUT+k+'.jpg',quality=90,subsampling=0)
    # ambiance : 256×128, soleil écrêté, sol à la couleur de la rue éclairée par ce ciel
    s=np.clip(up,0,3.5).reshape(H//2//8,8,W//8,8,3).mean((1,3)); g=np.zeros((128,256,3)); g[:64]=s
    g[64:]=s.mean((0,1))*np.array([.34,.31,.27]); wr(OUT+k+'.hdr',g)
    print(k,os.path.getsize(OUT+k+'.jpg')//1024,'K',os.path.getsize(OUT+k+'.hdr')//1024,'K horizon',np.round(up[-40:-8].mean((0,1)),2),'mean',np.round(up.mean((0,1)),2))
