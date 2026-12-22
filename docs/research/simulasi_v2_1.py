# Perbandingan urutan "total dulu" (v2.0) vs "paling lama tidak jaga" + slack (v2.1).
# Skenario: 4 santri baru masuk hari ke-100, 3 santri cuti hari 40-69.
import random
def run(mode, slack=0, N=38, DAYS=200, seed=3, K=2):
    rng=random.Random(seed)
    H={i:[] for i in range(N)}
    vr=0; tot_slots=0
    for d in range(1,DAYS+1):
        if d==100:  # 4 santri baru masuk
            for j in range(4): H[N+j]=[]
        absent={i for i in H if rng.random()<0.05}
        if 40<=d<70: absent|={0,1,2}   # cuti 30 hari
        last=lambda i:H[i][-1][0] if H[i] else -10**9
        elig=[i for i in H if i not in absent and last(i)!=d-1]
        tb={i:rng.random() for i in elig}
        tgt=lambda i:1 if not H[i] or H[i][-1][1]==3 else H[i][-1][1]+1
        recent=lambda i:{p for (_,_,p) in H[i][-K:]}
        if mode=='total':
            P=sorted(elig,key=lambda i:(len(H[i]),last(i),tb[i]))
            lvl=len(H[P[5]]); W=[i for i in P if len(H[i])<=lvl]
        else:
            P=sorted(elig,key=lambda i:(last(i),len(H[i]),tb[i]))
            cut=last(P[5]); W=[i for i in P if last(i)<=cut+slack]
        slots={1:[],2:[],3:[]}
        def ok(i,s,av=True): return len(slots[s])<2 and (not av or all(i not in recent(o) and o not in recent(i) for o in slots[s]))
        rest=[]
        for i in W:
            if sum(map(len,slots.values()))==6: break
            if ok(i,tgt(i)): slots[tgt(i)].append(i)
            else: rest.append(i)
        for av in (True,False):
            for i in list(rest):
                if sum(map(len,slots.values()))==6: break
                for s in sorted((1,2,3),key=lambda s:(s==(H[i][-1][1] if H[i] else 0))):
                    if ok(i,s,av): slots[s].append(i); rest.remove(i); break
        for s,m in slots.items():
            for x in m:
                y=[o for o in m if o!=x][0]
                if d>10: vr+=tgt(x)!=s; tot_slots+=1
                H[x].append((d,s,y))
    def mingap(ids,a,b):
        g=[]
        for i in ids:
            ds=[x[0] for x in H[i] if a<=x[0]<=b]
            g+= [q-p for p,q in zip(ds,ds[1:])]
        return min(g), sum(g)/len(g)
    tot=[len([x for x in H[i] if x[0]>150]) for i in H]
    print(f"{mode} slack={slack}: rot={vr/tot_slots:.3f}  santri_baru(100-130) jeda min/avg={mingap(range(N,N+4),100,130)}  kembali_cuti(70-100)={mingap([0,1,2],70,100)}  jaga hari150-200 min/max={min(tot)}/{max(tot)}")
run('total')
for s in (0,1,2,3): run('last',s)
