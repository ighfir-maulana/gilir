import random
def run(N=38, DAYS=365, seed=1, p_absent=0.1, acak=True, K=2):
    rng=random.Random(seed)
    H={i:[] for i in range(N)}
    vr=vp=ss=0; gaps=[]
    for d in range(1,DAYS+1):
        absent={i for i in H if rng.random()<p_absent}
        last=lambda i:H[i][-1][0] if H[i] else -10**9
        elig=[i for i in H if i not in absent and last(i)!=d-1]
        tb={i:(rng.random() if acak else i) for i in elig}
        tgt=lambda i:1 if not H[i] or H[i][-1][1]==3 else H[i][-1][1]+1
        recent=lambda i:{p for (_,_,p) in H[i][-K:]}
        mint=min(len(H[i]) for i in elig)
        P=sorted(elig,key=lambda i:(len(H[i]),last(i),tb[i]))
        # jendela kandidat: total minimum (+ level berikut bila kurang dari 6)
        lvl=mint; W=[i for i in P if len(H[i])<=lvl]
        while len(W)<6: lvl+=1; W=[i for i in P if len(H[i])<=lvl]
        slots={1:[],2:[],3:[]}
        def ok(i,s): return len(slots[s])<2 and all(i not in recent(o) and o not in recent(i) for o in slots[s])
        # tahap 1: urut prioritas, tempatkan di shift target jika memungkinkan
        rest=[]
        for i in W:
            if sum(map(len,slots.values()))==6: break
            if ok(i,tgt(i)): slots[tgt(i)].append(i)
            else: rest.append(i)
        # tahap 2: sisa slot diisi kandidat prioritas tertinggi (melanggar rotasi), hindari pasangan ulang dulu
        for relax in (False,True):
            for i in list(rest):
                if sum(map(len,slots.values()))==6: break
                for s in sorted((1,2,3),key=lambda s:(s==(H[i][-1][1] if H[i] else 0))):
                    if (ok(i,s) if not relax else len(slots[s])<2):
                        slots[s].append(i); rest.remove(i); break
        # pastikan yang terpilih tidak melewati orang dengan total lebih kecil terlalu jauh
        for s,(a,b) in slots.items():
            for x,y in ((a,b),(b,a)):
                vr+=tgt(x)!=s; ss+=bool(H[x] and H[x][-1][1]==s); vp+=y in recent(x)
                if H[x]: gaps.append(d-H[x][-1][0])
                H[x].append((d,s,y))
    tot=[len(H[i]) for i in H]
    print(f"absen={p_absent:.1f} acak={acak}: total {min(tot)}-{max(tot)}, jeda min/max={min(gaps)}/{max(gaps)}, rotasi_langgar={vr}/{DAYS*6}, shift_sama_beruntun={ss}, pasangan_ulang(K={K})={vp//2}")
for p in (0,0.1,0.3): run(p_absent=p)
run(p_absent=0,acak=False)
